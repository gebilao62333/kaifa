<template>
  <!--
    骨架屏：首屏/静默刷新前的占位，替代各页面「转圈 + 空白」。
    count + columns 组合出网格，height / radius 控制单块形状。
  -->
  <view class="skeleton-grid" :style="gridStyle" aria-hidden="true">
    <view
      v-for="i in count"
      :key="i"
      class="skeleton-item"
      :style="{ height: typeof height === 'number' ? `${height}px` : height, borderRadius: radius }"
    ></view>
  </view>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  count: { type: Number, default: 3 },
  columns: { type: Number, default: 3 },
  gap: { type: Number, default: 12 },
  height: { type: [Number, String], default: 120 },
  radius: { type: String, default: 'var(--radius-md)' }
})

const gridStyle = computed(() => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))`,
  gap: `${props.gap}px`
}))
</script>

<style scoped>
.skeleton-item {
  background: linear-gradient(
    100deg,
    var(--skeleton-base, #eceef2) 30%,
    var(--skeleton-shine, #f7f8fa) 50%,
    var(--skeleton-base, #eceef2) 70%
  );
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.2s linear infinite;
}

@keyframes skeleton-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-item {
    animation: none;
  }
}
</style>
