<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的举报" />
    </template>

    <view class="content">
      <ChipTabs :items="statusTabs" :model-value="status" @change="changeStatus" />

      <StateBlock v-if="loading && list.length === 0" state="loading" loading-text="加载举报记录…" />

      <template v-else>
        <view v-if="list.length > 0" class="report-list">
          <view
            v-for="item in list"
            :key="item.reportId"
            class="report-card"
            role="button"
            @click="openDetail(item.reportId)"
          >
            <view class="card-top">
              <text class="target-type">{{ targetTypeText(item.targetType) }}</text>
              <text class="status-tag" :class="`status-${item.status}`">{{ statusText(item.status) }}</text>
            </view>
            <view class="card-reason">{{ item.reason }}</view>
            <view class="card-meta">
              <text class="meta-user">被举报人：{{ item.targetUserName || '—' }}</text>
              <text class="meta-time">{{ formatTime(item.createTime) }}</text>
            </view>
            <view class="card-result" v-if="item.handleResult">处理结果：{{ item.handleResult }}</view>
          </view>

          <LoadMoreRow :state="loadState" @load-more="loadList(true)" />
        </view>

        <StateBlock v-else state="empty" empty-icon="alert" empty-text="暂无举报记录" fill />
      </template>
    </view>

    <CenterModal
      :model-value="detailVisible"
      title="举报详情"
      :teleport="false"
      overlay-class="detail-mask"
      box-class="detail-modal"
      max-width="420px"
      @update:model-value="detailVisible = $event"
    >
        <view class="detail-body" v-if="detail">
          <view class="detail-row">
            <text class="detail-label">举报类型</text>
            <text class="detail-value">{{ targetTypeText(detail.targetType) }}</text>
          </view>
          <view class="detail-row">
            <text class="detail-label">举报原因</text>
            <text class="detail-value">{{ detail.reason }}</text>
          </view>
          <view class="detail-row">
            <text class="detail-label">被举报人</text>
            <text class="detail-value">{{ detail.targetUser?.nickname || '—' }}</text>
          </view>
          <view class="detail-row">
            <text class="detail-label">处理状态</text>
            <text class="detail-value">{{ statusText(detail.status) }}</text>
          </view>
          <view class="detail-row" v-if="detail.handleResult">
            <text class="detail-label">处理结果</text>
            <text class="detail-value">{{ detail.handleResult }}</text>
          </view>
          <view class="detail-row">
            <text class="detail-label">提交时间</text>
            <text class="detail-value">{{ formatTime(detail.createTime) }}</text>
          </view>
          <view class="detail-images" v-if="detail.images && detail.images.length">
            <SafeImage
              mode="aspectFill"
              v-for="(img, index) in detail.images"
              :key="index"
              class="detail-image"
              :src="img"
              fallback="证据"
              lazy
            />
          </view>
        </view>
        <view class="detail-body" v-else>
          <text class="detail-loading">加载中…</text>
        </view>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import ChipTabs from '../components/ui/ChipTabs.vue'
import LoadMoreRow from '../components/ui/LoadMoreRow.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '../components/SafeImage.vue'
import reportService from '../services/reportService'
import { toast } from '../composables/useToast'

const PAGE_SIZE = 20

const statusTabs = [
  { value: '', label: '全部' },
  { value: 0, label: '待处理' },
  { value: 2, label: '已处理' }
]

const status = ref('')
const list = ref([])
const page = ref(1)
const total = ref(0)
const loading = ref(false)
// 静默刷新单独占位，既避免与「加载更多」争用 loading 展示，也保持并发锁
const refreshing = ref(false)
const detailVisible = ref(false)
const detail = ref(null)

const hasMore = ref(false)

const loadState = computed(() => {
  if (loading.value || refreshing.value) return 'loading'
  return hasMore.value ? 'more' : 'done'
})

const targetTypeText = (type) => ({ 1: '用户', 2: '动态', 3: '评论', 4: '聊天消息' }[type] || '其他')
const statusText = (s) => ({ 0: '待处理', 2: '已处理' }[s] || '处理中')

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadList = async (append = false, silent = false) => {
  if (loading.value || refreshing.value) return
  if (silent) refreshing.value = true
  else loading.value = true
  try {
    const params = { page: page.value, pageSize: PAGE_SIZE }
    if (status.value !== '') params.status = status.value
    const res = await reportService.getReportList(params)
    const data = res.data || {}
    const rows = data.list || []
    list.value = append ? list.value.concat(rows) : rows
    total.value = data.total || 0
    hasMore.value = list.value.length < total.value
    if (rows.length) page.value += 1
  } catch (err) {
    if (!silent) toast.error(err.message || '加载举报记录失败')
  } finally {
    if (silent) refreshing.value = false
    else loading.value = false
  }
}

const changeStatus = (value) => {
  status.value = value ?? ''
  page.value = 1
  list.value = []
  loadList()
}

const openDetail = async (reportId) => {
  detail.value = null
  detailVisible.value = true
  try {
    const res = await reportService.getReportDetail(reportId)
    detail.value = res.data || res
  } catch (err) {
    toast.error(err.message || '加载举报详情失败')
    detailVisible.value = false
  }
}

// 返回本页时从第一页静默刷新，不闪 loading、不重复首载
const refreshOnShow = () => {
  page.value = 1
  loadList(false, true)
}

onMounted(() => {
  loadList()
})
// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})
</script>

<style scoped>
/* 我的举报页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--page-gutter) 0;
}

.report-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.report-card {
  height: 86px;
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  padding: var(--space-md) 8px;
  border: 1px solid var(--border);
  cursor: pointer;
}

@media (hover: hover) {
  .report-card:hover {
    border-color: var(--border-strong);
  }
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  margin-bottom: var(--space-xs);
}

.target-type {
  flex: none;
  font-size: var(--font-xs);
  color: #fff;
  background: var(--color-primary);
  border-radius: var(--radius-sm);
  padding: 2px var(--space-xs);
}

.status-tag {
  flex: none;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-sm);
}

.status-0 {
  color: var(--color-warning);
  background: var(--color-warning-soft);
}

.status-2 {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.card-reason {
  font-size: var(--font-base);
  color: var(--text-primary);
  line-height: 1.5;
  margin-bottom: var(--space-xs);
  word-break: break-all;
}

.card-meta {
  display: flex;
  justify-content: space-between;
  gap: var(--space-xs);
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.meta-user {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-result {
  margin-top: var(--space-xs);
  font-size: var(--font-xs);
  color: var(--color-success);
  background: var(--color-success-soft);
  border-radius: var(--radius-sm);
  padding: var(--space-2xs) var(--space-xs);
}

/* 弹层容器/标题/滚动区由 CenterModal 提供，这里只留详情行样式 */
.detail-body {
  display: flex;
  flex-direction: column;
}

.detail-row {
  display: flex;
  gap: var(--space-sm);
  font-size: var(--font-base);
  margin-bottom: var(--space-sm);
  line-height: 1.5;
}

.detail-label {
  width: 72px;
  flex: none;
  color: var(--text-muted);
}

.detail-value {
  flex: 1;
  min-width: 0;
  color: var(--text-primary);
  word-break: break-word;
}

.detail-images {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.detail-image {
  width: 80px;
  height: 80px;
  object-fit: cover;
  border-radius: var(--radius-sm);
}

.detail-loading {
  display: block;
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-base);
  padding: var(--space-lg) 0;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
</style>
