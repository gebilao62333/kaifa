<template>
  <Transition name="toast">
    <view v-if="visible" :class="['toast', type]" @click="handleClick">
      <AppIcon :name="iconMap[type]" :size="16" />
      <text class="toast-message">{{ message }}</text>
    </view>
  </Transition>
</template>

<script setup>
import { watch } from 'vue'
import { TIMERS } from '../common/constants'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  message: {
    type: String,
    default: ''
  },
  type: {
    type: String,
    default: 'info',
    validator: (v) => ['success', 'error', 'warning', 'info'].includes(v)
  },
  duration: {
    type: Number,
    default: TIMERS.TOAST_DURATION
  },
  closable: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update:visible', 'close'])

const iconMap = {
  success: 'check',
  error: 'x',
  warning: 'alert',
  info: 'help-circle'
}

let timer = null

watch(() => props.visible, (val) => {
  if (val && props.duration > 0) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      close()
    }, props.duration)
  }
})

const close = () => {
  emit('update:visible', false)
  emit('close')
}

const handleClick = () => {
  if (props.closable) {
    close()
  }
}
</script>

<style scoped>
.toast {
  position: fixed;
  top: 80px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 20px;
  border-radius: 8px;
  font-size: 14px;
  z-index: 9999;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  cursor: pointer;
}

.toast.success {
  background-color: var(--color-online);
  color: #fff;
}

.toast.error {
  background-color: var(--color-danger);
  color: #fff;
}

.toast.warning {
  background-color: var(--color-warning);
  color: #fff;
}

.toast.info {
  background-color: #1890ff;
  color: #fff;
}

.toast-enter-active,
.toast-leave-active {
  transition: all 0.3s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-20px);
}

/* 桌面端：Toast 对齐画布顶部并随画布等比缩放 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .toast {
    /* 画布顶部 = (视口高 - 1200*scale)/2，Toast 距画布顶部 80px；max() 防止缩放失配时算到视口外 */
    top: max(0px, calc((100dvh - 1200px * var(--app-scale, 1)) / 2 + 80px * var(--app-scale, 1)));
    transform: translateX(-50%) scale(var(--app-scale, 1));
    transform-origin: top center;
  }

  .toast-enter-from,
  .toast-leave-to {
    transform: translateX(-50%) translateY(-20px) scale(var(--app-scale, 1));
  }
}
/* #endif */
</style>
