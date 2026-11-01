<template>
  <Teleport to="body">
    <Transition name="slide-up">
      <view class="incoming-call-overlay" v-if="visible">
        <view class="incoming-call-card">
          <view class="caller-avatar">
            {{ callerInfo.nickname?.charAt(0) || '?' }}
          </view>
          <view class="caller-name">{{ callerInfo.nickname || '未知用户' }}</view>
          <view class="call-type">
            <AppIcon :name="callerInfo.callType === 2 ? 'video' : 'phone'" :size="14" />
            {{ callerInfo.callType === 2 ? '视频通话' : '语音通话' }}
          </view>
          <view class="call-tip">邀请你进行{{ callerInfo.callType === 2 ? '视频' : '语音' }}通话</view>

          <view class="action-buttons">
            <view class="action-btn reject-btn" @click="handleReject">
              <text class="btn-icon"><AppIcon name="phone-off" :size="28" /></text>
              <text class="btn-text">拒绝</text>
            </view>
            <view class="action-btn accept-btn" @click="handleAccept">
              <text class="btn-icon"><AppIcon name="phone" :size="28" /></text>
              <text class="btn-text">接听</text>
            </view>
          </view>

          <view class="call-timer" v-if="ringing">
            响铃中 {{ ringDuration }}s
          </view>
        </view>
      </view>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch, onUnmounted } from 'vue'
import { useRouter } from '@/common/route'
import { callService } from '../services/callService'
import { socketService } from '../services/socketService'
import storage from '../common/storage'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const visible = ref(false)
const ringing = ref(false)
const ringDuration = ref(0)
const callerInfo = ref({
  callerId: null,
  nickname: '',
  avatar: '',
  callType: 1,
  callId: null,
  useWebRTC: false,
  trtcRoomId: ''
})

let ringTimer = null
let rejectCallback = null
let acceptCallback = null

const showIncomingCall = (info) => {
  callerInfo.value = {
    callerId: info.fromId,
    nickname: info.fromName || `用户${info.fromId}`,
    avatar: info.fromAvatar || '',
    callType: info.callType || 1,
    callId: info.callId || 0,
    useWebRTC: info.useWebRTC || false,
    trtcRoomId: info.trtcRoomId || ''
  }
  visible.value = true
  ringing.value = true
  ringDuration.value = 0

  ringTimer = setInterval(() => {
    ringDuration.value++
    if (ringDuration.value >= 60) {
      handleReject()
    }
  }, 1000)

  socketService.on('call_cancel', handleCallCancelled)
  socketService.on('call_reject', handleCallCancelled)
  // 兜底：对端直接挂断时发的是 call_end（未接通取消发 call_cancel）。不监听的话
  // 弹窗只能等 60s 超时自动拒绝，主叫已经放弃、被叫还在响铃（P1-7）。
  socketService.on('call_end', handleCallCancelled)
}

const hideIncomingCall = () => {
  visible.value = false
  ringing.value = false
  if (ringTimer) {
    clearInterval(ringTimer)
    ringTimer = null
  }
  socketService.off('call_cancel', handleCallCancelled)
  socketService.off('call_reject', handleCallCancelled)
  socketService.off('call_end', handleCallCancelled)
}

const handleCallCancelled = () => {
  hideIncomingCall()
}

const handleAccept = async () => {
  try {
    await callService.acceptCall({
      callId: callerInfo.value.callId,
      callerId: callerInfo.value.callerId,
      callType: callerInfo.value.callType,
      useWebRTC: callerInfo.value.useWebRTC
    })
    hideIncomingCall()

    // 把「被叫」与通道一并带进通话页：
    //  - incoming=1 → 页面走被叫分支，不会被当成主叫再发起一通新通话
    //  - mode       → 页面与 acceptCall 中的通道判断保持一致
    const mode = callerInfo.value.useWebRTC ? 'webrtc' : 'trtc'
// 走统一存储适配器：App 端双写 uni.storage，通话页冷启动/原生侧也能读到
    storage.setItem('_pendingCallMode', mode)
    const target = callerInfo.value.callType === 2 ? 'video' : 'audio'
    const room = callerInfo.value.trtcRoomId ? `&room=${encodeURIComponent(callerInfo.value.trtcRoomId)}` : ''
    router.push(`/call/${callerInfo.value.callerId}/${target}?incoming=1&mode=${mode}${room}`)
  } catch (error) {
    console.error('接听失败:', error)
    hideIncomingCall()
  }
}

const handleReject = async () => {
  if (callerInfo.value.callId) {
    try {
      await callService.rejectCall(callerInfo.value.callId, callerInfo.value.useWebRTC)
    } catch (error) {
      console.error('拒绝失败:', error)
    }
  }
  hideIncomingCall()
}

watch(visible, (val) => {
  if (!val && ringTimer) {
    clearInterval(ringTimer)
    ringTimer = null
  }
})

onUnmounted(() => {
  if (ringTimer) {
    clearInterval(ringTimer)
  }
  socketService.off('call_cancel', handleCallCancelled)
  socketService.off('call_reject', handleCallCancelled)
  socketService.off('call_end', handleCallCancelled)
})

defineExpose({
  showIncomingCall,
  hideIncomingCall
})
</script>

<style scoped>
.incoming-call-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

/* 桌面端：来电全屏遮罩约束到 800×1200 画布内并等比缩放 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .incoming-call-overlay {
    top: auto;
    left: auto;
    right: auto;
    bottom: auto;
    width: 800px;
    height: 1200px;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%) scale(var(--app-scale, 1));
    transform-origin: center center;
  }
}
/* #endif */

.incoming-call-card {
  background: linear-gradient(145deg, #2a2a3e 0%, #1a1a2e 100%);
  border-radius: 24px;
  padding: 40px 30px 30px;
  text-align: center;
  width: 85%;
  max-width: 320px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}

.caller-avatar {
  width: 100px;
  height: 100px;
  border-radius: 50%;
  background: var(--gradient-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40px;
  color: white;
  margin: 0 auto 20px;
  box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}

.caller-name {
  font-size: 22px;
  font-weight: 600;
  color: #fff;
  margin-bottom: 8px;
}

.call-type {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.7);
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.call-tip {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  margin-bottom: 30px;
}

.action-buttons {
  display: flex;
  justify-content: center;
  gap: 40px;
  margin-bottom: 20px;
}

.action-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
}

.btn-icon {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  margin-bottom: 8px;
  transition: transform 0.2s;
}

.reject-btn .btn-icon {
  background: #ff5252;
}

.accept-btn .btn-icon {
  background: #4caf50;
}

.action-btn:active .btn-icon {
  transform: scale(0.97);
}

.btn-text {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}

.call-timer {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s ease;
}

.slide-up-enter-from,
.slide-up-leave-to {
  opacity: 0;
  transform: translateY(100%);
}
</style>