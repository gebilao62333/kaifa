<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的订单" />
    </template>

    <view class="content">
    <view class="role-switch">
      <view
        class="role-item"
        :class="{ active: role === 'user' }"
        @click="switchRole('user')">
        我买到的
      </view>
      <view
        class="role-item"
        :class="{ active: role === 'companion' }"
        @click="switchRole('companion')">
        我接的单
      </view>
    </view>

    <view class="tabs">
      <view
        v-for="tab in tabs"
        :key="tab.value"
        class="tab-item"
        :class="{ active: activeTab === tab.value }"
        @click="activeTab = tab.value"
      >{{ tab.label }}</view>
    </view>

    <view class="order-list">
      <StateBlock v-if="loading && orderList.length === 0" state="loading" loading-text="加载订单…" />
      <view 
        class="order-card" 
        v-for="(item, idx) in getFilteredOrders()"
        :key="idx"
        @click="goOrderDetail(item)">
        <view class="order-header">
          <view class="game-info">
            <AppIcon name="gamepad" :size="20" class="game-icon" />
            <text class="game-name">{{ item && item.gameName }}</text>
          </view>
          <text class="status" :class="getStatusClass(item.status)">{{ getStatusText(item.status) }}</text>
        </view>

        <view class="order-meta">
          <text class="order-no">订单号：{{ formatOrderNo(item.orderNo) }}</text>
          <text class="order-time">{{ formatTime(item.createTime) }}</text>
        </view>

        <view class="order-content">
          <view class="companion-info">
            <SafeImage mode="aspectFill" class="companion-avatar" :src="item.targetAvatar" :fallback="item.targetNickName || '用户'" lazy />
            <view class="info">
              <view class="companion-name">
                {{ item.targetNickName }}
                <text class="role-tag">{{ role === 'companion' ? '下单用户' : '搭子' }}</text>
              </view>
              <view class="order-desc">下单数量：{{ item.num }} 单</view>
              <view class="order-tags">
                <text class="tag service-tag">游戏搭子</text>
              </view>
            </view>
          </view>
        </view>

        <view class="order-footer">
          <view class="price-info">
            <text class="price">{{ item.totalPrice }} 金币</text>
            <text class="duration">{{ item.num }} 单</text>
          </view>
          <view class="order-actions">
            <template v-if="role === 'user'">
              <button class="action-btn secondary" v-if="item.status === 0" disabled>等待搭子接单</button>
              <button class="action-btn secondary" v-if="item.status === 0 || item.status === 1" @click.stop="cancelOrder(item)">取消</button>
              <button class="action-btn primary" v-if="item.status === 2" @click.stop="completeOrder(item)">服务结束</button>
              <button class="action-btn primary" v-if="item.status === 0 || item.status === 1 || item.status === 2" @click.stop="contactUser(item)">联系搭子</button>
              <button class="action-btn primary" v-if="item.status === 3 && !item.rated" @click.stop="rateOrder(item)">评价</button>
              <button class="action-btn secondary" v-if="item.status === 3 && item.rated" disabled>已评价</button>
              <button class="action-btn secondary" v-if="item.status === 3" @click.stop="appealOrder(item)">申诉</button>
            </template>
            <template v-else>
              <button class="action-btn primary" v-if="item.status === 0" :disabled="busyOrderId === item.orderId" @click.stop="acceptOrder(item)">接单</button>
              <button class="action-btn secondary" v-if="item.status === 0" :disabled="busyOrderId === item.orderId" @click.stop="rejectOrder(item)">拒单</button>
              <button class="action-btn primary" v-if="item.status === 1" :disabled="busyOrderId === item.orderId" @click.stop="startService(item)">开始服务</button>
              <button class="action-btn secondary" v-if="item.status === 2" disabled>等待对方确认完成</button>
              <button class="action-btn primary" v-if="item.status === 1 || item.status === 2 || item.status === 3" @click.stop="contactUser(item)">联系用户</button>
            </template>
          </view>
        </view>
      </view>

      <StateBlock
        v-if="!loading && getFilteredOrders().length === 0"
        state="empty"
        empty-icon="clipboard"
        empty-text="暂无订单"
        :empty-hint="role === 'companion' ? '去派单大厅抢单后，订单会出现在这里' : '快去下单体验精彩服务吧'"
        :action-text="role === 'companion' ? '去派单大厅' : ''"
        @action="goPaidan"
        fill
      />
    </view>
    </view>

    <CenterModal
      :model-value="showDetailModal"
      title="订单详情"
      :teleport="false"
      overlay-class="detail-modal-overlay"
      box-class="detail-modal"
      max-width="480px"
      @update:model-value="!$event && closeDetailModal()"
    >
          <text class="detail-loading" v-if="detailLoading">加载中…</text>
          <template v-else-if="orderDetail">
            <view class="detail-row">
              <text class="detail-label">订单号</text>
              <text class="detail-value">{{ orderDetail.orderNo }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">订单状态</text>
              <text class="status" :class="getStatusClass(orderDetail.status)">{{ getStatusText(orderDetail.status) }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">游戏</text>
              <text class="detail-value">{{ orderDetail.gameName }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">单价 / 数量</text>
              <text class="detail-value">{{ orderDetail.price }} 金币 × {{ orderDetail.num }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">总价</text>
              <text class="detail-value detail-price">{{ orderDetail.totalPrice }} 金币</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">下单用户</text>
              <text class="detail-value">{{ orderDetail.user && orderDetail.user.nickname }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">搭子</text>
              <text class="detail-value">{{ orderDetail.targetUser && orderDetail.targetUser.nickname }}</text>
            </view>
            <view class="detail-row">
              <text class="detail-label">下单时间</text>
              <text class="detail-value">{{ formatTime(orderDetail.createTime) }}</text>
            </view>
            <view class="detail-row" v-if="orderDetail.addTime">
              <text class="detail-label">接单时间</text>
              <text class="detail-value">{{ formatTime(orderDetail.addTime) }}</text>
            </view>
            <view class="detail-row" v-if="orderDetail.endTime">
              <text class="detail-label">结束时间</text>
              <text class="detail-value">{{ formatTime(orderDetail.endTime) }}</text>
            </view>
            <view class="detail-row" v-if="orderDetail.star">
              <text class="detail-label">订单评价</text>
              <text class="detail-value">{{ orderDetail.star }} 星{{ orderDetail.content ? ' · ' + orderDetail.content : '' }}</text>
            </view>
          </template>

      <template #footer>
        <button class="btn-cancel" @click="closeDetailModal">关闭</button>
      </template>
    </CenterModal>

    <CenterModal
      :model-value="showRateModal"
      title="评价订单"
      :teleport="false"
      overlay-class="rate-modal-overlay"
      box-class="rate-modal"
      @update:model-value="!$event && closeRateModal()"
    >
          <view class="rating-section">
            <text class="rating-label">评分</text>
            <view class="star-rating">
              <AppIcon
                v-for="n in 5"
                :key="n"
                :name="ratingValue >= n ? 'star-filled' : 'star'"
                :size="40"
                class="star"
                :class="{ active: ratingValue >= n }"
                @click="ratingValue = n"
              />
            </view>
          </view>
          <view class="comment-section">
            <text class="comment-label">评价内容</text>
            <textarea 
              v-model="ratingComment" 
              class="comment-input" 
              placeholder="请输入评价内容（可选）"
              maxlength="200"
            ></textarea>
            <text class="char-count">{{ ratingComment.length }}/200</text>
          </view>

      <template #footer>
        <button class="btn-cancel" @click="closeRateModal">取消</button>
        <button class="btn-submit" :disabled="ratingValue === 0" @click="submitRating">提交评价</button>
      </template>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter, useRoute } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import { toast } from '../composables/useToast'
import orderService from '../services/orderService'
import { getOrderStatusText as getStatusText, getOrderStatusClass as getStatusClass } from '../utils/orderStatus'
import { isApp } from '../common/platform'

const router = useRouter()
const route = useRoute()
const activeTab = ref('all')
const loading = ref(false)
// 并发守卫：与 UI loading 解耦。silent 刷新不显示 loading，但仍需阻止并发请求
const requesting = ref(false)
const showRateModal = ref(false)
const ratingValue = ref(0)
const ratingComment = ref('')
const currentRateOrder = ref(null)
const orderList = ref([])
// 订单视角：user=我买到的（默认），companion=我接的单（搭子工作台）
const role = ref('user')
// 状态 Tab 以数据驱动：待接单只属于「我买到的」视角，其余状态两个视角都可见。
// 新增 4(已取消)/5(申诉中)，与后端 xn_game_order.status 数字状态机对齐。
const tabs = computed(() => {
  const items = [{ label: '全部', value: 'all' }]
  if (role.value === 'user') items.push({ label: '待接单', value: '0' })
  items.push(
    { label: '已接单', value: '1' },
    { label: '进行中', value: '2' },
    { label: '已完成', value: '3' },
    { label: '已取消', value: '4' },
    { label: '申诉中', value: '5' }
  )
  return items
})

// 切换视角后若当前 Tab 在新视角不可见，回到「全部」，避免停在空页
watch(role, () => {
  if (!tabs.value.some(tab => tab.value === activeTab.value)) activeTab.value = 'all'
})
const busyOrderId = ref(0)
const showDetailModal = ref(false)
const detailLoading = ref(false)
const orderDetail = ref(null)

const loadOrders = async (silent = false) => {
  if (requesting.value) return
  requesting.value = true
  if (!silent) loading.value = true
  try {
    const res = await orderService.getOrders({ role: role.value })
    // 后端返回 { list, total }，真实列表在 res.data.list
    const payload = (res.data && res.data.list) || res.list || res
    // C-4：B-15 起列表带权威评价态 pingjiaStatus/rated；刷新后「已评价」不再丢失
    orderList.value = (Array.isArray(payload) ? payload.filter(Boolean) : []).map(item => ({
      ...item,
      rated: item.rated === true || Number(item.pingjiaStatus) === 1
    }))
  } catch (err) {
    console.error('加载订单失败:', err)
    // 静默刷新（返回本页）失败时保留旧列表，也不弹 toast
    if (!silent) {
      toast.error(err && err.message ? err.message : '加载订单失败')
      orderList.value = []
    }
  } finally {
    requesting.value = false
    if (!silent) loading.value = false
  }
}

onMounted(() => {
  // 支持 /my-order?role=companion 直达「我接的单」
  if (route.query && route.query.role === 'companion') role.value = 'companion'
  loadOrders()
  const paidOrderId = route.query.paidOrderId
  if (paidOrderId) {
    loadOrders()
    router.replace({ path: '/my-order' })
  }
})

// 返回订单页时静默刷新，不闪「加载中」、不重复首载
const refreshOnShow = () => {
  loadOrders(true)
}
// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})

// 订单状态文案/样式类见 utils/orderStatus（与后端 xn_game_order.status 数字状态机对齐）

const formatOrderNo = (orderNo) => {
  return orderNo ? String(orderNo) : ''
}

const formatTime = (timestamp) => {
  if (!timestamp) return ''
  const value = Number(timestamp)
  if (!Number.isFinite(value) || value <= 0) return ''
  // 后端 create_time/add_time/end_time 是秒级时间戳（INTEGER(10)），兼容毫秒值
  const date = new Date(value < 1e12 ? value * 1000 : value)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${month}-${day} ${hour}:${minute}`
}

const getFilteredOrders = () => {
  if (activeTab.value === 'all') return orderList.value
  return orderList.value.filter(item => item && String(item.status) === activeTab.value)
}

const goOrderDetail = async (item) => {
  if (!item || !item.orderId) return
  orderDetail.value = item
  showDetailModal.value = true
  detailLoading.value = true
  try {
    const res = await orderService.getOrderDetail(item.orderId)
    if (res && res.data) orderDetail.value = res.data
  } catch (err) {
    toast.error(err && err.message ? err.message : '加载订单详情失败')
    showDetailModal.value = false
    orderDetail.value = null
  } finally {
    detailLoading.value = false
  }
}

const closeDetailModal = () => {
  showDetailModal.value = false
  orderDetail.value = null
}

const switchRole = (next) => {
  if (role.value === next) return
  role.value = next
  activeTab.value = 'all'
  loadOrders()
}

// App 原生端没有可靠的 window.confirm：统一用 uni.showModal 二次确认；H5 保持 confirm 原逻辑
const confirmAction = (message) => new Promise((resolve) => {
  if (isApp) {
    if (typeof uni !== 'undefined' && typeof uni.showModal === 'function') {
      uni.showModal({
        title: '提示',
        content: message,
        success: (res) => resolve(!!res.confirm),
        fail: () => resolve(false)
      })
    } else {
      // 原生端拿不到 uni.showModal 时按「取消」处理，避免无法确认就执行破坏性操作
      resolve(false)
    }
    return
  }
  resolve(confirm(message))
})

const cancelOrder = async (item) => {
  if (!(await confirmAction('确定要取消这个订单吗？取消后将自动退款。'))) return
  try {
    await orderService.cancelOrder(item.orderId, '用户主动取消')
    toast.success('订单已取消，金币已退回')
    await loadOrders()
  } catch (err) {
    toast.error(err.message || '取消失败，请稍后重试')
    // C-6：失败分支也刷新列表，避免对方已完成/已取消后本地状态过期
    loadOrders()
  }
}

// 游戏订单创建时已实时扣款，无“待付款”状态，因此不提供“立即付款”；
// 后端 start 仅允许搭子（target_user_id）调用，用户端不提供“开始服务”。
const completeOrder = async (item) => {
  if (!(await confirmAction('确定服务已完成吗？完成后将结算给搭子。'))) return
  try {
    await orderService.completeService(item.orderId)
    toast.success('服务已结束')
    await loadOrders()
  } catch (err) {
    toast.error(err.message || '操作失败')
    loadOrders()
  }
}

// App 原生端 window.prompt 不可用：用 uni.showModal 的 editable 收集输入（取 res.content）。
// 运行时不支持 editable 时 res.content 为 undefined，按「空输入」返回交上层提示，不回退浏览器 prompt。
const askAppealReason = () => new Promise((resolve) => {
  if (isApp) {
    if (typeof uni !== 'undefined' && typeof uni.showModal === 'function') {
      uni.showModal({
        title: '申诉原因',
        editable: true,
        placeholderText: '请输入申诉原因',
        success: (res) => {
          if (!res.confirm) { resolve(null); return }
          resolve(typeof res.content === 'string' ? res.content : '')
        },
        fail: () => resolve(null)
      })
    } else {
      // 原生端拿不到 uni.showModal 时按「空输入」返回，交给上层提示，不回退浏览器 prompt
      resolve('')
    }
    return
  }
  resolve(window.prompt('请输入申诉原因'))
})

const appealOrder = async (item) => {
  const reason = await askAppealReason()
  if (reason === null) return
  if (!reason.trim()) {
    toast.error('请填写申诉原因')
    return
  }
  try {
    await orderService.appealOrder(item.orderId, reason.trim())
    toast.success('申诉已提交，请等待处理')
    loadOrders()
  } catch (err) {
    toast.error(err.message || '申诉失败')
    loadOrders()
  }
}

// 聊天的目标应该是「对方用户」，不是订单号；此前误把 orderId 当 userId 传，打开的是错误会话
const contactUser = (item) => {
  const targetUserId = role.value === 'companion' ? item.userId : item.targetUserId
  if (!targetUserId) {
    toast.error('无法获取对方账号')
    return
  }
  router.push(`/chat-room/${targetUserId}`)
}

// 搭子侧：指定搭子订单先「接单」（status 0->1），再从已接单「开始服务」。
// 此前直单没有任何接单入口，订单会永远停在待接单、用户余额被占用。
const acceptOrder = async (item) => {
  if (!item || !item.orderId || busyOrderId.value) return
  if (!(await confirmAction('确定接单吗？接单后请在服务开始前联系用户并按时履约。'))) return
  busyOrderId.value = item.orderId
  try {
    await orderService.acceptOrder(item.orderId)
    toast.success('已接单')
    await loadOrders()
  } catch (err) {
    toast.error(err && err.message ? err.message : '接单失败')
    loadOrders()
  } finally {
    busyOrderId.value = 0
  }
}

const rejectOrder = async (item) => {
  if (!item || !item.orderId || busyOrderId.value) return
  const amount = Number(item.totalPrice) || 0
  if (!(await confirmAction(`确定拒单吗？用户已支付 ${amount} 金币，拒单后将全额退回。`))) return
  busyOrderId.value = item.orderId
  try {
    await orderService.rejectOrder(item.orderId, '搭子拒单')
    toast.success(`已拒单，${amount} 金币已退回用户`)
    await loadOrders()
  } catch (err) {
    toast.error(err && err.message ? err.message : '拒单失败')
    loadOrders()
  } finally {
    busyOrderId.value = 0
  }
}

// 搭子侧：抢单后由搭子「开始服务」，订单从 1(已接单) 进入 2(进行中)，
// 之后用户才能「服务结束」触发分账——此前缺这个入口，订单永久停在已接单。
const startService = async (item) => {
  if (!item || !item.orderId || busyOrderId.value) return
  if (!(await confirmAction('确定开始服务吗？开始后订单进入进行中，等待用户确认完成。'))) return
  busyOrderId.value = item.orderId
  try {
    await orderService.startService(item.orderId)
    toast.success('已开始服务')
    await loadOrders()
  } catch (err) {
    toast.error(err && err.message ? err.message : '开始服务失败')
  } finally {
    busyOrderId.value = 0
  }
}

const goPaidan = () => {
  router.push('/paidan')
}

const rateOrder = (item) => {
  currentRateOrder.value = item
  ratingValue.value = 0
  ratingComment.value = ''
  showRateModal.value = true
}

const closeRateModal = () => {
  showRateModal.value = false
  currentRateOrder.value = null
}

const submitRating = async () => {
  if (!currentRateOrder.value || ratingValue.value === 0) return
  try {
    await orderService.evaluateOrder(currentRateOrder.value.orderId, ratingValue.value, ratingComment.value)
    // 列表接口不返回是否已评价，提交成功后本地标记，避免重复评价
    const ratedOrder = orderList.value.find(o => o.orderId === currentRateOrder.value.orderId)
    if (ratedOrder) ratedOrder.rated = true
    showRateModal.value = false
    toast.success(`评价成功，你的评分：${ratingValue.value} 星`)
    currentRateOrder.value = null
  } catch (err) {
    // C-5：透传服务端文案（如「该订单已评价」），不再统一吞成「评价失败，请重试」
    toast.error(err && err.message ? err.message : '评价失败，请稍后重试')
    // C-6：失败分支也刷新列表，避免对方已完成/已取消后本地状态过期
    loadOrders()
  }
}
</script>

<style scoped>
/* 我的订单页返回按钮单独设为 30×30，不影响其他页面 */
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

/* 状态 Tab 有 7 项，横滑胶囊比等分更稳（等分会把「申诉中」挤到换行） */
.tabs {
  display: flex;
  gap: var(--space-xs);
  padding: 8px;
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: var(--radius-md);
  overflow-x: auto;
  -ms-overflow-style: none;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  /* 横滑时右侧渐隐提示，避免窄屏最后一枚胶囊看起来被硬裁切 */
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
}

.tabs::-webkit-scrollbar {
  display: none;
}

.tab-item {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 var(--space-sm);
  border-radius: var(--radius-pill);
  font-size: var(--font-sm);
  line-height: 1;
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
  cursor: pointer;
  white-space: nowrap;
  touch-action: manipulation;
  flex: none;
  transition: background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.tab-item:active {
  transform: scale(0.97);
}

.tab-item.active {
  background: var(--gradient-primary);
  color: #fff;
  font-weight: 500;
}

.order-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.order-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  padding: 8px;
  border: var(--card-border, 1px solid var(--border));
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard);
}

@media (hover: hover) {
  .order-card:hover {
    border-color: var(--border-strong);
  }
}

.order-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.order-meta {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--divider);
}

.order-no {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.order-time {
  margin-left: 12px;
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
}

.status.pending {
  background: rgba(255, 149, 0, 0.1);
  color: #ff9500;
}

.status.waiting {
  background: rgba(0, 122, 255, 0.1);
  color: #007aff;
}

.status.ongoing {
  background: rgba(76, 217, 100, 0.1);
  color: #4cd964;
}

.status.finished {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.status.cancelled {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.status.appeal {
  background: rgba(255, 59, 48, 0.1);
  color: #ff3b30;
}

.order-content {
  margin-bottom: 12px;
}

.companion-info {
  display: flex;
  gap: 12px;
}

.companion-avatar {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  object-fit: cover;
}

.info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.companion-name {
  font-size: var(--font-base);
  font-weight: 500;
  color: var(--text-primary);
}

.order-desc {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.5;
}

.order-tags {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}

.tag {
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.service-tag {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}


.order-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-xs);
  padding-top: 12px;
  border-top: 1px solid var(--divider);
}

.price-info {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.price {
  font-size: var(--font-2xl);
  font-weight: bold;
  color: var(--color-price);
}

.duration {
  font-size: 13px;
  color: var(--text-muted);
}

.order-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
}

.action-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  padding: 8px 20px;
  border-radius: 20px;
  font-size: 13px;
  border: none;
  cursor: pointer;
}

.action-btn.secondary {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}

.action-btn.primary {
  background: var(--gradient-primary);
  color: white;
}

.action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}


.empty-icon {
  width: 100px;
  height: 100px;
  background: linear-gradient(135deg, var(--surface-sunken, #f0f0f0) 0%, var(--bg-soft, #e8e8e8) 100%);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-text {
  font-size: var(--font-base);
  color: var(--text-muted);
}

.empty-hint {
  font-size: 13px;
  color: var(--text-hint);
}

/* 弹层容器/标题/滚动区由 CenterModal 提供（overlay-class / box-class 保留旧类名） */
.rating-section {
  margin-bottom: var(--space-md);
}

.rating-label {
  display: block;
  font-size: var(--font-base);
  color: var(--text-primary);
  margin-bottom: var(--space-sm);
}

.star-rating {
  display: flex;
  gap: var(--space-sm);
}

.star {
  color: var(--border-strong);
  cursor: pointer;
  transition: color var(--duration-fast) var(--ease-standard);
}

.star.active {
  color: var(--color-gold-end);
}

.comment-section {
  position: relative;
}

.comment-label {
  display: block;
  font-size: var(--font-base);
  color: var(--text-primary);
  margin-bottom: var(--space-xs);
}

.comment-input {
  width: 100%;
  height: 100px;
  padding: var(--space-sm);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  font-size: var(--font-base);
  resize: none;
  box-sizing: border-box;
}

.char-count {
  position: absolute;
  right: var(--space-xs);
  bottom: var(--space-xs);
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.btn-cancel,
.btn-submit {
  flex: 1;
  height: 44px;
  border-radius: var(--radius-md);
  font-size: var(--font-lg);
  font-weight: 600;
  border: none;
  cursor: pointer;
}

.btn-cancel {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}

.btn-submit {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-primary-btn);
}

.btn-submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  box-shadow: none;
}

/* 视角切换用分段控件：与消息页/我的动态一致，选中态白卡 + 主色文字 */
.role-switch {
  display: flex;
  gap: var(--space-2xs);
  padding: var(--space-2xs);
  background: var(--surface-sunken, #f2f3f7);
  border-radius: var(--radius-md);
}

.role-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  /* 买卖角色切换热区 44px */
  height: 44px;
  line-height: 1;
  border-radius: var(--radius-sm);
  touch-action: manipulation;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard),
    box-shadow var(--duration-base) var(--ease-standard);
}

.role-item.active {
  background: var(--surface, #fff);
  color: var(--color-primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.role-tag {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-sunken, #f2f3f7);
  font-size: 12px;
  font-weight: normal;
  color: var(--text-muted);
}



.detail-loading {
  display: block;
  padding: var(--space-md) 0;
  text-align: center;
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-xs) 0;
  border-bottom: 1px solid var(--divider);
  font-size: var(--font-base);
}

.detail-row:last-child {
  border-bottom: none;
}

.detail-label {
  flex-shrink: 0;
  color: var(--text-muted);
}

.detail-value {
  color: var(--text-primary);
  text-align: right;
  word-break: break-all;
}

.detail-price {
  color: var(--color-price);
  font-weight: bold;
}
/* 桌面端通栏对齐：横向留白归零，模块间距放宽到 16px 与全局内容壳一致 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
    gap: var(--space-md);
  }
}
</style>
