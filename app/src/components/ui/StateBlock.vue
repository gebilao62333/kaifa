<template>
  <!--
    列表三态块：加载中 / 空数据 / 加载失败。
    各页面曾各自手写一套（spinner + 文案 + 重试按钮），这里统一收敛：
    state: 'loading' | 'empty' | 'error'
  -->
  <view class="state-block" :class="[`state-${state}`, { 'state-block--fill': fill }]">
    <template v-if="state === 'loading'">
      <view class="loading-state">
        <view class="loading-spinner"></view>
        <view class="loading-text">{{ loadingText }}</view>
      </view>
    </template>

    <template v-else-if="state === 'error'">
      <view class="error-state">
        <AppIcon class="error-icon" name="alert" :size="40" />
        <view class="error-text">{{ errorText }}</view>
        <button class="retry-btn" @click="emit('retry')">{{ retryText }}</button>
      </view>
    </template>

    <template v-else>
      <view class="empty-state">
        <AppIcon class="empty-icon" :name="emptyIcon" :size="40" />
        <view class="empty-text">{{ emptyText }}</view>
        <view v-if="emptyHint" class="empty-hint">{{ emptyHint }}</view>
        <button v-if="actionText" class="retry-btn" @click="emit('action')">{{ actionText }}</button>
      </view>
    </template>
  </view>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  state: {
    type: String,
    default: 'loading',
    validator: (value) => ['loading', 'empty', 'error'].includes(value)
  },
  loadingText: { type: String, default: '加载中…' },
  emptyText: { type: String, default: '暂无数据' },
  emptyHint: { type: String, default: '' },
  emptyIcon: { type: String, default: 'ghost' },
  errorText: { type: String, default: '加载失败，请稍后重试' },
  retryText: { type: String, default: '重新加载' },
  actionText: { type: String, default: '' },
  // 整页空态：为真时撑开半屏并垂直居中（仅当页面只有这一个区块时使用）
  fill: { type: Boolean, default: false }
})

const emit = defineEmits(['retry', 'action'])
</script>

<style scoped>
.state-block {
  width: 100%;
}

/* 整页空态（列表页只有这一个区块时）：半屏高度内垂直居中。
   不按「100dvh - 顶部导航 - 底栏」精确计算：导航高度因页面而异（首页含搜索栏），
   算大了会让空态页凭空多出滚动条，算小了又贴顶，半屏是最稳的折中 */
.state-block--fill {
  min-height: 50dvh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.loading-state,
.empty-state,
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-xl) 0;
  width: 100%;
  box-sizing: border-box;
}

.loading-spinner {
  width: 28px;
  height: 28px;
  border: 2px solid var(--divider);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: state-spin 0.8s linear infinite;
}

@keyframes state-spin {
  to { transform: rotate(360deg); }
}

.loading-text {
  font-size: var(--font-sm);
  color: var(--text-muted);
  margin-top: var(--space-sm);
}

.empty-icon,
.error-icon {
  margin-bottom: var(--space-sm);
  color: var(--text-hint);
}

.empty-text,
.error-text {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.empty-hint {
  margin-top: var(--space-2xs);
  font-size: var(--font-xs);
  color: var(--text-hint);
}

.error-text {
  margin-bottom: var(--space-md);
}

.retry-btn {
  margin-top: var(--space-xs);
  padding: var(--space-xs) var(--space-xl);
  border: none;
  border-radius: var(--radius-pill);
  background: var(--gradient-primary);
  color: #fff;
  font-size: var(--font-sm);
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  transition: transform var(--duration-fast) var(--ease-standard);
}

.retry-btn:active {
  transform: scale(0.97);
}
</style>
