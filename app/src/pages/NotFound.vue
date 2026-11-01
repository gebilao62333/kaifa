<template>
  <view class="not-found">
    <view class="illustration">
      <AppIcon name="ghost" :size="64" />
    </view>
    <view class="code">404</view>
    <view class="text">页面不存在或已被移除</view>
    <button class="btn" type="button" @click="goHome">返回首页</button>
  </view>
</template>

<script setup>
import { useRouter } from '@/common/route'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const goHome = () => router.replace('/home')
</script>

<style scoped>
.not-found {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-xl);
  background: var(--bg-page);
  text-align: center;
}

.illustration {
  color: var(--text-hint);
  margin-bottom: var(--space-sm);
}

.code {
  font-size: 56px;
  font-weight: 700;
  color: var(--color-primary);
  font-variant-numeric: tabular-nums;
}

.text {
  margin: var(--space-sm) 0 var(--space-lg);
  font-size: var(--font-base);
  color: var(--text-secondary);
}

.btn {
  padding: var(--space-xs) var(--space-xl);
  border: none;
  border-radius: var(--radius-pill);
  background: var(--gradient-primary);
  color: #fff;
  font-size: var(--font-lg);
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  transition: transform var(--duration-fast) var(--ease-standard);
}

.btn:active {
  transform: scale(0.97);
}
</style>
