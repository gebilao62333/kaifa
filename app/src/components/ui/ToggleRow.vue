<template>
  <!--
    开关行：设置类页面通用（隐身访问 / 优先匹配 / 隐私设置等）。
    开关态由 v-model 驱动，禁用时不触发变更。
  -->
  <view class="toggle-row" :class="{ disabled }" :role="disabled ? undefined : 'button'" @click="onToggle">
    <view class="toggle-row-main">
      <text class="toggle-row-name">{{ name }}</text>
      <text v-if="desc" class="toggle-row-desc">{{ desc }}</text>
    </view>
    <view
      class="switch"
      :class="{ active: modelValue }"
      role="switch"
      :aria-checked="modelValue ? 'true' : 'false'"
      :aria-disabled="disabled ? 'true' : 'false'"
    ></view>
  </view>
</template>

<script setup>
const props = defineProps({
  name: { type: String, default: '' },
  desc: { type: String, default: '' },
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue'])

const onToggle = () => {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<style scoped>
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  padding: var(--space-sm) 0;
  transition: opacity var(--duration-base) var(--ease-standard);
}

/* 与 ListRow 一致：分隔线按 DOM 位置判断，组内最后一行不留线 */
.toggle-row:not(:last-child) {
  border-bottom: 1px solid var(--divider);
}

.toggle-row.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.toggle-row-main {
  flex: 1;
  min-width: 0;
}

.toggle-row-name {
  display: block;
  font-size: var(--font-base);
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 2px;
}

.toggle-row-desc {
  display: block;
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.switch {
  width: 48px;
  height: 28px;
  flex: none;
  border-radius: var(--radius-pill);
  background: var(--border-strong);
  position: relative;
  cursor: pointer;
  transition: background var(--duration-base) var(--ease-standard);
}

.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--surface, #fff);
  transition: transform var(--duration-base) var(--ease-standard);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.switch.active {
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.switch.active::after {
  transform: translateX(20px);
}
</style>
