<template>
  <!-- 汇总卡：金额/笔数等指标横排，项间自动插分隔线 -->
  <view class="summary-card">
    <template v-for="(item, index) in items" :key="index">
      <view v-if="index > 0" class="summary-divider"></view>
      <view class="summary-item">
        <text class="summary-label">{{ item.label }}</text>
        <text class="summary-value" :class="item.tone">{{ item.value }}</text>
      </view>
    </template>
  </view>
</template>

<script setup>
defineProps({
  // [{ label, value, tone }]；tone: income | expense | primary | ''
  items: { type: Array, default: () => [] }
})
</script>

<style scoped>
.summary-card {
  display: flex;
  align-items: center;
  background: var(--card-bg, #fff);
  padding: var(--space-lg) var(--space-md);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
}

.summary-item {
  flex: 1;
  min-width: 0;
  text-align: center;
}

.summary-divider {
  width: 1px;
  height: 40px;
  flex: none;
  background: var(--divider);
  margin: 0 var(--space-md);
}

.summary-label {
  font-size: var(--font-xs);
  color: var(--text-muted);
  display: block;
  margin-bottom: var(--space-2xs);
}

.summary-value {
  font-size: var(--font-2xl);
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-value.income {
  color: var(--color-success);
}

.summary-value.expense {
  color: var(--color-danger);
}

.summary-value.primary {
  color: var(--color-primary);
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .summary-divider {
    margin: 0 var(--space-sm);
  }
}
/* #endif */

/* 手机端 3 项及以上：横向单排每项只剩 44–60px，金额会被省略号截断。
   改为两列网格，保证「1050.00 / +161.00 金币」等数值完整展示。 */
@media (max-width: 359px) {
  /* 320 窄屏：即使只有两项，金额字号 22px 也会撑破半栏，收到 18px */
  .summary-value {
    font-size: 18px;
  }
}

@media (max-width: 767px) {
  .summary-card:has(.summary-item:nth-child(3)) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 8px;
    padding: 14px;
    align-items: stretch;
  }

  .summary-card:has(.summary-item:nth-child(3)) .summary-divider {
    display: none;
  }

  .summary-card:has(.summary-item:nth-child(3)) .summary-item {
    text-align: left;
  }
}
</style>
