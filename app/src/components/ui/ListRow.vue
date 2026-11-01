<template>
  <!--
    通用列表行：图标 + 主标题（+ 副标题）+ 右侧值/插槽 + 箭头。
    设置页/关于页/客服页等「一行一个入口」的场景共用，替代各页手写的 .menu-item/.info-item。
  -->
  <view class="list-row" :class="{ clickable }" :role="clickable ? 'button' : undefined" :tabindex="clickable ? 0 : undefined" @click="onClick" @keydown.enter.prevent="onClick">
    <view v-if="icon" class="list-row-icon" :class="{ gold, danger }">
      <AppIcon :name="icon" :size="size" />
    </view>
    <view class="list-row-main">
      <text class="list-row-label">{{ label }}</text>
      <text v-if="desc" class="list-row-desc">{{ desc }}</text>
    </view>
    <slot name="value">
      <text v-if="value" class="list-row-value">{{ value }}</text>
      <text v-if="tag" class="list-row-tag">{{ tag }}</text>
    </slot>
    <AppIcon v-if="arrow" name="chevron-right" :size="18" class="list-row-arrow" />
  </view>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  label: { type: String, default: '' },
  desc: { type: String, default: '' },
  value: { type: String, default: '' },
  tag: { type: String, default: '' },
  icon: { type: String, default: '' },
  size: { type: Number, default: 20 },
  gold: { type: Boolean, default: false },
  danger: { type: Boolean, default: false },
  arrow: { type: Boolean, default: false },
  clickable: { type: Boolean, default: false }
})

const emit = defineEmits(['click'])

const onClick = () => {
  if (!props.clickable) return
  emit('click')
}
</script>

<style scoped>
.list-row {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-md);
  background: var(--surface, #fff);
  transition: background-color var(--duration-fast) var(--ease-standard);
}

/* 分隔线由行自己在 DOM 位置判断：组在任意容器里都不会多出最后一条线 */
.list-row:not(:last-child) {
  border-bottom: 1px solid var(--divider);
}

.list-row.clickable {
  cursor: pointer;
}

@media (hover: hover) {
  .list-row.clickable:hover {
    background: var(--surface-sunken, #f7f8fa);
  }
}

.list-row.clickable:active {
  background: var(--border);
}

.list-row-icon {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}

.list-row-icon.gold {
  background: rgba(255, 215, 0, 0.16);
  color: var(--color-gold-end);
}

.list-row-icon.danger {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.list-row-main {
  flex: 1;
  min-width: 0;
}

.list-row-label {
  display: block;
  font-size: var(--font-base);
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.list-row-desc {
  display: block;
  margin-top: var(--space-2xs);
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.list-row-value {
  flex: none;
  font-size: var(--font-sm);
  color: var(--text-muted);
  text-align: right;
}

.list-row-tag {
  flex: none;
  margin-left: var(--space-xs);
  font-size: var(--font-xs);
  color: var(--color-success);
  background: var(--color-success-soft);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
}

.list-row-arrow {
  flex: none;
  color: var(--text-hint);
}
</style>
