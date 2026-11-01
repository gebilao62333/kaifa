<template>
  <!-- 九宫格菜单项：图标 + 文案 + 可选徽标，点击外抛由页面统一处理跳转 -->
  <view class="menu-item" role="button" tabindex="0" :aria-label="text" @click="emit('click')" @keydown.enter.prevent="emit('click')">
    <view class="menu-icon-wrap" :class="{ gold: gold }">
      <AppIcon :name="icon" :size="22" class="menu-icon" />
    </view>
    <text class="menu-text">{{ text }}</text>
    <text v-if="badge" class="menu-badge">{{ badge }}</text>
  </view>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  icon: { type: String, required: true },
  text: { type: String, required: true },
  badge: { type: String, default: '' },
  gold: { type: Boolean, default: false }
})

const emit = defineEmits(['click'])
</script>

<style scoped>
.menu-item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  padding: var(--space-md) var(--space-xs);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color var(--duration-fast) var(--ease-standard);
  /* 在 CSS Grid 中显式铺满单元格宽度，避免框架默认行为差异 */
  width: 100%;
  box-sizing: border-box;
  justify-self: stretch;
}

@media (hover: hover) {
  .menu-item:hover {
    background: var(--surface-sunken, #f7f8fa);
  }
}

.menu-item:active {
  background: var(--border);
}

/* 图标底座：统一主色浅底，取代原先每种入口一个颜色 */
.menu-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}

.menu-icon-wrap.gold {
  background: rgba(255, 215, 0, 0.16);
  color: var(--color-gold-end);
}

.menu-text {
  font-size: var(--font-sm);
  color: var(--text-primary);
  text-align: center;
  white-space: nowrap;
}

.menu-badge {
  position: absolute;
  top: 8px;
  right: 12px;
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--gradient-gold);
  color: #fff;
}

/* 移动端九宫格文案统一 12px（桌面端保持 13px） */
@media (max-width: 767px) {
  .menu-text {
    font-size: 12px;
  }
}
</style>
