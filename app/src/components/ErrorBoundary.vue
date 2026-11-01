<template>
  <view v-if="hasError" class="error-boundary">
    <view class="error-content">
      <AppIcon class="error-icon" name="alert" :size="64" style="color:#f59e0b" />
      <view class="error-title">页面加载出错</view>
      <view class="error-message">{{ errorMessage }}</view>
      <button class="retry-btn" @click="handleRetry">重新加载</button>
    </view>
  </view>
  <template v-else>
    <!-- key 变化时强制卸载并重建整个子树，替代整页刷新 -->
    <BoundaryContent :key="retryKey">
      <slot></slot>
    </BoundaryContent>
  </template>
</template>

<script setup>
import { ref, onErrorCaptured, defineComponent } from 'vue'
import AppIcon from '@/components/AppIcon.vue'

// 承载默认插槽的轻量组件：retry 时递增 retryKey，Vue 会卸载旧实例并
// 重新挂载该组件（含插槽内容），从而只重建出错子树而非整页刷新。
const BoundaryContent = defineComponent({
  name: 'ErrorBoundaryContent',
  setup(_, { slots }) {
    return () => (slots.default ? slots.default() : null)
  }
})

const hasError = ref(false)
const errorMessage = ref('')
const componentStack = ref('')
const retryKey = ref(0)

const handleRetry = () => {
  hasError.value = false
  errorMessage.value = ''
  componentStack.value = ''
  retryKey.value += 1
}

onErrorCaptured((error, instance, info) => {
  hasError.value = true
  errorMessage.value = error.message || '未知错误'
  componentStack.value = info
  
  console.error('[ErrorBoundary] 捕获到错误:', error)
  console.error('[ErrorBoundary] 组件信息:', instance)
  console.error('[ErrorBoundary] 错误位置:', info)
  
  return false
})
</script>

<style scoped>
.error-boundary {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100dvh;
  background-color: var(--surface-sunken, #f2f3f7);
}

.error-content {
  text-align: center;
  padding: 40px;
  background-color: var(--surface, #fff);
  border-radius: 16px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
}

.error-icon {
  margin-bottom: 20px;
}

.error-title {
  font-size: var(--font-xl);
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 12px;
}

.error-message {
  font-size: 14px;
  color: var(--text-muted);
  margin-bottom: 24px;
  max-width: 300px;
  word-break: break-all;
}

.retry-btn {
  background: var(--gradient-primary);
  color: #fff;
  border: none;
  padding: 12px 32px;
  border-radius: 50px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.retry-btn:active {
  transform: scale(0.97);
}
</style>