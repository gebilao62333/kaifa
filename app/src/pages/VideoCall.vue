<template>
  <view class="call-page">
    <view class="call-header">
      <text class="caller-info">{{ callerName }}</text>
      <text class="call-status">{{ callStatus }}</text>
      <text class="call-mode" v-if="callMode">{{ callMode === 'webrtc' ? (nativeCall ? '原生 WebRTC' : 'WebRTC') : 'TRTC' }}</text>
    </view>

    <view class="video-container">
      <view class="remote-video">
        <video ref="remoteVideoRef" playsinline></video>
        <!-- 等待/无远端流时的占位：布局与语音通话页 .call-visual 保持一致 -->
        <view class="video-placeholder" v-if="!remoteStream && !trtcActive && (!nativeCall || !isConnected)">
          <view class="avatar-circle">
            {{ callerName.charAt(0) }}
          </view>
          <view class="call-rate" v-if="videoPrice > 0">
            <text class="rate-label">{{ videoPrice }} 金币/分钟</text>
          </view>
          <view class="call-timer" v-if="isConnected">
            <text class="timer-text">{{ formattedDuration }}</text>
            <text class="cost-text" v-if="videoPrice > 0">费用：{{ totalCost }} 金币</text>
          </view>
        </view>
      </view>
      
      <!-- 远端画面在播时才显示顶部悬浮计时；等待阶段的计时在占位层内（同语音页） -->
      <view class="call-overlay" v-if="isConnected && (remoteStream || trtcActive || nativeCall)">
        <text class="overlay-timer">{{ formattedDuration }}</text>
        <text class="overlay-cost" v-if="videoPrice > 0">{{ totalCost }} 金币</text>
      </view>

      <!-- 摄像头不可用提示：通话继续（仅音频），由用户手动决策是否切语音 -->
      <view class="video-unavailable-banner" v-if="videoUnavailable">
        <AppIcon name="alert" :size="16" />
        <text class="banner-text">摄像头不可用，当前为语音通话，可手动挂断切换</text>
      </view>
    </view>
    
    <view class="call-actions">
      <view class="action-item">
        <button class="action-btn audio-btn" :class="{ active: audioEnabled }" @click="toggleAudio">
          <AppIcon :name="audioEnabled ? 'mic' : 'mic-off'" :size="30" />
        </button>
        <text class="action-label">{{ audioEnabled ? '麦克风开启' : '麦克风关闭' }}</text>
      </view>
      <view class="action-item">
        <button class="action-btn hangup-btn" @click="hangup">
          <AppIcon name="phone" :size="30" />
        </button>
        <text class="action-label">挂断</text>
      </view>
      <view v-if="nativeCall" class="action-item">
        <button class="action-btn switch-btn" @click="switchCamera">
          <AppIcon name="refresh" :size="30" />
        </button>
        <text class="action-label">切换</text>
      </view>
      <view class="action-item">
        <button class="action-btn video-btn" :class="{ active: videoEnabled }" @click="toggleVideo">
          <AppIcon :name="videoEnabled ? 'video' : 'eye-off'" :size="30" />
        </button>
        <text class="action-label">{{ videoEnabled ? '摄像头开启' : '摄像头关闭' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from '@/common/route';
import { callService } from '../services/callService';
import { webrtcCallService } from '../services/webrtcCallService';
import { socketService } from '../services/socketService';
import { trtcRoomService } from '../services/trtcRoomService';
import { isNativeCallAvailable, nativeSwitchCamera } from '../services/nativeCallAdapter';
import AppIcon from '../components/AppIcon.vue';
// U-30：通话页统一走 common/storage（App 端 uni.storage 与 localStorage 双写双读）
import storage from '@/common/storage';

const route = useRoute();
const router = useRouter();
// App 原生通道：画面由原生 SurfaceView 渲染，页面不再拿 MediaStream
const nativeCall = isNativeCallAvailable();

// 安全返回：直接进入 / 刷新 / 从分享链接打开时没有站内历史，
// router.back() 会退到 about:blank（空白页），因此先判断站内历史再决定回退还是回首页。
const safeBack = () => {
  try {
    const state = router.options && router.options.history ? router.options.history.state : null;
    if (state && state.back) router.back();
    else router.replace('/home');
  } catch (e) {
    router.replace('/home');
  }
};

const callerId = ref('');
const callerName = ref('对方');
const callStatus = ref('正在连接...');
const callMode = ref(null); // 'trtc' | 'webrtc'
const isConnected = ref(false);
const callId = ref(null);
const isConnecting = ref(true);
const connectionError = ref('');

const localStream = ref(null);
const remoteStream = ref(null);
const remoteVideoRef = ref(null);
const audioEnabled = ref(true);
const videoEnabled = ref(true);
const videoUnavailable = ref(false);
const videoPrice = ref(0);
const callDuration = ref(0);
const formattedDuration = ref('00:00');
const totalCost = ref(0);
let durationTimer = null;
// 主叫 60s 未接听自动取消并退出：后端清理器 120s 才把 status 置 5 且不下发事件，前端自行兜底
const UNANSWERED_TIMEOUT = 60000;
let unansweredTimer = null;
const clearUnansweredTimer = () => {
  if (unansweredTimer) {
    clearTimeout(unansweredTimer);
    unansweredTimer = null;
  }
};
const startUnansweredTimer = () => {
  console.log('[VideoCall] startUnansweredTimer - 60s timeout started')
  clearUnansweredTimer();
  unansweredTimer = setTimeout(() => {
    console.log('[VideoCall] unanswered timer fired (60s)')
    unansweredTimer = null;
    callStatus.value = '对方未接听';
    setTimeout(() => hangup(), 1500);
  }, UNANSWERED_TIMEOUT);
};

const isIncoming = ref(false);
// 主叫是否已被接听（后端 status 从 0 呼叫中变为 1）：区分「取消呼叫」与「结束通话」
const callAccepted = ref(false);
const handleCallAccepted = () => {
  console.log('[VideoCall] call_accept received - clearing unanswered timer')
  callAccepted.value = true;
  clearUnansweredTimer();
};
// TRTC 模式下远端画面由官方 SDK 直接渲染进 <video>，此时不要显示占位层
const trtcActive = ref(false);

// 绑定媒体流后再主动播放：<video> 不再写 autoplay，
// 避免元素还没有源时浏览器抛 NotSupportedError: no supported sources
const bindStream = (el, stream) => {
  if (!el || !stream) return;
  el.srcObject = stream;
  const played = el.play();
  if (played && typeof played.catch === 'function') played.catch(() => {});
};

const initCall = async () => {
  callerId.value = route.params.id;
  callerName.value = storage.getItem('callTargetName') || `用户${callerId.value}`;

  const saved = storage.getItem('callSettings');
  if (saved) {
    const settings = JSON.parse(saved);
    // video 开关关闭时为免费通话，单价为 0
    videoPrice.value = settings.video ? (settings.videoPrice || 0) : 0;
  }

  isIncoming.value = route.query.incoming === '1';

  // 设置 WebRTC 回调
  webrtcCallService.setCallbacks({
    onRemoteStream: (stream) => {
      if (nativeCall) return;
      remoteStream.value = stream;
      bindStream(remoteVideoRef.value, stream);
    },
    onLocalStream: (stream) => {
      if (nativeCall) return;
      localStream.value = stream;
    },
    onCallStateChange: (state) => {
      console.log('[VideoCall] onCallStateChange:', state, 'isConnected:', isConnected.value, 'callAccepted:', callAccepted.value)
      if (state === 'connected') {
        isConnected.value = true;
        isConnecting.value = false;
        callStatus.value = '已连接';
        startDurationTimer();
      } else if (state === 'disconnected' || state === 'failed') {
        callStatus.value = state === 'failed' ? '连接失败' : '对方已挂断';
        setTimeout(() => hangup(), 1500);
      }
    },
    onVideoUnavailable: (reason) => {
      console.warn('[VideoCall] video unavailable:', reason)
      videoUnavailable.value = true;
    }
  });

  // 被叫先接听后挂载页面：摄像头可能已在接听阶段判定为不可用，回灌一次
  if (webrtcCallService.videoUnavailable) {
    videoUnavailable.value = true;
  }

  // 设置 callService 回调
  callService.setCallbacks({
    onDurationTick: (duration) => {
      callDuration.value = duration;
      const m = Math.floor(duration / 60).toString().padStart(2, '0');
      const s = (duration % 60).toString().padStart(2, '0');
      formattedDuration.value = `${m}:${s}`;
      totalCost.value = Math.ceil(duration / 60) * videoPrice.value;
    },
    onCallEnd: (duration) => {
      if (durationTimer) {
        clearInterval(durationTimer);
        durationTimer = null;
      }
    }
  });

  // 主叫监听接听事件：接听后即使媒体还没连上，挂断也必须走 endCall（发 call_end），
  // 否则对端通话页会一直停在「正在连接」，只能等本地超时。
  socketService.on('call_accept', handleCallAccepted);

  try {
    if (isIncoming.value) {
      // 被叫方：WebRTC 的 PeerConnection 与本地流已在 acceptCall 时建好
      const modeFromQuery = route.query.mode;
      const useWebRTC = modeFromQuery
        ? modeFromQuery === 'webrtc'
        : (callService.currentMode === 'webrtc' || storage.getItem('_pendingCallMode') === 'webrtc');
      callMode.value = useWebRTC ? 'webrtc' : 'trtc';

      if (useWebRTC) {
        if (!nativeCall) localStream.value = webrtcCallService.localStream;
      } else {
        // TRTC 通道：房间号由来电方通过 ?room= 带入
        await trtcRoomService.join({ callType: 2, roomId: route.query.room });
        trtcRoomService.setRemoteView(remoteVideoRef.value);
        trtcActive.value = true;
      }

      // 被叫是「先接通、后挂载页面」，回调回灌可能已置为已连接，不能覆盖回去
      if (!isConnected.value) {
        callStatus.value = '正在连接...';
        isConnecting.value = true;
      }

    } else {
      const result = await callService.startCall(
        callerId.value,
        2,
        route.query.companion === '1',
        Number(route.query.orderId) || 0
      );
      callMode.value = result.mode;
      callId.value = result.callId;

      if (result.mode === 'webrtc') {
        if (!nativeCall) localStream.value = webrtcCallService.localStream;
      } else {
        await trtcRoomService.join({ callType: 2, roomId: result.trtcRoomId });
        trtcRoomService.setRemoteView(remoteVideoRef.value);
        trtcActive.value = true;
      }

      callStatus.value = '等待对方接听...';
      isConnecting.value = true;
      startUnansweredTimer();
    }

    // 信令已下沉到 webrtcCallService，这里只保留挂断提示
    socketService.on('call_end', () => {
      console.log('[VideoCall] received call_end socket event')
      callStatus.value = '对方已挂断';
      setTimeout(() => hangup(), 1500);
    });
  } catch (error) {
    console.error('初始化通话失败:', error);
    connectionError.value = error.message || '无法建立通话连接';
    callStatus.value = '连接失败';
    setTimeout(() => {
      safeBack();
    }, 2000);
  }
};

const startDurationTimer = () => {
  callService.startDurationTimer();
};

const toggleAudio = () => {
  audioEnabled.value = !audioEnabled.value;
  callService.toggleAudio(audioEnabled.value);
  if (!callMode.value || callMode.value === 'trtc') {
    if (localStream.value) {
      localStream.value.getAudioTracks().forEach(track => {
        track.enabled = audioEnabled.value;
      });
    }
  }
};

const toggleVideo = () => {
  videoEnabled.value = !videoEnabled.value;
  callService.toggleVideo(videoEnabled.value);
  if (!callMode.value || callMode.value === 'trtc') {
    if (localStream.value) {
      localStream.value.getVideoTracks().forEach(track => {
        track.enabled = videoEnabled.value;
      });
    }
  }
};

const switchCamera = () => {
  // 「切换」按钮仅在 App 原生通话通道显示，由原生 SDK 切换前后摄像头
  nativeSwitchCamera();
};

const hangup = async () => {
  console.log('[VideoCall] hangup called, isConnected:', isConnected.value, 'isIncoming:', isIncoming.value, 'callAccepted:', callAccepted.value, new Error().stack)
  clearUnansweredTimer();
  if (durationTimer) {
    clearInterval(durationTimer);
    durationTimer = null;
  }

  // 未接通就挂断（后端 status=0 呼叫中）：走 cancelCall 发 call_cancel，
  // 让对方立刻关闭来电弹窗；endCall 发的是 call_end，弹窗要等 60s 超时才会消失（P1-7）。
  // 已接听后（status=1，即使媒体还在协商）必须走 endCall，否则对端通话页收不到 call_end。
  if (!isConnected.value && !isIncoming.value && !callAccepted.value) {
    await callService.cancelCall(callId.value);
  } else {
    await callService.endCall(callDuration.value);
  }

  if (localStream.value && callMode.value !== 'webrtc') {
    localStream.value.getTracks().forEach(track => track.stop());
    localStream.value = null;
  }

  remoteStream.value = null;

  // 只清理本页注册的挂断提示；WebRTC 信令监听由 webrtcCallService 全局持有，不能在此注销
  socketService.off('call_end');

  safeBack();
};

onMounted(() => {
  initCall();
});

onUnmounted(() => {
  clearUnansweredTimer();
  if (durationTimer) {
    clearInterval(durationTimer);
    durationTimer = null;
  }
  callService.cleanup();
  socketService.off('call_end');
  socketService.off('call_accept', handleCallAccepted);
});
</script>

<style scoped>
.call-page {
  min-height: 100vh;
  min-height: 100dvh;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
  display: flex;
  flex-direction: column;
}

/* 桌面端 uni-app 壳固定 1200px，100dvh 只等于浏览器视口高度，底部会留空 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .call-page {
    min-height: 100%;
    height: 100%;
  }
}
/* #endif */

.call-header {
  padding: 60px 20px 30px;
  text-align: center;
  position: relative;
}

.caller-info {
  display: block;
  font-size: 24px;
  font-weight: bold;
  color: white;
  margin-bottom: 8px;
}

.call-status {
  display: block;
  font-size: 14px;
  color: rgba(255,255,255,0.7);
}

.call-mode {
  display: inline-block;
  font-size: 12px;
  color: rgba(255,255,255,0.5);
  background: rgba(255,255,255,0.1);
  padding: 2px 8px;
  border-radius: 8px;
  margin-top: 6px;
}

.video-container {
  /* 固定高度 700px，与语音页 .call-visual 一致，底部按钮区随之上移；
     flex-basis:0% 会覆盖 height，故不能保留 flex:1 */
  height: 700px;
  position: relative;
  padding: 20px;
}

.remote-video {
  width: 100%;
  height: 100%;
  border-radius: 16px;
  overflow: hidden;
  position: relative;
}

.remote-video video {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* H5 下 <video> 被编译为 uni-video 组件：容器自带黑底且 scoped 选择器命不中内部，
   需 :deep() 透出页面背景并铺满容器；原生/小程序端不受影响 */
.remote-video :deep(uni-video),
.remote-video :deep(.uni-video-container) {
  width: 100%;
  height: 100%;
  background: transparent;
}

.remote-video :deep(video) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: transparent;
}

/* uni-video 的封面遮罩层：未开始播放时以 rgba(1,1,1,0.5) 黑罩盖住整个区域，
   通话页不需要它（占位头像层在其上方），直接隐藏 */
.remote-video :deep(.uni-video-cover),
.remote-video :deep(.uni-video-cover-play-button) {
  display: none;
}

.video-unavailable-banner {
  position: absolute;
  top: 30px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 152, 0, 0.9);
  color: #fff;
  padding: 8px 16px;
  border-radius: 20px;
  font-size: 13px;
  z-index: 10;
  box-shadow: 0 2px 12px rgba(0,0,0,0.3);
}

.banner-text {
  color: #fff;
  font-size: 13px;
}

.video-placeholder {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 5;
  /* 与语音通话页 .call-visual 一致：视觉区上移 100px */
  transform: translateY(-100px);
}

.avatar-circle {
  width: 160px;
  height: 160px;
  border-radius: 8px;
  background: var(--gradient-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 60px;
  color: white;
  margin-bottom: 40px;
  box-shadow: 0 8px 32px rgba(102,126,234,0.3);
}

/* 以下与语音通话页 AudioCall 保持一致：头像下方的单价与计时 */
.call-rate {
  margin-bottom: 8px;
}

.rate-label {
  font-size: 14px;
  color: rgba(255,255,255,0.7);
  background: rgba(255,255,255,0.1);
  padding: 4px 16px;
  border-radius: 12px;
}

.call-timer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin-bottom: 16px;
}

.timer-text {
  font-size: 32px;
  font-weight: bold;
  color: white;
  font-variant-numeric: tabular-nums;
}

.cost-text {
  font-size: 13px;
  color: rgba(255,255,255,0.6);
}

.call-overlay {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  z-index: 10;
  pointer-events: none;
}

.overlay-timer {
  font-size: var(--font-2xl);
  font-weight: bold;
  color: white;
  text-shadow: 0 2px 8px rgba(0,0,0,0.5);
  font-variant-numeric: tabular-nums;
}

.overlay-cost {
  font-size: 12px;
  color: rgba(255,255,255,0.8);
  text-shadow: 0 1px 4px rgba(0,0,0,0.5);
}

.call-actions {
  display: flex;
  justify-content: center;
  gap: 140px;
  padding: 30px 20px;
  padding-bottom: calc(30px + env(safe-area-inset-bottom));
}

/* 手机端：140px 固定间距会把按钮推出屏幕，按视口宽度收缩 */
@media (max-width: 767px) {
  .call-actions {
    gap: clamp(16px, 6vw, 40px);
    padding: 20px 16px calc(20px + env(safe-area-inset-bottom));
  }
}

.action-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.action-label {
  font-size: 12px;
  color: rgba(255,255,255,0.7);
  white-space: nowrap;
}

.action-btn {
  width: 70px;
  height: 70px;
  border-radius: 50%;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  cursor: pointer;
  transition: all 0.2s;
}

.audio-btn {
  background: rgba(255,255,255,0.15);
}

.audio-btn:hover {
  background: rgba(255,255,255,0.25);
}

.audio-btn.active {
  background: rgba(102,126,234,0.8);
}

.video-btn {
  background: rgba(255,255,255,0.15);
}

.video-btn:hover {
  background: rgba(255,255,255,0.25);
}

.video-btn.active {
  background: rgba(102,126,234,0.8);
}

.switch-btn {
  background: rgba(255,255,255,0.15);
}

.switch-btn:hover {
  background: rgba(255,255,255,0.25);
}

.hangup-btn {
  background: rgba(255,107,107,0.9);
}

.hangup-btn:hover {
  background: rgba(255,107,107,1);
  transform: scale(1.05);
}

/* 手机端：固定 700px 视频区会把底部操作栏挤出视口，改为整屏 flex 布局 */
@media (max-width: 767px) {
  .call-page {
    height: 100vh;
    height: 100dvh;
    min-height: 0;
    overflow: hidden;
  }

  .call-header {
    padding: 40px 20px 20px;
    flex: 0 0 auto;
  }

  .video-container {
    height: auto;
    flex: 1 1 auto;
    min-height: 0;
    padding: 16px;
  }

  .call-actions {
    flex: 0 0 auto;
  }
}
</style>
