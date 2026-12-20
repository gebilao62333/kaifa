<template>
  <view v-if="visible" class="burn-mask" @click.self="requestClose">
    <view class="burn-layer" @contextmenu.prevent="onBlockAction('长按保存已被禁止')">
      <view class="burn-topbar">
        <AppIcon name="flame" :size="16" />
        <text class="burn-topbar-text">阅后即焚 · 仅可查看 1 次</text>
      </view>

      <view class="burn-body" @click.stop>
        <image
          v-if="isImage"
          class="burn-media"
          :src="url"
          mode="aspectFit"
          @load="onViewed"
          @error="onLoadError"
        />
        <video
          v-else
          class="burn-media"
          :src="url"
          controls
          autoplay
          playsinline
          @play="onViewed"
          @error="onLoadError"
        ></video>
        <!-- 水印层：不接收事件，仅用于事后溯源与警示 -->
        <view class="burn-watermark">
          <text v-for="i in 6" :key="i">{{ watermarkText }}</text>
        </view>
      </view>

      <view class="burn-tip">
        <AppIcon name="shield" :size="14" />
        <text class="burn-tip-text">为保护隐私，本内容禁止截屏、录屏与保存</text>
      </view>

      <view class="burn-close" @click="requestClose">
        <AppIcon name="x" :size="20" />
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import AppIcon from './AppIcon.vue'
import { toast } from '../composables/useToast'

const props = defineProps({
  visible: { type: Boolean, default: false },
  // image | video
  mediaType: { type: String, default: 'image' },
  url: { type: String, default: '' },
  // 水印文案（一般为「昵称 ID」），用于事后溯源
  watermarkText: { type: String, default: '阅后即焚' }
})

const emit = defineEmits(['viewed', 'close', 'blocked'])

const isImage = computed(() => props.mediaType === 'image')
// 一条内容只上报一次「已查看」，避免 video 反复 play 触发多次销毁请求
const reported = ref(false)

watch(() => props.visible, (v) => {
  if (v) {
    reported.value = false
    bindGuards()
  } else {
    unbindGuards()
  }
})

const onViewed = () => {
  if (reported.value) return
  reported.value = true
  emit('viewed')
}

const onLoadError = () => {
  toast.error('内容加载失败，请稍后重试')
}

const requestClose = () => {
  emit('close')
}

/**
 * 防截图/防录屏：
 * - 键盘：PrintScreen、Ctrl/Cmd+P、Cmd+Shift+3/4/5（macOS 截屏组合）一律拦截并提示；
 * - 切后台/失焦：多数录屏与截屏工具会触发，直接关闭查看器并上报「疑似截屏」；
 * - 右键/长按：交给模板上的 @contextmenu.prevent 拦截。
 * 说明：系统级截屏（Android/iOS 物理按键、操作系统快捷键）前端无法真正阻断，
 * 这里做的是「提示 + 拦截已知入口 + 事后水印溯源」，配合服务端一次即焚降低泄露面。
 */
const onKeyDown = (e) => {
  if (!props.visible) return
  const key = (e.key || '').toLowerCase()
  const meta = e.metaKey || e.ctrlKey
  const isPrintScreen = key === 'printscreen' || key === 'prtsc' || e.keyCode === 44
  const isPrint = meta && key === 'p'
  const isMacCapture = e.metaKey && e.shiftKey && ['3', '4', '5'].includes(key)
  if (isPrintScreen || isPrint || isMacCapture) {
    e.preventDefault()
    e.stopPropagation()
    onBlockAction('该内容禁止截屏或打印')
  }
}

const onVisibilityOrBlur = () => {
  if (!props.visible) return
  onBlockAction('检测到切屏，已为你关闭')
  requestClose()
}

const onBlockAction = (message) => {
  toast.error(message)
  emit('blocked', message)
}

const bindGuards = () => {
  if (typeof document === 'undefined') return
  document.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('visibilitychange', onVisibilityOrBlur)
  if (typeof window !== 'undefined') window.addEventListener('blur', onVisibilityOrBlur)
}

const unbindGuards = () => {
  if (typeof document === 'undefined') return
  document.removeEventListener('keydown', onKeyDown, true)
  document.removeEventListener('visibilitychange', onVisibilityOrBlur)
  if (typeof window !== 'undefined') window.removeEventListener('blur', onVisibilityOrBlur)
}

onMounted(() => {
  if (props.visible) bindGuards()
})

onUnmounted(() => {
  unbindGuards()
})
</script>

<style scoped>
.burn-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: #000;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
}

.burn-layer {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  /* 禁止选中/长按弹出「保存图片」菜单 */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.burn-topbar {
  position: absolute;
  top: calc(16px + var(--status-bar-height, 0px) + env(safe-area-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 16px;
  background: rgba(255, 107, 107, 0.16);
  color: #ff8a8a;
}

.burn-topbar-text {
  font-size: 12px;
}

.burn-body {
  position: relative;
  width: 100%;
  max-height: 76vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.burn-media {
  width: 100%;
  max-height: 76vh;
}

.burn-watermark {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  align-items: center;
  pointer-events: none;
  overflow: hidden;
}

/* H5 把 <text> 编译成 <uni-text>，标签选择器需双写 */
.burn-watermark text,
.burn-watermark uni-text {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.16);
  transform: rotate(-18deg);
  white-space: nowrap;
}

.burn-tip {
  position: absolute;
  bottom: calc(28px + env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.1);
}

.burn-tip-text {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.75);
}

.burn-close {
  position: absolute;
  right: 16px;
  top: calc(16px + var(--status-bar-height, 0px) + env(safe-area-inset-top, 0px));
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
</style>
