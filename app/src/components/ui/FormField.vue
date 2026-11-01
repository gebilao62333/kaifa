<template>
  <!--
    表单字段：标签 + 控件插槽 + 可选提示/错误文案。
    全站表单此前都是 .form-group > .form-label + input 三行重复结构。
  -->
  <view class="form-group">
    <text class="form-label">{{ label }}</text>
    <slot />
    <text v-if="hint" class="form-hint">{{ hint }}</text>
    <text v-else-if="error" class="form-error">{{ error }}</text>
  </view>
</template>

<script setup>
defineProps({
  label: { type: String, default: '' },
  hint: { type: String, default: '' },
  error: { type: String, default: '' }
})
</script>

<style scoped>
.form-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  margin-bottom: var(--space-md);
}

.form-group:last-child {
  margin-bottom: 0;
}

.form-label {
  font-size: var(--font-sm);
  font-weight: 500;
  color: var(--text-secondary);
}

.form-hint {
  font-size: var(--font-xs);
  color: var(--text-hint);
  line-height: 1.5;
}

.form-error {
  font-size: var(--font-xs);
  color: var(--color-danger);
  line-height: 1.5;
}
</style>
