<template>
  <!--
    流水/记录行：左侧图标底座 + 中间三行信息 + 右侧插槽（金额、状态、按钮）。
    收入/支出/提现/订单等明细页共用，页面只负责数据映射。
  -->
  <view class="record-card">
    <view class="record-icon-wrap" :style="iconWrapStyle">
      <SafeImage v-if="image" :src="image" :fallback="title || '记录'" class="record-image" mode="aspectFill" />
      <AppIcon v-else :name="icon" :size="22" class="record-icon" />
    </view>
    <view class="record-info">
      <text class="record-title">{{ title }}</text>
      <text v-if="desc" class="record-desc">{{ desc }}</text>
      <text class="record-time">{{ time }}</text>
    </view>
    <slot />
  </view>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'

const props = defineProps({
  icon: { type: String, default: 'banknote' },
  // 有图时优先用图（礼物封面/用户头像），无图才用图标
  image: { type: String, default: '' },
  // 业务侧自定义渐变底色（渠道/类型色），缺省走主色渐变
  iconBg: { type: String, default: '' },
  title: { type: String, default: '' },
  desc: { type: String, default: '' },
  time: { type: String, default: '' }
})

const iconWrapStyle = computed(() => ({
  background: props.iconBg || 'var(--gradient-primary)'
}))
</script>

<style scoped>
.record-card {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  padding: var(--space-md);
  border: var(--card-border, 1px solid var(--border));
  transition: border-color var(--duration-base) var(--ease-standard);
}

@media (hover: hover) {
  .record-card:hover {
    border-color: var(--border-strong);
  }
}

.record-icon-wrap {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
}

.record-icon {
  color: #fff;
}

.record-image {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.record-info {
  flex: 1;
  min-width: 0;
}

.record-title {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  display: block;
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-desc {
  font-size: var(--font-xs);
  color: var(--text-muted);
  display: block;
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-time {
  font-size: var(--font-xs);
  color: var(--text-hint);
}
</style>
