<template>
  <!-- 列表卡片：可选标题 + 行列表；行间距与分隔线由 ListRow 自行控制 -->
  <section class="list-card">
    <view v-if="title" class="list-card-head">
      <text class="list-card-title">{{ title }}</text>
      <slot name="extra" />
    </view>
    <slot />
  </section>
</template>

<script setup>
defineProps({
  title: { type: String, default: '' }
})
</script>

<style scoped>
.list-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
  overflow: hidden;
}

.list-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  border-bottom: 1px solid var(--divider);
}

.list-card-title {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
}
</style>
