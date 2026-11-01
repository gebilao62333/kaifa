<template>
  <!--
    构成弹层：钱包「收入来源构成」「支出总览」共用。
    传入 title / 合计 / 明细项（含占比），渲染方式完全一致。
  -->
  <view v-if="visible" class="breakdown-mask" @click.self="emit('close')">
    <view class="breakdown-sheet" @click.stop>
      <view class="breakdown-header">
        <text class="breakdown-title">{{ title }}</text>
        <text class="breakdown-close" role="button" @click="emit('close')">
          <AppIcon name="x" :size="20" />
        </text>
      </view>
      <view class="breakdown-total">
        <text class="label">{{ totalLabel }}</text>
        <text class="num">{{ total }}</text>
      </view>
      <view class="breakdown-list">
        <view class="breakdown-item" v-for="item in items" :key="item.name">
          <text class="item-icon" :style="{ background: item.bgColor }">
            <AppIcon :name="item.icon" :size="20" />
          </text>
          <view class="item-info">
            <text class="item-name">{{ item.name }}</text>
            <text class="item-bar"><i :style="{ width: `${item.percent}%` }"></i></text>
          </view>
          <view class="item-right">
            <text class="item-amount">{{ item.amount }}</text>
            <text class="item-percent">{{ item.percent }}%</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

defineProps({
  visible: { type: Boolean, default: false },
  title: { type: String, default: '' },
  totalLabel: { type: String, default: '' },
  total: { type: [String, Number], default: '' },
  // [{ name, icon, amount, percent, bgColor }]
  items: { type: Array, default: () => [] }
})

const emit = defineEmits(['close'])
</script>

<style scoped>
.breakdown-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-overlay, 1000);
  padding: var(--space-lg);
}

.breakdown-sheet {
  width: 100%;
  max-width: 420px;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
  max-height: 80vh;
  overflow-y: auto;
  animation: modal-pop 0.25s ease;
  -webkit-overflow-scrolling: touch;
}

@keyframes modal-pop {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.breakdown-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-md);
}

.breakdown-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.breakdown-close {
  display: flex;
  align-items: center;
  color: var(--text-muted);
  cursor: pointer;
}

.breakdown-total {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: var(--space-sm) var(--space-md);
  background: var(--bg-primary-soft);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-md);
}

.breakdown-total .label {
  font-size: var(--font-base);
  color: var(--text-secondary);
}

.breakdown-total .num {
  font-size: var(--font-2xl);
  font-weight: 700;
  color: var(--color-primary);
  font-variant-numeric: tabular-nums;
}

.breakdown-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
}

.breakdown-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.item-icon {
  color: var(--color-primary);
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary-soft);
  border-radius: var(--radius-md);
  flex: none;
}

.item-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.item-name {
  font-size: var(--font-base);
  color: var(--text-primary);
  font-weight: 500;
}

.item-bar {
  display: block;
  height: 6px;
  background: var(--surface-sunken, #f0f0f0);
  border-radius: var(--radius-pill);
  overflow: hidden;
}

.item-bar i {
  display: block;
  height: 100%;
  background: var(--gradient-primary);
  border-radius: var(--radius-pill);
}

.item-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-2xs);
  flex: none;
}

.item-amount {
  font-size: var(--font-base);
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.item-percent {
  font-size: var(--font-xs);
  color: var(--text-muted);
}
</style>
