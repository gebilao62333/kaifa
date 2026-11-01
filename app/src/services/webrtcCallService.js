import { socketService } from './socketService'
import { getRtcConfiguration } from '../common/webrtcConfig'
import { isNativeCallAvailable } from './nativeCallAdapter'
import { nativeCallService } from './nativeCallService'

// ICE 服务器（STUN + 可选 TURN）统一由 common/webrtcConfig 提供，
// TURN 通过 VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL 注入。

class WebRTCCallService {
  constructor() {
    this.peerConnection = null
    this.localStream = null
    this.remoteStream = null
    this.remoteUserId = null
    this.callId = null
    this.isCaller = false
    this.callType = 1
    this.pendingCandidates = []
    this.onRemoteStream = null
    this.onLocalStream = null
    this.onCallStateChange = null
    this.callState = 'idle'
    this.cleanupDone = false
    // 摄像头不可用时（如同浏览器多标签抢占）的标记：
    // 通话仍按视频类型计费，但本地只有音频流；由页面提示用户手动决策。
    this.videoUnavailable = false
    this.onVideoUnavailable = null
    // ICE disconnected 是瞬时状态，可能自动恢复为 connected；
    // 用定时器延迟确认，避免网络抖动导致误挂断。
    this._iceDisconnectedTimer = null
  }

  setCallbacks({ onRemoteStream, onLocalStream, onCallStateChange, onVideoUnavailable }) {
    if (onRemoteStream) this.onRemoteStream = onRemoteStream
    if (onLocalStream) this.onLocalStream = onLocalStream
    if (onCallStateChange) this.onCallStateChange = onCallStateChange
    if (onVideoUnavailable) this.onVideoUnavailable = onVideoUnavailable

    // 被叫是「先接听后挂载页面」：流/状态可能已经就绪，立即回灌一次，
    // 否则远端画面与声音会因为回调注册太晚而丢失。
    // 注意：只回灌「活动中」的状态，终态（disconnected/failed/ended/idle）
    // 不回灌——否则上一通已结束通话残留的 disconnected 会被当成当前通话的挂断事件，
    // 导致新通话在 setCallbacks 时立刻触发 1.5s 后自动挂断。
    const REPLAYABLE_STATES = ['calling', 'ringing', 'connecting', 'connected', 'completed']
    if (this.onLocalStream && this.localStream) this.onLocalStream(this.localStream)
    if (this.onRemoteStream && this.remoteStream) this.onRemoteStream(this.remoteStream)
    if (this.onCallStateChange && this.callState && REPLAYABLE_STATES.includes(this.callState)) {
      this.onCallStateChange(this.callState)
    }
  }

  _setState(state) {
    console.log('[WebRTC] setState:', this.callState, '->', state, 'cleanupDone:', this.cleanupDone)
    this.callState = state
    if (this.onCallStateChange) this.onCallStateChange(state)
  }

  _setupPeerListeners(pc, remoteId) {
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socketService.emit('webrtc_ice_candidate', {
          toId: remoteId,
          candidate: event.candidate
        })
      }
    }

    pc.ontrack = (event) => {
      this.remoteStream = event.streams[0]
      if (this.onRemoteStream) this.onRemoteStream(this.remoteStream)
    }

    pc.oniceconnectionstatechange = () => {
      console.log('[WebRTC] iceConnectionState:', pc.iceConnectionState, 'cleanupDone:', this.cleanupDone)
      // 清理阶段（hangup/cleanup 已执行）关闭 PeerConnection 会异步触发
      // disconnected 事件，此时再 setState 会把已置为 ended/idle 的状态覆盖回
      // disconnected，导致下一通新通话在 setCallbacks 回灌时被误判为已挂断。
      if (this.cleanupDone) return

      const iceState = pc.iceConnectionState

      // connected / completed：清除延迟确认定时器，恢复通话状态
      if (iceState === 'connected' || iceState === 'completed') {
        if (this._iceDisconnectedTimer) {
          clearTimeout(this._iceDisconnectedTimer)
          this._iceDisconnectedTimer = null
          console.log('[WebRTC] ICE recovered to connected, cancelled disconnect timer')
        }
        this._setState('connected')
        return
      }

      // failed：ICE 协商彻底失败，立即挂断
      if (iceState === 'failed') {
        if (this._iceDisconnectedTimer) {
          clearTimeout(this._iceDisconnectedTimer)
          this._iceDisconnectedTimer = null
        }
        this._setState('disconnected')
        return
      }

      // disconnected：瞬时状态，延迟 5s 确认；期间若恢复 connected 则取消
      if (iceState === 'disconnected') {
        if (this._iceDisconnectedTimer) return
        console.log('[WebRTC] ICE disconnected, starting 5s confirm timer')
        this._iceDisconnectedTimer = setTimeout(() => {
          this._iceDisconnectedTimer = null
          // 5s 后仍未恢复，确认断开
          if (!this.cleanupDone && pc.iceConnectionState === 'disconnected') {
            console.log('[WebRTC] ICE disconnected confirmed after 5s, hanging up')
            this._setState('disconnected')
          }
        }, 5000)
      }
    }
  }

  async _getLocalMedia(callType) {
    if (callType === 2) {
      // 视频通话：优先获取摄像头 + 麦克风
      const videoConstraints = { video: { width: 640, height: 480 }, audio: true }
      console.log('[WebRTC] getUserMedia(video) start, constraints:', JSON.stringify(videoConstraints))
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia(videoConstraints)
        this.videoUnavailable = false
        console.log('[WebRTC] getUserMedia(video) success, tracks:', this.localStream.getTracks().map(t => t.kind))
      } catch (videoErr) {
        // 摄像头不可用（如同浏览器多标签抢占、无权限、无设备）：
        // 不自动切换为语音通话（callType 仍为 2，计费不变），仅降级本地媒体为纯音频，
        // 并通过 onVideoUnavailable 通知页面提示用户，由用户手动决策是否挂断切语音。
        console.warn('[WebRTC] video getUserMedia failed, using audio-only media:', videoErr?.message || videoErr)
        this.videoUnavailable = true
        const audioConstraints = { audio: true, video: false }
        this.localStream = await navigator.mediaDevices.getUserMedia(audioConstraints)
        console.log('[WebRTC] audio-only media success, tracks:', this.localStream.getTracks().map(t => t.kind))
        if (this.onVideoUnavailable) this.onVideoUnavailable(videoErr?.message || '摄像头不可用')
      }
    } else {
      const constraints = { audio: true, video: false }
      console.log('[WebRTC] getUserMedia(audio) start, constraints:', JSON.stringify(constraints))
      this.localStream = await navigator.mediaDevices.getUserMedia(constraints)
      console.log('[WebRTC] getUserMedia(audio) success, tracks:', this.localStream.getTracks().map(t => t.kind))
    }
    if (this.onLocalStream) this.onLocalStream(this.localStream)

    this.localStream.getTracks().forEach(track => {
      this.peerConnection.addTrack(track, this.localStream)
    })
  }

  // ===== 信令监听：全局只挂一次 =====
  // 放在服务层而不是页面里：接听 → 路由跳转 → 页面挂载之间存在时间窗，
  // 早到的 offer / ICE 若无监听会被直接丢弃，导致协商失败。
  attachSignalListeners() {
    if (this._signalsAttached) return
    this._signalsAttached = true

    // 主叫：被叫接听后，把 initiateCall 中已创建好的 offer 发出去
    socketService.on('call_accept', () => {
      if (this.isCaller) this.sendDelayedOffer()
    })

    socketService.on('webrtc_offer', (data) => {
      this.handleOffer(data.fromId, data.sdp)
    })

    socketService.on('webrtc_answer', (data) => {
      this.handleAnswer(data.fromId, data.sdp)
    })

    socketService.on('webrtc_ice_candidate', (data) => {
      this.handleIceCandidate(data.fromId, data.candidate)
    })
  }

  // ===== 主叫方：发起通话 =====
  async initiateCall(remoteId, callType = 1, callId = 0) {
    this.isCaller = true
    this.remoteUserId = remoteId
    this.callType = callType
    this.callId = callId
    this.cleanupDone = false
    this.videoUnavailable = false
    this.attachSignalListeners()
    this._setState('calling')

    try {
      this.peerConnection = new RTCPeerConnection(await getRtcConfiguration())
      this._setupPeerListeners(this.peerConnection, remoteId)
      await this._getLocalMedia(callType)

      const offer = await this.peerConnection.createOffer()
      await this.peerConnection.setLocalDescription(offer)

      // 通过Socket发送invite，标记为WebRTC模式
      socketService.emit('call_invite', {
        toId: remoteId,
        callType,
        trtcRoomId: '',
        callId,
        useWebRTC: true
      })

      // 等待对方接听后再发送offer（通过webrtc_ready事件触发）
      this._onReady = () => {
        socketService.emit('webrtc_offer', {
          toId: remoteId,
          sdp: this.peerConnection.localDescription
        })
      }
    } catch (error) {
      console.error('[WebRTC] 发起通话失败:', error)
      this._setState('failed')
      throw error
    }
  }

  // 对方已接听，可以发送offer
  onCalleeReady() {
    if (this._onReady) {
      this._onReady()
      this._onReady = null
    }
  }

  // 获取localDescription后延迟发送的offer
  sendDelayedOffer() {
    console.log('[WebRTC] sendDelayedOffer, has localDescription:', !!(this.peerConnection && this.peerConnection.localDescription))
    if (this.peerConnection && this.peerConnection.localDescription) {
      socketService.emit('webrtc_offer', {
        toId: this.remoteUserId,
        sdp: this.peerConnection.localDescription
      })
    }
  }

  // ===== 被叫方：接收通话并主动创建offer =====
  async handleIncomingCall(fromId, callType = 1, callId = 0) {
    this.isCaller = false
    this.remoteUserId = fromId
    this.callType = callType
    this.callId = callId
    this.cleanupDone = false
    this.videoUnavailable = false
    this.attachSignalListeners()
    this._setState('ringing')

    try {
      this.peerConnection = new RTCPeerConnection(await getRtcConfiguration())
      this._setupPeerListeners(this.peerConnection, fromId)
      await this._getLocalMedia(callType)

      this._setState('connecting')

      // 被叫不主动发 offer：统一由主叫收到 call_accept 后再发。
      // 否则双方同时 createOffer（glare），主叫 setRemoteDescription(offer) 会抛
      // InvalidStateError，通话直接判为连接失败。
      socketService.emit('call_accept', { toId: fromId, trtcRoomId: '' })
    } catch (error) {
      console.error('WebRTC 接听失败:', error)
      this._setState('failed')
      throw error
    }
  }

  // ===== 收到Offer =====
  async handleOffer(fromId, sdp) {
    console.log('[WebRTC] handleOffer from:', fromId, 'has PC:', !!this.peerConnection)
    try {
      // 如果还没有peerConnection（主叫方收到被叫方offer的特殊情况）
      if (!this.peerConnection) {
        this.peerConnection = new RTCPeerConnection(await getRtcConfiguration())
        this._setupPeerListeners(this.peerConnection, fromId)
        if (!this.localStream) {
          await this._getLocalMedia(this.callType)
        }
      }

      // 防御：本地若还挂着未协商的 offer（glare 场景），先回滚再接受远端 offer
      if (this.peerConnection.signalingState === 'have-local-offer') {
        try { await this.peerConnection.setLocalDescription({ type: 'rollback' }) } catch (e) { /* 忽略 */ }
      }

      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sdp))

      // 处理等待中的ICE candidates
      while (this.pendingCandidates.length > 0) {
        const c = this.pendingCandidates.shift()
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(c))
      }

      const answer = await this.peerConnection.createAnswer()
      await this.peerConnection.setLocalDescription(answer)

      socketService.emit('webrtc_answer', {
        toId: fromId,
        sdp: this.peerConnection.localDescription
      })
    } catch (error) {
      console.error('WebRTC 处理Offer失败:', error)
      this._setState('failed')
    }
  }

  // ===== 收到Answer =====
  async handleAnswer(fromId, sdp) {
    console.log('[WebRTC] handleAnswer from:', fromId)
    try {
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sdp))

      // 处理等待中的ICE candidates
      while (this.pendingCandidates.length > 0) {
        const c = this.pendingCandidates.shift()
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(c))
      }
    } catch (error) {
      console.error('WebRTC 处理Answer失败:', error)
      this._setState('failed')
    }
  }

  // ===== 收到ICE Candidate =====
  async handleIceCandidate(fromId, candidate) {
    // 只接受当前会话对端的 candidate，来源不符直接丢弃（F-13）
    if (this.remoteUserId == null || String(fromId) !== String(this.remoteUserId)) {
      console.warn('WebRTC 丢弃来源不匹配的 ICE candidate')
      return
    }
    try {
      const iceCandidate = new RTCIceCandidate(candidate)
      if (this.peerConnection && this.peerConnection.remoteDescription) {
        await this.peerConnection.addIceCandidate(iceCandidate)
      } else {
        this.pendingCandidates.push(candidate)
      }
    } catch (error) {
      console.error('WebRTC 处理ICE失败:', error)
    }
  }

  // ===== 挂断 =====
  hangup(duration = 0) {
    this._setState('ended')
    this._cleanupMedia()

    if (this.remoteUserId) {
      socketService.emit('call_end', {
        toId: this.remoteUserId,
        duration
      })
    }
  }

  // ===== 切换音频 =====
  toggleAudio(enabled) {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach(track => {
        track.enabled = enabled
      })
    }
  }

  // ===== 切换视频 =====
  toggleVideo(enabled) {
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach(track => {
        track.enabled = enabled
      })
    }
  }

  // ===== 切换扬声器 =====
  toggleSpeaker(enabled) {
    // App 原生端没有 document：扬声器切换交给原生通道/系统音量，这里跳过 DOM 枚举
    if (this.remoteStream && typeof document !== 'undefined') {
      const audioEls = document.querySelectorAll('audio')
      audioEls.forEach(el => {
        if (el.srcObject === this.remoteStream) {
          // 移动端不支持setSinkId时，静默忽略
        }
      })
    }
  }

  _cleanupMedia() {
    if (this.cleanupDone) return
    this.cleanupDone = true

    if (this._iceDisconnectedTimer) {
      clearTimeout(this._iceDisconnectedTimer)
      this._iceDisconnectedTimer = null
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop())
      this.localStream = null
    }
    if (this.peerConnection) {
      this.peerConnection.close()
      this.peerConnection = null
    }
    this.remoteStream = null
    this.pendingCandidates = []
  }

  cleanup() {
    this._cleanupMedia()
    this._setState('idle')
  }
}

// 全局单例：
// - App（VITE_USE_NATIVE_CALL=1 的自定义基座）→ 原生 Android WebRTC 插件
// - H5 / 默认 App 构建 → 浏览器 RTCPeerConnection（保持原逻辑）
export const webrtcCallService = isNativeCallAvailable() ? nativeCallService : new WebRTCCallService()
export default webrtcCallService
