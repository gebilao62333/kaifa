<template>
  <!--
    用户行：头像 + 昵称（+ 可选副标题）+ 右侧操作按钮。
    关注/粉丝/访客等「人」列表共用；操作按钮语义由页面通过 tone 指定：
      primary = 强调动作（+ 关注），muted = 已完成的次要态（已关注）
  -->
  <view class="user-card" role="button" @click="emit('click', user)">
    <SafeImage
      class="user-avatar"
      :src="user.avatar"
      :fallback="user.name"
      mode="aspectFill"
    />
    <view class="user-info">
      <view class="user-name">{{ user.name }}</view>
      <view v-if="user.desc" class="user-desc">{{ user.desc }}</view>
    </view>
    <button
      v-if="actionText"
      class="action-btn"
      :class="{ primary: actionTone === 'primary' }"
      :disabled="actionDisabled"
      @click.stop="emit('action', user)"
    >{{ actionText }}</button>
    <slot />
  </view>
</template>

<script setup>
import SafeImage from '@/components/SafeImage.vue'

defineProps({
  user: { type: Object, required: true },
  actionText: { type: String, default: '' },
  // primary = 主色强调；muted = 浅底次要态
  actionTone: { type: String, default: 'muted' },
  actionDisabled: { type: Boolean, default: false }
})

const emit = defineEmits(['click', 'action'])
</script>

<style scoped>
.user-card {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  padding: var(--space-md);
  border: var(--card-border, 1px solid var(--border));
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard);
}

@media (hover: hover) {
  .user-card:hover {
    border-color: var(--border-strong);
  }
}

.user-avatar {
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 50%;
  object-fit: cover;
}

.user-info {
  flex: 1;
  min-width: 0;
}

.user-name {
  font-size: var(--font-lg);
  font-weight: 500;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-desc {
  margin-top: var(--space-2xs);
  font-size: var(--font-sm);
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.action-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  flex: none;
  padding: var(--space-xs) var(--space-md);
  font-size: var(--font-sm);
  border-radius: var(--radius-pill);
  border: none;
  cursor: pointer;
  white-space: nowrap;
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
  transition: opacity var(--duration-fast) var(--ease-standard);
}

/* 强调动作才用主色渐变，已完成的次要态保持浅底，避免一屏全是渐变按钮 */
.action-btn.primary {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-primary-btn);
}

.action-btn:active {
  opacity: 0.7;
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.action-btn:disabled,
.action-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
