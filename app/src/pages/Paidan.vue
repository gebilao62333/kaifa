<template>
  <PageLayout
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
  >
    <template #nav>
      <NavBar title="派单大厅" />
    </template>

    <view class="pull-tip" v-if="pullTipVisible">
      {{ pullTipText }}
    </view>

    <view class="tabs">
      <view 
        class="tab-item" 
        :class="{ active: activeTab === 'all' }"
        @click="setTab('all')">
        全部
        <text class="tab-count">{{ orderList.filter(o => o.status === 'active').length }}</text>
      </view>
      <view 
        class="tab-item" 
        :class="{ active: activeTab === 'new' }"
        @click="setTab('new')">
        最新
      </view>
      <view 
        class="tab-item" 
        :class="{ active: activeTab === 'hot' }"
        @click="setTab('hot')">
        热门
      </view>
    </view>

    <view class="order-list">
      <view 
        class="order-card" 
        v-for="(item, idx) in filteredOrders" 
        :key="idx"
        @click="goOrderDetail(item)">
        <view class="order-header">
          <view class="user-info" @click.stop="goUserProfile(item)">
            <SafeImage mode="aspectFill" class="user-avatar" :src="item.avatar" :fallback="item.nickname || '用户'" lazy />
            <view class="info">
              <view class="nickname-row">
                <text class="nickname">{{ item.nickname }}</text>
              </view>
              <text class="time">{{ formatTime(item.createTime) }}</text>
            </view>
          </view>
          <text class="status" :class="item.status">{{ getStatusText(item.status) }}</text>
        </view>

        <view class="order-content">
          <h3 class="order-title">{{ item.title }}</h3>
          <view class="order-desc">{{ item.desc }}</view>
        </view>

        <view class="order-tags">
          <text class="tag" v-for="(tag, tIdx) in item.tags" :key="tIdx">{{ tag }}</text>
        </view>

        <view class="order-footer">
          <view class="price">{{ item.price }} 金币/{{ item.unit }}</view>
          <view class="stats">
            <text><AppIcon name="coins" :size="13" style="vertical-align:-2px" /> 共 {{ item.totalPrice }} 金币</text>
          </view>
          <button class="apply-btn" v-if="item.status === 'active'" :disabled="grabbing" @click.stop="applyOrder(item)">立即接单</button>
        </view>
      </view>

      <StateBlock v-if="loading" state="loading" loading-text="加载中…" />
      <StateBlock
        v-else-if="filteredOrders.length === 0"
        state="empty"
        empty-icon="clipboard"
        empty-text="暂无订单"
        empty-hint="下拉刷新试试"
        fill
      />
      <view class="no-more" v-else-if="!hasMore && orderList.length">
        <text>没有更多了</text>
      </view>
    </view>

    <CenterModal
      :model-value="showOrderDetail"
      title="订单详情"
      :teleport="false"
      overlay-class="order-detail-modal"
      box-class="modal-content"
      placement="bottom"
      @update:model-value="!$event && closeOrderDetail()"
    >
        <view class="modal-body" v-if="currentOrder">
          <view class="detail-user">
            <SafeImage mode="aspectFill" class="detail-avatar" :src="currentOrder.avatar" :fallback="currentOrder.nickname || '用户'" />
            <view class="detail-user-info">
              <view class="detail-nickname">{{ currentOrder.nickname }}</view>
            </view>
          </view>
          <view class="detail-status" :class="currentOrder.status">
            {{ getStatusText(currentOrder.status) }}
          </view>
          <view class="detail-section">
            <view class="detail-label">需求标题</view>
            <view class="detail-value">{{ currentOrder.title }}</view>
          </view>
          <view class="detail-section">
            <view class="detail-label">需求描述</view>
            <view class="detail-value">{{ currentOrder.desc }}</view>
          </view>
          <view class="detail-section">
            <view class="detail-label">服务标签</view>
            <view class="detail-tags">
              <text class="tag" v-for="(tag, idx) in currentOrder.tags" :key="idx">{{ tag }}</text>
            </view>
          </view>
          <view class="detail-row">
            <view class="detail-section">
              <view class="detail-label">单价</view>
              <view class="detail-value price">{{ currentOrder.price }} 金币/{{ currentOrder.unit }}</view>
            </view>
            <view class="detail-section">
              <view class="detail-label">合计</view>
              <view class="detail-value">{{ currentOrder.totalPrice }} 金币</view>
            </view>
          </view>
          <view class="detail-section">
            <view class="detail-label">发布时间</view>
            <view class="detail-value">{{ formatTime(currentOrder.createTime) }}</view>
          </view>
          <view class="detail-actions" v-if="currentOrder.status === 'active'">
            <button class="action-btn primary" :disabled="grabbing" @click="applyOrder(currentOrder)">{{ grabbing ? '抢单中…' : '立即接单' }}</button>
          </view>
        </view>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue'
import { onPageScroll, onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { toast } from '../composables/useToast'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import gamesService from '../services/gamesService'
import { DEFAULT_AVATAR } from '../common/constants'
import { isApp } from '../common/platform'
import { formatTimeAgo } from '../common/time'

const router = useRouter()

const activeTab = ref('all')
const loading = ref(false)
const hasMore = ref(true)
const showOrderDetail = ref(false)
const currentOrder = ref(null)
const grabbing = ref(false)
const pullTipVisible = ref(false)
const pullTipText = ref('下拉刷新')

let touchStartY = 0
let scrollStartY = 0
// App 端没有 window.scrollY：onPageScroll 持续记录页面滚动位置，供下拉刷新判定使用
const pageScrollTop = ref(0)
const getScrollTop = () => {
  if (isApp) return pageScrollTop.value
  return typeof window !== 'undefined' ? (window.scrollY || 0) : 0
}

const orderList = ref([])

const filteredOrders = computed(() => {
  const activeOrders = orderList.value.filter(o => o.status === 'active')
  if (activeTab.value === 'new') {
    return [...activeOrders].sort((a, b) => b.createTime - a.createTime)
  } else if (activeTab.value === 'hot') {
    return [...activeOrders].sort((a, b) => b.totalPrice - a.totalPrice)
  }
  return activeOrders
})

const setTab = (tab) => {
  activeTab.value = tab
}

const onTouchStart = (e) => {
  touchStartY = e.touches[0].clientY
  scrollStartY = getScrollTop()
}

const onTouchMove = (e) => {
  const currentY = e.touches[0].clientY
  const diff = touchStartY - currentY
  if (diff > 50 && getScrollTop() === 0) {
    pullTipVisible.value = true
    pullTipText.value = '释放刷新…'
  }
}

const onTouchEnd = (e) => {
  const currentY = e.changedTouches[0].clientY
  const diff = touchStartY - currentY
  if (diff > 50 && getScrollTop() === 0) {
    pullTipText.value = '刷新中…'
    setTimeout(() => {
      loadOrders()
      pullTipVisible.value = false
    }, 500)
  } else {
    pullTipVisible.value = false
  }
}

const formatTime = (timestamp) => formatTimeAgo(timestamp, { fallback: 'cn' })

const getStatusText = (status) => {
  const statusMap = {
    active: '待接单',
    closed: '已结束',
    finished: '已完成'
  }
  return statusMap[status] || status
}

const mapPoolItem = (o) => ({
  id: o.orderId,
  orderNo: o.orderNo,
  userId: o.userId,
  avatar: o.avatar || DEFAULT_AVATAR,
  nickname: o.nickName || '玩家',
  gameId: o.gameId,
  title: o.gameName ? `${o.gameName} 搭子悬赏` : '搭子悬赏',
  desc: o.remark || `悬赏 ${o.num} 单，合计 ${o.totalPrice} 金币`,
  tags: [o.gameName].filter(Boolean),
  price: o.price,
  unit: '单',
  num: o.num,
  totalPrice: o.totalPrice,
  status: 'active',
  createTime: (o.createTime || 0) * 1000
})

const loadOrders = async (silent = false) => {
  // silent=true：onShow 静默刷新，不闪 loading、失败不弹 toast
  if (!silent) loading.value = true
  try {
    const res = await gamesService.getPool({ page: 1, pageSize: 50 })
    orderList.value = (res.data?.list || []).map(mapPoolItem)
  } catch (err) {
    if (!silent) toast.error(err.message || '加载派单列表失败')
  } finally {
    if (!silent) loading.value = false
    hasMore.value = false
  }
}

const goOrderDetail = (item) => {
  if (import.meta.env.DEV) console.log('订单详情:', item.id)
  currentOrder.value = item
  showOrderDetail.value = true
}

const closeOrderDetail = () => {
  showOrderDetail.value = false
  currentOrder.value = null
}

const goUserProfile = (item) => {
  if (import.meta.env.DEV) console.log('查看用户资料:', item.nickname)
  router.push({ name: 'UserProfile', params: { id: item.userId } })
}

const applyOrder = async (item) => {
  if (grabbing.value) return
  grabbing.value = true
  try {
    await gamesService.grabOrder(item.id)
    item.status = 'closed'
    closeOrderDetail()
    toast.success('抢单成功，可在「我的订单」查看')
  } catch (err) {
    toast.error(err.message || '抢单失败')
  } finally {
    grabbing.value = false
  }
}

onMounted(() => {
  loadOrders()
})

onPageScroll(({ scrollTop }) => {
  pageScrollTop.value = scrollTop || 0
})

// 首次 onShow 跳过（onMounted 已首载）；从详情/抢单返回时静默刷新列表
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  loadOrders(true)
})
</script>

<style scoped>
/* 导航结构由 NavBar 提供，本页无需额外导航样式 */

.tabs {
  background: var(--surface, #fff);
  display: flex;
  justify-content: space-around;
  padding: 16px 0;
}

.tab-item {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  min-height: 44px;
  padding: 0 24px;
  border-radius: 22px;
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  touch-action: manipulation;
}

.tab-item.active {
  background: var(--gradient-primary);
  color: white;
}

.tab-count {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  padding: 2px 6px;
  border-radius: 8px;
  font-size: 12px;
}

.tab-item.active .tab-count {
  background: rgba(255, 255, 255, 0.3);
  color: #fff;
}

.pull-tip {
  text-align: center;
  padding: 10px;
  color: var(--color-primary);
  font-size: 14px;
  background: var(--bg-primary-soft, #f0f0ff);
}

.order-list {
  padding: var(--page-gutter);
}

.order-card {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin: 12px 0 0;
  cursor: pointer;
}

.order-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 16px;
}

.user-info {
  display: flex;
  gap: 12px;
}

.user-avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: cover;
}

.info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nickname-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.nickname {
  font-size: var(--font-base);
  font-weight: 500;
  color: var(--text-primary);
}


.time {
  font-size: 12px;
  color: var(--text-muted);
}

.status {
  font-size: 12px;
  padding: 4px 12px;
  border-radius: 4px;
}

.status.active {
  background: rgba(76, 217, 100, 0.1);
  color: #4cd964;
}

.status.closed,
.status.finished {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.order-content {
  margin-bottom: 12px;
}

.order-title {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
  margin: 0 0 8px 0;
}

.order-desc {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0;
}

.order-tags {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.order-tags .tag {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 4px;
}

.order-footer {
  display: flex;
  align-items: center;
  padding-top: 16px;
  border-top: 1px solid var(--divider);
}

.price {
  font-size: 18px;
  font-weight: bold;
  color: var(--color-price);
}

.stats {
  flex: 1;
  font-size: 13px;
  color: var(--text-muted);
  margin-left: 16px;
}

.apply-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  background: var(--gradient-primary);
  color: white;
  border: none;
  padding: 10px 24px;
  border-radius: 20px;
  font-size: 14px;
  font-weight: bold;
  cursor: pointer;
}

.loading-more,
.no-more {
  text-align: center;
  padding: 20px;
  color: var(--text-muted);
  font-size: 13px;
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
}

.empty-icon {
  margin-bottom: 16px;
}

.empty-text {
  font-size: 16px;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.empty-hint {
  font-size: 13px;
  color: var(--text-muted);
}

/* 弹层容器/标题/滚动区由 CenterModal 提供（placement="bottom" 保留底部抽屉形态） */
.modal-body {
  display: flex;
  flex-direction: column;
}

.detail-user {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.detail-avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: cover;
}

.detail-user-info {
  flex: 1;
}

.detail-nickname {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}


.detail-status {
  display: inline-block;
  padding: 4px 12px;
  border-radius: 12px;
  font-size: 12px;
  margin-bottom: 16px;
}

.detail-status.active {
  background: var(--color-success-soft, #e6f7e6);
  color: var(--color-online);
}

.detail-status.closed {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.detail-status.finished {
  background: var(--color-warning-soft, #fff7e6);
  color: #fa8c16;
}

.detail-section {
  margin-bottom: 16px;
}

.detail-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.detail-value {
  font-size: 14px;
  color: var(--text-primary);
}

.detail-value.price {
  color: var(--color-price);
  font-size: 18px;
  font-weight: 600;
}

.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.detail-row {
  display: flex;
  gap: 20px;
}

.detail-row .detail-section {
  flex: 1;
}

.detail-actions {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--divider);
}

.action-btn {
  width: 100%;
  padding: 12px;
  border-radius: 8px;
  font-size: 16px;
  border: none;
  cursor: pointer;
}

.action-btn.primary {
  background: var(--gradient-primary);
  color: #fff;
}

/* H5 下 <button> 编译成 uni-button，原生 :disabled 不匹配，需同时用 [disabled="true"]。
   抢单请求进行中灰化按钮，避免看起来还能点、连点触发重复请求 */
.apply-btn:disabled,
.apply-btn[disabled="true"],
.action-btn.primary:disabled,
.action-btn.primary[disabled="true"] {
  background: var(--surface-sunken, #e0e0e0);
  background-image: none;
  color: var(--text-muted);
  opacity: 1;
  box-shadow: none;
  cursor: not-allowed;
}

/* 移动端分段 Tab 统一 13px */
@media (max-width: 767px) {
  .tab-item {
    font-size: var(--font-sm);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .order-list {
    padding: 16px 0;
  }

  .order-detail-modal {
    justify-content: center;
  }

  .modal-content {
    max-width: 650px;
    margin: 0 auto;
    border-radius: 16px;
  }
}
/* #endif */

/* #ifdef H5 */
@media (min-width: 1024px) {
}
/* #endif */
</style>
