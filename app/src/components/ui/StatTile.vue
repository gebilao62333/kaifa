<template>
  <!-- 统计格：我的页「关注/粉丝/获赞/访客」等数字入口 -->
  <view class="stat-item" role="button" tabindex="0" :aria-label="label" @click="emit('click')" @keydown.enter.prevent="emit('click')">
    <text class="stat-num">{{ displayValue }}</text>
    <text class="stat-label">{{ label }}</text>
  </view>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  value: { type: [Number, String], default: 0 },
  label: { type: String, default: '' }
})

const emit = defineEmits(['click'])

const displayValue = computed(() => props.value ?? 0)
</script>

<style scoped>
.stat-item {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  padding: var(--space-xs) var(--space-2xs);
  border-radius: var(--radius-md);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

@media (hover: hover) {
  .stat-item:hover {
    background: var(--surface-sunken, #f7f8fa);
  }
}

.stat-item:active {
  background: var(--border);
}

.stat-num {
  display: block;
  font-size: var(--font-2xl);
  font-weight: 700;
  line-height: 1.2;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.stat-label {
  font-size: var(--font-xs);
  color: var(--text-muted);
}
</style>
