<template>
  <view v-if="notices.length" class="notice-section">
    <view class="notice-bar" @click="openDetail">
      <AppIcon class="notice-bar-icon" :name="iconOf(notices[0])" :size="16" />
      <text class="notice-bar-title">{{ notices[0].title }}</text>
      <text v-if="unread > 0" class="notice-bar-badge">{{ unread > 99 ? '99+' : unread }}</text>
      <text class="notice-bar-arrow">›</text>
    </view>

    <view v-if="showDetail" class="notice-overlay" @click.self="showDetail = false">
      <view class="notice-modal">
        <view class="notice-modal-head">
          <text class="notice-modal-title">平台公告</text>
          <button class="notice-modal-close" @click="showDetail = false">×</button>
        </view>
        <view class="notice-modal-body">
          <view v-for="item in notices" :key="item.id" class="notice-item">
            <view class="notice-item-head">
              <AppIcon class="notice-item-icon" :name="iconOf(item)" :size="15" />
              <text class="notice-item-title">{{ item.title }}</text>
              <text v-if="item.pinned" class="notice-item-pin">置顶</text>
            </view>
            <view class="notice-item-time">{{ formatTime(item.createTime) }}</view>
            <view class="notice-item-content">{{ item.content }}</view>
          </view>
          <view v-if="!notices.length" class="notice-empty">暂无公告</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import noticeService from '../services/noticeService'
import AppIcon from '@/components/AppIcon.vue'

const notices = ref([])
const unread = ref(0)
const showDetail = ref(false)
let unsubscribe = null

const TYPE_ICONS = {
  notice: 'megaphone',
  activity: 'party',
  system: 'bell'
}

const iconOf = (item) => TYPE_ICONS[(item && item.type) || 'notice'] || 'megaphone'

const pad = (n) => String(n).padStart(2, '0')

const formatTime = (timestamp) => {
  const seconds = Number(timestamp) || 0
  if (!seconds) return ''
  const date = new Date(seconds * 1000)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

const openDetail = () => {
  showDetail.value = true
  noticeService.markAllRead()
}

onMounted(() => {
  unsubscribe = noticeService.onChange((snap) => {
    notices.value = snap.list
    unread.value = snap.unread
  })
  noticeService.load()
})

onUnmounted(() => {
  if (unsubscribe) unsubscribe()
})
</script>

<style scoped>
.notice-section {
  margin: 0;
}

.notice-bar {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-sm);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  border: 1px solid rgba(250, 140, 22, 0.22);
  cursor: pointer;
  transition: opacity var(--duration-fast) var(--ease-standard);
}

.notice-bar:active {
  opacity: 0.7;
}

.notice-bar-icon {
  display: flex;
  align-items: center;
  color: var(--color-warning);
  flex: none;
}

.notice-bar-title {
  flex: 1;
  min-width: 0;
  font-size: var(--font-sm);
  color: #8a5a00;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 深色模式：暖色浅底在深背景上会糊成一片，改为低透明度警示底色 + 亮字 */
html.dark .notice-bar {
  background: rgba(250, 140, 22, 0.14);
  border-color: rgba(250, 140, 22, 0.3);
}

html.dark .notice-bar-title {
  color: #ffc069;
}

.notice-bar-badge {
  flex: none;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: #ff4d4f;
  color: #fff;
  font-size: 12px;
  line-height: 16px;
  text-align: center;
}

.notice-bar-arrow {
  flex: none;
  color: var(--color-warning);
  font-size: var(--font-lg);
}

.notice-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-overlay, 1000);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}

.notice-modal {
  width: 100%;
  max-width: var(--layout-max-width-pc, 650px);
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  overflow: hidden;
}

.notice-modal-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-sm) var(--space-md);
  border-bottom: 1px solid var(--divider);
}

.notice-modal-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.notice-modal-close {
  border: none;
  background: none;
  font-size: 22px;
  line-height: 1;
  color: var(--text-muted);
  cursor: pointer;
}

.notice-modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 4px 16px 20px;
}

.notice-item {
  padding: var(--space-sm) 0;
  border-bottom: 1px solid var(--divider);
}

.notice-item:last-child {
  border-bottom: none;
}

.notice-item-head {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
}

.notice-item-icon {
  display: flex;
  align-items: center;
  color: var(--color-warning);
}

.notice-item-title {
  flex: 1;
  min-width: 0;
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
}

.notice-item-pin {
  flex: none;
  padding: 0 var(--space-2xs);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: var(--font-xs);
  line-height: 16px;
}

.notice-item-time {
  margin-top: var(--space-2xs);
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.notice-item-content {
  margin-top: var(--space-xs);
  font-size: var(--font-sm);
  line-height: 1.6;
  color: var(--text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
}

.notice-empty {
  padding: 32px 0;
  text-align: center;
  font-size: 13px;
  color: var(--text-muted);
}
</style>
