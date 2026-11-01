<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的预约" />
    </template>

    <view class="page-body">
    <!-- C-2：同一页面区分「我发起的」与「我收到的」，接单方流程不再缺失 -->
    <view class="role-switch">
      <button class="role-btn" :class="{ active: role === 'user' }" @click="switchRole('user')">我发起的</button>
      <button class="role-btn" :class="{ active: role === 'companion' }" @click="switchRole('companion')">我收到的</button>
    </view>

    <view class="tabs" role="tablist">
      <view
        v-for="tab in tabs"
        :key="tab.value"
        class="tab-item"
        :class="{ active: currentTab === tab.value }"
        @click="switchTab(tab.value)"
      >{{ tab.label }}</view>
    </view>

    <view class="content">
      <view class="order-list" v-if="filteredOrders.length > 0">
        <view class="order-card" v-for="(order, index) in filteredOrders" :key="index" @click="viewOrderDetail(order)">
          <view class="order-header">
            <view class="order-type" :style="{ background: getTypeColor(order.status) }">
              <AppIcon name="gamepad" :size="14" class="type-icon" />
              {{ order.gameName || '搭子预约' }}
            </view>
            <view class="order-status" :style="{ color: getStatusColor(order.status) }">{{ statusText(order.status) }}</view>
          </view>
          <view class="order-body">
            <SafeImage class="order-avatar" :src="order.companionAvatar" alt="" :fallback="order.companionName" mode="aspectFill" />
            <view class="order-info">
              <view class="order-name">{{ order.companionName }}</view>
              <view class="order-game">
                <AppIcon name="gamepad" :size="16" class="game-icon" />
                {{ order.gameName || '搭子服务' }}
              </view>
              <view class="order-detail"><AppIcon name="calendar" :size="13" class="detail-icon" /> {{ order.date }} {{ order.time }}</view>
              <view class="order-detail"><AppIcon name="id-card" :size="13" class="detail-icon" /> 预约号 {{ order.reserveId }}</view>
            </view>
          </view>
          <view class="order-footer">
            <view class="order-id">下单时间：{{ formatTime(order.createTime) }}</view>
            <view class="order-actions" @click.stop>
              <template v-if="role === 'companion'">
                <button class="action-btn primary" v-if="order.status === 0" @click="confirmOrder(order)">接受预约</button>
                <button class="action-btn secondary" v-if="order.status === 0" @click="rejectOrder(order)">拒绝</button>
                <button class="action-btn secondary" v-if="order.status === 1" @click="contactUser(order)">联系对方</button>
              </template>
              <template v-else>
                <button class="action-btn secondary" v-if="order.status === 0" @click="cancelOrder(order)">取消预约</button>
                <button class="action-btn primary" v-if="order.status === 1" @click="completeOrder(order)">完成服务</button>
                <button class="action-btn secondary" v-if="order.status === 1" @click="contactUser(order)">联系对方</button>
              </template>
            </view>
          </view>
        </view>
      </view>

      <StateBlock
        v-else
        state="empty"
        empty-icon="clipboard"
        empty-text="暂无预约记录"
        :empty-hint="role === 'companion' ? '还没有人预约你，先去「我的服务」开启接单吧' : '快去预约搭子吧'"
        action-text="去首页"
        @action="goHome"
      />
    </view>
    </view>

    <CenterModal
      :model-value="showDetail"
      :teleport="false"
      overlay-class="modal detail-modal"
      box-class="modal-content"
      max-width="420px"
      @update:model-value="showDetail = $event"
    >
      <template #header>
        <view class="detail-header">
          <view class="detail-avatar" :style="{ background: 'url(' + currentOrder?.companionAvatar + ') center/cover' }"></view>
          <view class="detail-info">
            <view class="detail-name">{{ currentOrder?.companionName }}</view>
            <view class="detail-game">{{ currentOrder?.gameName || '搭子服务' }}</view>
          </view>
          <text class="detail-loading" v-if="detailLoading">加载中…</text>
          <text class="detail-close" role="button" aria-label="关闭" @click="showDetail = false">
            <AppIcon name="x" :size="20" />
          </text>
        </view>
      </template>

      <view class="detail-body" v-if="currentOrder">
        <view class="detail-item">
          <view class="detail-label">预约状态</view>
          <view class="detail-value" :style="{ color: getStatusColor(currentOrder.status) }">{{ statusText(currentOrder.status) }}</view>
        </view>
        <view class="detail-item">
          <view class="detail-label">{{ role === 'companion' ? '预约用户' : '搭子' }}</view>
          <view class="detail-value">{{ currentOrder.companionName }}</view>
        </view>
        <view class="detail-item">
          <view class="detail-label">服务项目</view>
          <view class="detail-value">{{ currentOrder.gameName || '搭子服务' }}</view>
        </view>
        <view class="detail-item">
          <view class="detail-label">预约时间</view>
          <view class="detail-value">{{ currentOrder.date }} {{ currentOrder.time }}</view>
        </view>
        <view class="detail-item">
          <view class="detail-label">预约号</view>
          <view class="detail-value">{{ currentOrder.reserveId }}</view>
        </view>
        <view class="detail-item">
          <view class="detail-label">下单时间</view>
          <view class="detail-value">{{ formatTime(currentOrder.createTime) }}</view>
        </view>
      </view>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'
import reserveService from '../services/reserveService'
import { toast } from '../composables/useToast'
import SafeImage from '../components/SafeImage.vue'

const router = useRouter()

// C-2：role=user 看「我发起的」，role=companion 看「我收到的」（后端 /api/reserve/list?role=）
const role = ref('user')

// 后端 xn_reserve.status：0待确认 1已确认 2已拒绝 3已完成 4已取消
const STATUS_TEXT = { 0: '待确认', 1: '已确认', 2: '已拒绝', 3: '已完成', 4: '已取消' }
const STATUS_COLOR = { 0: '#ff9500', 1: '#5b6ef5', 2: '#ff4d4f', 3: '#52c41a', 4: '#999999' }

const tabs = [
  { label: '待确认', value: 0 },
  { label: '已确认', value: 1 },
  { label: '已拒绝', value: 2 },
  { label: '已完成', value: 3 },
  { label: '已取消', value: 4 }
]

const currentTab = ref(0)
const orders = ref([])
const showDetail = ref(false)
const currentOrder = ref(null)
const detailLoading = ref(false)

const filteredOrders = computed(() => orders.value)

const statusText = (s) => STATUS_TEXT[s] || '未知'
const getStatusColor = (s) => STATUS_COLOR[s] || '#999'
const getTypeColor = () => 'linear-gradient(135deg, #667eea, #764ba2)'

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// silent 仅抑制失败 toast；请求序号保证「最新一次切换生效」：快速切换 role/tab 时旧响应直接丢弃，
// 不再用 loading 并发锁（旧实现在首载在途时切「我收到的」会整次丢请求，列表停留在「我发起的」）
let loadSeq = 0
const loadOrders = async (silent = false) => {
  const seq = ++loadSeq
  try {
    const res = await reserveService.getReserveList({
      status: currentTab.value,
      role: role.value,
      page: 1,
      pageSize: 50
    })
    if (seq !== loadSeq) return
    orders.value = res.data?.list || []
  } catch (err) {
    if (seq === loadSeq && !silent) toast.error(err.message || '加载预约记录失败')
  }
}

const switchRole = (value) => {
  if (role.value === value) return
  role.value = value
  currentTab.value = 0
  loadOrders()
}

const switchTab = (value) => {
  if (currentTab.value === value) return
  currentTab.value = value
  loadOrders()
}

// C-2 接单方：接受 / 拒绝（后端 confirm、reject 均校验 target_user_id）
// App 原生端没有可靠 window.confirm/prompt：统一封装为 uni.showModal（H5 也走同一实现）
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

// 取消预约的退款口径与后端一致：≥24h 全退、≥12h 退 50%、<12h 不退
const calcCancelRefund = (order) => {
  const price = Number(order && order.price) || 0
  if (!price || !order.date || !order.time) return { rate: 0, amount: 0, known: false }
  const target = new Date(`${order.date}T${order.time}`).getTime()
  if (!Number.isFinite(target)) return { rate: 0, amount: 0, known: false }
  const hours = (target - Date.now()) / 3600000
  const rate = hours >= 24 ? 1 : (hours >= 12 ? 0.5 : 0)
  return { rate, amount: Math.round(price * rate * 100) / 100, known: true }
}

const askRejectReason = (order) => new Promise((resolve) => {
  const amount = Number(order && order.price) || 0
  const hint = amount > 0
    ? `拒绝后将全额退回用户 ${amount} 金币。`
    : '拒绝后该预约将关闭。'
  if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
    resolve(window.prompt(`${hint}\n请输入拒绝原因（可留空）`, ''))
    return
  }
  if (typeof uni !== 'undefined' && uni.showModal) {
    uni.showModal({
      title: '拒绝预约',
      content: `确定拒绝该预约吗？${hint}`,
      success: (res) => resolve(res.confirm ? '' : null),
      fail: () => resolve(null)
    })
    return
  }
  resolve(null)
})

const confirmOrder = async (order) => {
  if (!(await confirmAction('确定接受该预约吗？'))) return
  try {
    await reserveService.confirmReserve(order.reserveId)
    toast.success('已接受预约')
    loadOrders()
  } catch (err) {
    toast.error(err.message || '接受失败，请稍后重试')
    loadOrders()
  }
}

const rejectOrder = async (order) => {
  const reason = await askRejectReason(order)
  if (reason === null) return
  const amount = Number(order && order.price) || 0
  try {
    await reserveService.rejectReserve(order.reserveId, reason)
    toast.success(amount > 0 ? `已拒绝预约，${amount} 金币已退回` : '已拒绝预约')
    loadOrders()
  } catch (err) {
    toast.error(err.message || '拒绝失败，请稍后重试')
    loadOrders()
  }
}

// C-2 用户侧：确认服务已完成后结算（后端 complete 仅允许 status=1）
const completeOrder = async (order) => {
  if (!(await confirmAction('确定服务已完成吗？完成后将结算给搭子。'))) return
  try {
    await reserveService.completeReserve(order.reserveId)
    toast.success('预约已完成')
    loadOrders()
  } catch (err) {
    toast.error(err.message || '操作失败')
    loadOrders()
  }
}

const cancelOrder = async (order) => {
  const refund = calcCancelRefund(order)
  const refundText = refund.known
    ? (refund.amount > 0
      ? `按规则本次可退 ${refund.amount} 金币（≥24h 全退，≥12h 退 50%，<12h 不退）。`
      : '距预约开始不足 12 小时，按规则不可退款。')
    : '退款金额以服务端结算为准。'
  if (!(await confirmAction(`确定要取消这个预约吗？${refundText}`))) return
  try {
    await reserveService.cancelReserve(order.reserveId)
    toast.success(refund.amount > 0 ? `预约已取消，${refund.amount} 金币已退回` : '预约已取消')
    loadOrders()
  } catch (err) {
    toast.error(err.message || '取消失败')
  }
}

const contactUser = (order) => {
  // 「我发起的」联系搭子；「我收到的」联系预约用户（后端列表同时返回 userId 与 companionId）。
  // 历史实现固定用 companionId，接单方点「联系对方」会进入自己与自己的会话。
  const peerId = role.value === 'companion'
    ? (order.userId || order.user_id)
    : (order.companionId || order.companion_id)
  if (!peerId) {
    toast.error('对方信息不存在')
    return
  }
  router.push(`/chat-room/${peerId}`)
}

// P2-10：详情弹层先取真实详情，失败回退列表行（不打断展示、不弹错误）
const mergeReserveDetail = (order, detail) => {
  const counterpart = role.value === 'companion' ? detail.user : detail.companion
  return {
    ...order,
    reserveId: detail.reserveId ?? order.reserveId,
    userId: (detail.user && detail.user.userId) ?? order.userId,
    companionId: (detail.companion && detail.companion.userId) ?? order.companionId,
    companionName: (counterpart && counterpart.nickname) || order.companionName,
    companionAvatar: (counterpart && counterpart.avatar) || order.companionAvatar,
    gameId: detail.gameId ?? order.gameId,
    gameName: detail.gameName || order.gameName,
    date: detail.date || order.date,
    time: detail.time || order.time,
    status: (detail.status !== undefined && detail.status !== null) ? detail.status : order.status,
    createTime: detail.createTime || order.createTime,
    updateTime: detail.updateTime || order.updateTime
  }
}

const viewOrderDetail = async (order) => {
  currentOrder.value = order
  showDetail.value = true

  const reserveId = Number(order && order.reserveId)
  if (!reserveId) return

  detailLoading.value = true
  try {
    const res = await reserveService.getReserveDetail(reserveId)
    const detail = ((res && res.data !== undefined) ? res.data : res) || {}
    // 详情返回晚于关闭/切换时，只回填仍在展示的同一单
    if (detail && Number(detail.reserveId)
      && currentOrder.value && Number(currentOrder.value.reserveId) === reserveId) {
      currentOrder.value = mergeReserveDetail(order, detail)
    }
  } catch (err) {
    // 失败回退列表行字段：列表已含展示所需字段，静默处理
    console.error('获取预约详情失败:', err)
  } finally {
    detailLoading.value = false
  }
}

const goBack = () => router.back()

const goHome = () => {
  router.push('/')
}

// 返回预约页时静默刷新当前视角
const refreshOnShow = () => {
  loadOrders(true)
}

onMounted(() => {
  loadOrders()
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
/* 我的预约页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

/* 本页空态纵向留白收紧到 8px（仅作用于我的预约页的 StateBlock） */
.state-block :deep(.empty-state) {
  padding-top: 8px;
  padding-bottom: 8px;
}

.page-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--page-gutter) 0;
}

/* C-2：角色切换 + 可约时段管理 */
.role-switch {
  display: flex;
  gap: var(--space-2xs);
  padding: var(--space-2xs);
  background: var(--surface-sunken, #f2f3f7);
  border-radius: var(--radius-md);
}

.role-btn {
  flex: 1;
  /* 角色切换热区 40px */
  height: 40px;
  padding-top: 16px;
  padding-bottom: 16px;
  line-height: 1;
  border: none;
  touch-action: manipulation;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--font-sm);
  cursor: pointer;
  transition: background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard),
    box-shadow var(--duration-base) var(--ease-standard);
}

.role-btn.active {
  margin-top: 2px;
  margin-bottom: 2px;
  background: var(--surface, #fff);
  color: var(--color-primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

/* 五个状态 Tab 横滑胶囊：等分会把「已取消」挤到换行 */
.tabs {
  display: flex;
  gap: var(--space-xs);
  /* 四边留白统一收紧为 8px */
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
  flex: none;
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

.content {
  display: flex;
  flex-direction: column;
}

.order-card {
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  margin-bottom: var(--space-sm);
  overflow: hidden;
  cursor: pointer;
  transition: box-shadow var(--duration-base) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.order-card:active {
  transform: scale(0.97);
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
  padding: 12px 16px;
  border-bottom: 1px solid var(--divider);
}

.order-type {
  padding: 4px 12px;
  color: white;
  font-size: 12px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.type-icon {
  display: inline-flex;
}

.order-status {
  font-size: 13px;
  font-weight: 500;
}

.order-status.pending {
  color: #ff9500;
}

.order-status.confirmed {
  color: var(--color-primary);
}

.order-body {
  display: flex;
  padding: 16px;
  gap: 12px;
}

.order-avatar {
  width: 60px;
  height: 60px;
  border-radius: 12px;
  object-fit: cover;
}

.order-info {
  flex: 1;
}

.order-name {
  font-size: 16px;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
}


.order-game {
  font-size: 13px;
  color: var(--color-primary);
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.game-icon {
  display: inline-flex;
}

.detail-icon {
  vertical-align: -2px;
  margin-right: 2px;
}

.order-detail {
  font-size: 13px;
  color: var(--text-muted);
  margin-bottom: 4px;
}




.order-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-top: 1px solid var(--divider);
  flex-wrap: wrap;
  gap: 10px;
}

.order-id {
  font-size: 12px;
  color: var(--text-hint);
}

.order-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.action-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  padding: 8px 16px;
  font-size: 13px;
  border-radius: 20px;
  border: none;
  cursor: pointer;
  transition: all 0.2s;
}

.action-btn:active {
  transform: scale(0.97);
}

.action-btn.primary {
  background: var(--gradient-primary);
  color: white;
}

.action-btn.secondary {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}




/* 空态已由共享 StateBlock 渲染，这里只保留容器留白 */

/* 弹层容器与动画由 CenterModal 提供，表头这里只做「头像 + 名称 + 关闭」的横向排布 */
.detail-header {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  width: 100%;
}

.detail-avatar {
  flex: none;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-md);
  background: var(--surface-sunken, #f2f3f7);
}

.detail-info {
  flex: 1;
  min-width: 0;
}

.detail-name {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-game {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.detail-loading {
  flex: none;
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.detail-close {
  flex: none;
  display: flex;
  align-items: center;
  color: var(--text-muted);
  cursor: pointer;
}

.detail-body {
  display: flex;
  flex-direction: column;
}

.detail-item {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-sm);
  padding: var(--space-xs) 0;
  border-bottom: 1px solid var(--divider);
}

.detail-item:last-child {
  border-bottom: none;
}

.detail-label {
  font-size: 14px;
  color: var(--text-muted);
}

.detail-value {
  font-size: 14px;
  color: var(--text-primary);
  text-align: right;
  max-width: 60%;
}

.detail-value.price {
  font-size: 18px;
  font-weight: bold;
  color: var(--color-price);
}

.detail-value.pending {
  color: #ff9500;
}

.detail-value.confirmed {
  color: var(--color-primary);
}


/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .page-body {
    padding: var(--space-sm) 0 0;
  }

  .content {
    padding: 12px 0;
  }
}
</style>
