<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的需求">
        <template #right>
          <text class="nav-action" role="button" @click="goPublish">发布</text>
        </template>
      </NavBar>
    </template>

    <view class="tabs" role="tablist">
      <view
        v-for="tab in tabs"
        :key="tab.value"
        class="tab-item"
        :class="{ active: activeTab === tab.value }"
        @click="switchTab(tab.value)"
      >{{ tab.label }}</view>
    </view>

    <view class="demand-list">
      <view class="list-summary" v-if="list.length > 0">共 {{ totalCount }} 条需求</view>
      <StateBlock v-if="loading && list.length === 0" state="loading" loading-text="加载中…" />

      <StateBlock
        v-else-if="loadFailed && list.length === 0"
        class="load-failed"
        state="error"
        error-text="加载失败，请检查网络后重试"
        retry-text="重新加载"
        @retry="loadList(true)"
      />

      <view
        class="demand-card"
        v-for="item in filteredList"
        :key="item.demandId"
        role="button"
        @click="openDetail(item)">
        <view class="demand-header">
          <view class="game-info">
            <AppIcon name="gamepad" :size="20" class="game-icon" />
            <text class="game-name">{{ item.game || '搭子需求' }}</text>
          </view>
          <text class="status" :class="getStatusClass(item.status)">{{ statusText(item.status) }}</text>
        </view>

        <view class="demand-meta">
          <text class="demand-type">{{ item.serviceType === 'offline' ? '线下服务' : '线上服务' }}</text>
          <text class="demand-time">{{ formatTime(item.createTime) }}</text>
        </view>

        <view class="demand-main">
          <view class="demand-row"><AppIcon name="calendar" :size="13" class="row-icon" /> {{ rangeText(item) }}</view>
          <view class="demand-row"><AppIcon name="calendar" :size="13" class="row-icon" /> {{ Number(item.duration) }} 小时</view>
          <view class="demand-row demand-budget"><AppIcon name="coins" :size="13" class="row-icon" /> 预算 {{ formatAmount(item.budget) }} 金币</view>
          <view class="demand-row demand-remark" v-if="item.remark"><AppIcon name="file-text" :size="13" class="row-icon" /> {{ item.remark }}</view>
        </view>

        <view class="demand-footer" @click.stop>
          <text class="demand-no">需求号 {{ item.demandId }}</text>
          <button
            class="action-btn secondary"
            v-if="item.status === 'active'"
            @click="cancelDemand(item)">取消需求</button>
        </view>
      </view>

      <StateBlock
        v-if="!loading && !loadFailed && filteredList.length === 0"
        state="empty"
        empty-icon="pin"
        :empty-text="emptyText"
        :empty-hint="emptyHint"
        action-text="发布需求"
        fill
        @action="goPublish" />

      <LoadMoreRow
        v-if="list.length > 0"
        :state="loadingMore ? 'loading' : (hasMore ? 'more' : 'end')"
        @load-more="loadMore"
      />
    </view>

    <CenterModal
      :model-value="showDetail"
      title="需求详情"
      :teleport="false"
      overlay-class="modal-overlay"
      box-class="detail-modal"
      @update:model-value="!$event && closeDetail()"
    >
      <text class="detail-loading" v-if="detailLoading">加载中…</text>
      <template v-else-if="detail">
            <view class="detail-row">
              <text class="detail-label">需求号</text>
              <text class="detail-value">{{ detail.demandId }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">需求状态</text>
              <text class="status" :class="getStatusClass(detail.status)">{{ statusText(detail.status) }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">服务类型</text>
              <text class="detail-value">{{ detail.serviceType === 'offline' ? '线下服务' : '线上服务' }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">游戏</text>
              <text class="detail-value">{{ detail.game || '-' }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">预约日期</text>
              <text class="detail-value">{{ detail.date }}{{ detail.endDate && detail.endDate !== detail.date ? ' ~ ' + detail.endDate : '' }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">服务时段</text>
              <text class="detail-value">{{ detail.startTime }} - {{ detail.endTime }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">服务时长</text>
              <text class="detail-value">{{ Number(detail.duration) }} 小时</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">预算</text>
              <text class="detail-value detail-price">{{ formatAmount(detail.budget) }} 金币</text>
            </view>
            <view class="detail-row" v-if="detail.offlineLocation">
              <text class="detail-label">线下地点</text>
              <text class="detail-value">{{ detail.offlineLocation }}</text>
            </view>
            <view class="detail-row" v-if="detail.remark">
              <text class="detail-label">备注</text>
              <text class="detail-value">{{ detail.remark }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">发布时间</text>
              <text class="detail-value">{{ formatTime(detail.createTime) }}</text>
            </view>
      </template>

      <template #footer>
        <button class="btn-cancel" @click="closeDetail">关闭</button>
        <button
          class="btn-submit"
          v-if="detail && detail.status === 'active'"
          :disabled="cancelling"
          @click="cancelDemand(detail)">{{ cancelling ? '取消中…' : '取消需求' }}</button>
      </template>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import LoadMoreRow from '../components/ui/LoadMoreRow.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import { demandService } from '../services/demandService'
import { toast } from '../composables/useToast'

const router = useRouter()

// 与后端 services/demandService.js 对齐：xn_demand.status 为字符串
// active/matched/completed/cancelled，其中用户可取消的只有 active。
const STATUS_TEXT = { active: '进行中', matched: '已匹配', completed: '已完成', cancelled: '已取消' }
const STATUS_CLASS = { active: 'active', matched: 'matched', completed: 'completed', cancelled: 'cancelled' }

// 列表接口只按用户分页，不接收 status，因此状态 Tab 在已加载数据上过滤
const tabs = [
  { label: '全部', value: 'all' },
  { label: '进行中', value: 'active' },
  { label: '已取消', value: 'cancelled' }
]

const PAGE_SIZE = 10

const activeTab = ref('all')
const list = ref([])
const loading = ref(false)
const loadingMore = ref(false)
const loadFailed = ref(false)
const hasMore = ref(false)
const totalCount = ref(0)
const currentPage = ref(1)
const showDetail = ref(false)
const detailLoading = ref(false)
const detail = ref(null)
const cancelling = ref(false)

const filteredList = computed(() => {
  if (activeTab.value === 'all') return list.value
  return list.value.filter(item => item && item.status === activeTab.value)
})

const emptyText = computed(() => {
  if (list.value.length > 0) return '暂无该状态的需求'
  return '暂无需求'
})

const emptyHint = computed(() => {
  if (list.value.length > 0) return '切换到「全部」查看其他需求'
  return '发布需求后，可在这里查看进度并取消'
})

const statusText = (status) => STATUS_TEXT[status] || '未知状态'
const getStatusClass = (status) => STATUS_CLASS[status] || ''

const formatAmount = (val) => Number(val || 0).toFixed(2)

// 跨天单展示：开始日期 时间 - 结束日期 时间；同日单不重复显示日期
const rangeText = (demand) => {
  if (!demand) return '-'
  const endDate = demand.endDate && demand.endDate !== demand.date ? `${demand.endDate} ` : ''
  return `${demand.date} ${demand.startTime} - ${endDate}${demand.endTime}`
}

const formatTime = (timestamp) => {
  if (!timestamp) return ''
  const value = Number(timestamp)
  if (!Number.isFinite(value) || value <= 0) return ''
  // 后端 create_time 为秒级时间戳，兼容毫秒值
  const date = new Date(value < 1e12 ? value * 1000 : value)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hour}:${minute}`
}

const loadList = async (reset = false, silent = false) => {
  const targetPage = reset ? 1 : currentPage.value
  if (reset) {
    if (loading.value) return
    loading.value = true
  } else {
    if (loadingMore.value || !hasMore.value) return
    loadingMore.value = true
  }
  try {
    const res = await demandService.getDemandList(targetPage, PAGE_SIZE)
    // 请求被静默中止（跳转/超时）时 request 返回 null，不打断当前列表
    if (!res) return
    const data = res.data || res || {}
    const rows = Array.isArray(data.list) ? data.list.filter(Boolean) : []
    list.value = reset ? rows : list.value.concat(rows)

    const pagination = data.pagination || {}
    const total = Number(pagination.total)
    totalCount.value = Number.isFinite(total) ? total : list.value.length
    const totalPages = Number(pagination.totalPages)
    hasMore.value = Number.isFinite(totalPages)
      ? targetPage < totalPages
      : rows.length >= PAGE_SIZE
    currentPage.value = targetPage + 1
    loadFailed.value = false
  } catch (err) {
    // 首屏失败才展示整页重试；静默刷新失败保留旧列表，不打断用户
    if (reset && !silent && list.value.length === 0) loadFailed.value = true
    if (!silent) toast.error(err && err.message ? err.message : '加载需求失败')
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

const loadMore = () => {
  loadList()
}

const switchTab = (value) => {
  if (activeTab.value === value) return
  activeTab.value = value
  // 当前 Tab 没有数据但后端还有更多页时，直接补拉一页，避免出现「假空态」
  if (filteredList.value.length === 0 && hasMore.value) loadMore()
}

const openDetail = async (item) => {
  if (!item || !item.demandId) return
  detail.value = item
  showDetail.value = true
  detailLoading.value = true
  try {
    const res = await demandService.getDemandDetail(item.demandId)
    if (res && res.data) detail.value = res.data
  } catch (err) {
    toast.error(err && err.message ? err.message : '加载需求详情失败')
    closeDetail()
  } finally {
    detailLoading.value = false
  }
}

const closeDetail = () => {
  showDetail.value = false
  detail.value = null
}

// 与 MyReserve 一致：优先 uni.showModal，非 uni 环境回退浏览器 confirm
const confirmAction = (message) => new Promise((resolve) => {
  if (typeof uni !== 'undefined' && uni.showModal) {
    uni.showModal({
      title: '提示',
      content: message,
      success: (res) => resolve(!!res.confirm),
      fail: () => resolve(false)
    })
    return
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    resolve(window.confirm(message))
    return
  }
  resolve(false)
})

const cancelDemand = async (item) => {
  if (!item || !item.demandId || cancelling.value) return
  if (!(await confirmAction('确定取消该需求吗？'))) return
  cancelling.value = true
  try {
    await demandService.cancelDemand(item.demandId)
    toast.success('需求已取消')
    closeDetail()
    await loadList(true, true)
  } catch (err) {
    toast.error(err && err.message ? err.message : '取消失败，请稍后重试')
  } finally {
    cancelling.value = false
  }
}

const goBack = () => router.back()
const goPublish = () => router.push('/publish-demand')

onMounted(() => {
  loadList(true)
})

// 从发布页返回时静默刷新，首屏不重复请求
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  loadList(true, true)
})
</script>

<style scoped>
/* 我的需求页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

.nav-action {
  flex: none;
  font-size: var(--font-sm);
  font-weight: 600;
  color: var(--color-primary);
  cursor: pointer;
  /* 导航右侧纯文字按钮只有 26×17，扩大命中区到约 38×33，负外边距保持视觉位置不变 */
  padding: 8px 6px;
  margin: -8px -6px;
}

/* 三个状态 Tab 横排等分，选中态用主色胶囊 */
.tabs {
  background: var(--card-bg, #fff);
  display: flex;
  gap: var(--space-xs);
  padding: 8px;
  border: var(--card-border, 1px solid var(--border));
  border-radius: var(--radius-md);
  margin: 8px;
  overflow-x: auto;
  -ms-overflow-style: none;
  scrollbar-width: none;
  /* 横滑时右侧渐隐提示，避免窄屏最后一枚胶囊看起来被硬裁切 */
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
}

.tabs::-webkit-scrollbar {
  display: none;
}

.tab-item {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  /* 等分胶囊 Tab：宽度由 flex 撑满，只缩高度、内边距与字号到 80% */
  min-height: calc(44px * var(--ui-scale));
  padding: 0 calc(var(--space-sm) * var(--ui-scale));
  border-radius: var(--radius-pill);
  font-size: calc(var(--font-sm) * var(--ui-scale));
  line-height: 1;
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
  cursor: pointer;
  white-space: nowrap;
  touch-action: manipulation;
  transition: background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.tab-item:active {
  transform: scale(0.97);
}

.tab-item.active {
  background: var(--gradient-primary);
  color: white;
}

.demand-list {
  padding: 4px 12px 16px;
}

.list-summary {
  padding: 8px 0;
  font-size: 12px;
  color: var(--text-muted);
}

.demand-card {
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  padding: 8px;
  border: 1px solid var(--border);
  margin: var(--space-sm) 0 0;
  cursor: pointer;
}

@media (hover: hover) {
  .demand-card:hover {
    border-color: var(--border-strong);
  }
}

.demand-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.game-info {
  display: flex;
  align-items: center;
  gap: 8px;
}

.game-icon {
  display: inline-flex;
}

.game-name {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
}

.status {
  font-size: 13px;
  padding: 4px 12px;
  border-radius: 4px;
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.status.active {
  background: rgba(76, 217, 100, 0.1);
  color: #4cd964;
}

.status.matched {
  background: rgba(0, 122, 255, 0.1);
  color: #007aff;
}

.status.completed {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.status.cancelled {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.demand-meta {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--divider);
}

.demand-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  color: var(--text-secondary, #555555);
}

.row-icon {
  vertical-align: -2px;
  margin-right: 2px;
}

.demand-budget {
  color: #ff9500;
  font-weight: 600;
}

.demand-remark {
  color: var(--text-muted);
  word-break: break-all;
}

.demand-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--divider);
}

.demand-no {
  font-size: 12px;
  color: var(--text-muted);
}

.action-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  padding: 6px 16px;
  border: none;
  border-radius: 18px;
  font-size: 13px;
  cursor: pointer;
}

.action-btn.secondary {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}

/* 弹层容器/标题/滚动区由 CenterModal 提供（overlay-class/box-class 保留旧类名） */
.detail-loading {
  display: block;
  text-align: center;
  padding: var(--space-lg) 0;
  color: var(--text-muted);
  font-size: var(--font-sm);
}

.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-xs) 0;
  border-bottom: 1px solid var(--divider);
}

.detail-row:last-child {
  border-bottom: none;
}

.detail-label {
  flex: none;
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.detail-value {
  font-size: var(--font-sm);
  color: var(--text-primary);
  text-align: right;
  word-break: break-all;
}

.detail-price {
  color: var(--color-price);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.btn-cancel,
.btn-submit {
  flex: 1;
  height: 44px;
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--font-base);
  font-weight: 600;
  cursor: pointer;
}

.btn-cancel {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}

.btn-submit {
  background: var(--gradient-danger);
  color: #fff;
}

.btn-submit[disabled] {
  opacity: 0.6;
  cursor: not-allowed;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .section-tabs {
    margin: var(--space-sm) 0 0;
  }

  .demand-list {
    padding: var(--space-xs) 0 var(--space-md);
  }
}
</style>
