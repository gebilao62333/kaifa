<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的记录" />
    </template>

    <view class="content">
      <ChipTabs :items="tabs" :model-value="tab" @change="switchTab" />

      <StateBlock v-if="loading" state="loading" loading-text="加载记录..." />

      <!-- 订单统计：四宫格指标 -->
      <view v-else-if="tab === 'stats'" class="stats-grid">
        <StatTile :value="stats.totalOrders || 0" label="累计订单" />
        <StatTile :value="stats.completedOrders || 0" label="已完成" />
        <StatTile :value="formatAmount(stats.totalSpent)" label="累计消费" />
        <StatTile :value="stats.avgRating || 0" label="平均评分" />
      </view>

      <template v-else>
        <view v-if="rows.length > 0" class="record-list">
          <RecordCard
            v-for="(item, index) in rows"
            :key="item.key || index"
            :icon="item.icon"
            :image="item.image"
            :icon-bg="item.iconBg"
            :title="item.title"
            :desc="item.desc"
          >
            <button v-if="item.actionText" class="row-action" @click="item.action(item.raw)">
              {{ item.actionText }}
            </button>
            <text v-else class="record-amount" :class="item.tone">{{ item.amount }}</text>
          </RecordCard>
        </view>

        <StateBlock v-else state="empty" :empty-icon="emptyIcon" :empty-text="emptyText" />
      </template>
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import ChipTabs from '../components/ui/ChipTabs.vue'
import RecordCard from '../components/ui/RecordCard.vue'
import StatTile from '../components/ui/StatTile.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import giftService from '../services/giftService'
import payService from '../services/payService'
import trtcService from '../services/trtcService'
import gamesService from '../services/gamesService'
import authService from '../services/authService'
import { DEFAULT_AVATAR } from '../common/constants'

const tabs = [
  { value: 'gift', label: '礼物背包' },
  { value: 'redpacket', label: '红包记录' },
  { value: 'payment', label: '支付记录' },
  { value: 'call', label: '通话记录' },
  { value: 'stats', label: '订单统计' },
  { value: 'blocked', label: '黑名单' }
]

const tab = ref('gift')
const loading = ref(false)
const giftList = ref([])
const redPacketList = ref([])
const paymentList = ref([])
const callList = ref([])
const stats = ref({})
const blockedList = ref([])

const EMPTY_TEXT = {
  gift: '背包里还没有礼物',
  redpacket: '暂无红包记录',
  payment: '暂无支付记录',
  call: '暂无通话记录',
  blocked: '黑名单为空'
}
const EMPTY_ICON = {
  gift: 'gift',
  redpacket: 'red-packet',
  payment: 'credit-card',
  call: 'phone',
  blocked: 'eye-off'
}

const emptyText = computed(() => EMPTY_TEXT[tab.value] || '暂无记录')
const emptyIcon = computed(() => EMPTY_ICON[tab.value] || 'ghost')

const pickData = (res) => (res && res.data !== undefined ? res.data : res)

const loadTab = async (id, silent = false) => {
  if (!silent) loading.value = true
  try {
    if (id === 'gift') {
      const data = pickData(await giftService.getGiftBag())
      giftList.value = Array.isArray(data) ? data : (data.list || [])
    } else if (id === 'redpacket') {
      const data = pickData(await giftService.getRedPacketHistory('all'))
      redPacketList.value = Array.isArray(data) ? data : (data.list || [])
    } else if (id === 'payment') {
      const data = pickData(await payService.getPaymentHistory())
      paymentList.value = Array.isArray(data) ? data : (data.list || [])
    } else if (id === 'call') {
      const data = pickData(await trtcService.getCallHistory())
      callList.value = Array.isArray(data) ? data : (data.list || [])
    } else if (id === 'stats') {
      stats.value = pickData(await gamesService.getStatistics()) || {}
    } else if (id === 'blocked') {
      const data = pickData(await authService.getBlockedUsers())
      blockedList.value = Array.isArray(data) ? data : (data.list || [])
    }
  } catch (error) {
    console.error('加载记录失败:', error)
  } finally {
    if (!silent) loading.value = false
  }
}

const switchTab = (id) => {
  tab.value = id
  loadTab(id)
}

const formatTime = (timestamp) => {
  const seconds = Number(timestamp) || 0
  if (!seconds) return ''
  const date = new Date(seconds < 1e12 ? seconds * 1000 : seconds)
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`
}

const formatAmount = (value) => Number(value || 0).toFixed(2)

const payTypeText = (type) => ({ 1: '支付宝', 2: '微信', 3: '卡密' }[Number(type)] || '充值')
const statusText = (status) => (Number(status) === 1 ? '已支付' : '待支付')
const callStatusText = (status) => ({ 1: '通话中', 2: '已完成', 3: '已取消', 4: '已拒绝' }[Number(status)] || '已结束')

const unblock = async (item) => {
  try {
    await authService.unblockUser(item.userId)
    blockedList.value = blockedList.value.filter(row => row.userId !== item.userId)
  } catch (error) {
    console.error('解除拉黑失败:', error)
  }
}

// 各 Tab 的数据形状不同，这里统一归一成 RecordCard 的行模型，页面只渲染一份列表
const rows = computed(() => {
  if (tab.value === 'gift') {
    return giftList.value.map((item, index) => ({
      key: `gift-${item.id || index}`,
      image: item.giftImage || DEFAULT_AVATAR,
      title: item.giftName || '礼物',
      desc: `数量 ${item.count || 0}`,
      amount: ''
    }))
  }
  if (tab.value === 'redpacket') {
    return redPacketList.value.map((item, index) => ({
      key: `rp-${item.id || index}-${item.type}`,
      icon: item.type === 'sent' ? 'red-packet' : 'coins',
      iconBg: item.type === 'sent'
        ? 'linear-gradient(135deg, #ef4444, #f87171)'
        : 'linear-gradient(135deg, #f59e0b, #fbbf24)',
      title: item.desc || (item.type === 'sent' ? '发出红包' : '收到红包'),
      desc: formatTime(item.createTime),
      amount: `${item.type === 'sent' ? '-' : '+'}${formatAmount(item.amount)}`,
      tone: item.type === 'sent' ? 'expense' : 'income'
    }))
  }
  if (tab.value === 'payment') {
    return paymentList.value.map((item, index) => ({
      key: `pay-${item.orderId || item.orderNo || index}`,
      icon: 'credit-card',
      title: `${payTypeText(item.payType)} · ${item.orderNo}`,
      desc: formatTime(item.createTime),
      amount: `${statusText(item.status)} ${formatAmount(item.amount)}`
    }))
  }
  if (tab.value === 'call') {
    return callList.value.map((item, index) => ({
      key: `call-${item.callId || index}`,
      icon: item.callType === 2 ? 'video' : 'phone',
      title: item.otherName || '用户',
      desc: `${formatTime(item.createTime)} · 时长 ${item.duration || 0}s`,
      amount: callStatusText(item.status)
    }))
  }
  if (tab.value === 'blocked') {
    return blockedList.value.map((item, index) => ({
      key: `block-${item.userId || index}`,
      image: item.avatar || DEFAULT_AVATAR,
      title: item.nickname || '用户',
      desc: '已拉黑',
      actionText: '解除',
      action: unblock,
      raw: item
    }))
  }
  return []
})

// 返回记录中心时静默刷新当前 tab，不闪 loading、不重复首载
const refreshOnShow = () => {
  loadTab(tab.value, true)
}

onMounted(() => loadTab('gift'))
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
/* 记录中心页返回按钮单独设为 30×30，不影响其他页面 */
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

.record-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-sm);
  padding: var(--space-sm) 0;
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
}

.record-amount {
  flex: none;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  white-space: nowrap;
}

.record-amount.income {
  color: var(--color-success);
}

.record-amount.expense {
  color: var(--color-danger);
}

.row-action {
  flex: none;
  padding: var(--space-2xs) var(--space-sm);
  font-size: var(--font-xs);
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-strong);
  background: var(--surface, #fff);
  color: var(--text-secondary);
  cursor: pointer;
}

.row-action:active {
  opacity: 0.7;
}

/* 桌面端标签组居中，移动端保持横滑（避免居中后左侧标签被裁） */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
</style>
