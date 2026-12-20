<template>
  <PageLayout>
    <template #nav>
      <NavBar title="提现明细">
        <template #right>
          <text class="total">累计 {{ formatAmount(settledWithdraw) }} 金币</text>
        </template>
      </NavBar>
    </template>

    <view class="content">
      <SummaryCard :items="summaryItems" />

      <StateBlock v-if="loading && records.length === 0" state="loading" loading-text="加载提现明细..." />

      <view v-else-if="records.length > 0" class="records-list">
        <RecordCard
          v-for="item in records"
          :key="item.id"
          :icon="item.icon"
          :icon-bg="item.bgColor"
          :title="item.title"
          :desc="item.desc"
          :time="item.time"
        >
          <view class="record-status-wrap">
            <text class="record-amount">-{{ formatAmount(item.amount) }}</text>
            <text class="record-status" :class="item.status">{{ STATUS_TEXT[item.status] }}</text>
          </view>
        </RecordCard>
      </view>

      <StateBlock v-else state="empty" empty-icon="landmark" empty-text="暂无提现记录" />
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SummaryCard from '../components/ui/SummaryCard.vue'
import RecordCard from '../components/ui/RecordCard.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import walletService from '../services/walletService'
import { isLoggedIn } from '@/common/common'
import { toast } from '../composables/useToast'
import { formatDateTime } from '../common/time'

const router = useRouter()

const STATUS_TEXT = {
  success: '已到账',
  rejected: '已拒绝',
  pending: '处理中'
}

const records = ref([])
const balance = ref(0)
const loading = ref(false)

// 累计提现只统计「已到账」的单：被拒绝的申请不构成实际提现额，
// 若把申请额一并累加，用户会看到一个永远对不上余额的数字。
const settledWithdraw = computed(() =>
  records.value
    .filter((r) => r.status === 'success')
    .reduce((sum, r) => sum + Number(r.amount || 0), 0)
)

const summaryItems = computed(() => [
  { label: '累计提现', value: formatAmount(settledWithdraw.value), tone: '' },
  { label: '提现次数', value: `${records.value.length} 次`, tone: '' },
  { label: '可提现余额', value: formatAmount(balance.value), tone: 'primary' }
])

// 渠道映射：1 支付宝 / 2 微信 / 3 银行卡（icon 为 AppIcon 注册名）
const CHANNEL_META = {
  1: { icon: 'coins', title: '提现到支付宝', bgColor: 'linear-gradient(135deg, #1677ff, #4096ff)' },
  2: { icon: 'heart-filled', title: '提现到微信', bgColor: 'linear-gradient(135deg, #07c160, #10ad19)' },
  3: { icon: 'landmark', title: '提现到银行卡', bgColor: 'linear-gradient(135deg, #43e97b, #38f9d7)' }
}

const maskAccount = (acc) => {
  if (!acc) return ''
  if (acc.includes('@')) {
    const [name, domain] = acc.split('@')
    return `${name.slice(0, 1)}***@${domain}`
  }
  return acc.length > 4 ? `尾号${acc.slice(-4)}` : acc
}

// 提现记录 createTime 为秒级时间戳，统一归一后再格式化
const formatTime = (ts) => formatDateTime(ts)

// 提现单状态双口径兼容：后端 xn_withdraw 用数字（0 待审核 / 1 已通过 / 2 已拒绝），
// walletService.normalizeWithdraw 也可能回传 pending/approved/rejected 字符串。
// 只认字符串会导致「已通过」的单子显示成「处理中」，这里统一归一成三种展示态。
const normalizeStatus = (raw) => {
  if (typeof raw === 'number') {
    if (raw === 1 || raw === 3) return 'success'
    if (raw === 2) return 'rejected'
    return 'pending'
  }
  const value = String(raw ?? '').trim().toLowerCase()
  if (['1', 'approved', 'success', 'paid', 'finished', 'done'].includes(value)) return 'success'
  if (['2', 'rejected', 'refused', 'failed', 'fail'].includes(value)) return 'rejected'
  return 'pending'
}

const mapRecord = (r) => {
  const meta = CHANNEL_META[r.type] || { icon: 'banknote', title: '钱包提现', bgColor: 'linear-gradient(135deg, #fa709a, #fee140)' }
  return {
    id: r.id,
    icon: meta.icon,
    title: meta.title,
    desc: maskAccount(r.account) || '钱包提现',
    time: formatTime(r.createTime),
    amount: Number(r.amount || 0),
    status: normalizeStatus(r.status ?? r.isCheck ?? r.is_check),
    bgColor: meta.bgColor
  }
}

const formatAmount = (val) => Number(val || 0).toFixed(2)

const fetchRecords = async () => {
  loading.value = true
  try {
    const res = await walletService.getWithdrawRecords()
    const list = res.data || res || []
    records.value = (Array.isArray(list) ? list : []).map(mapRecord)
  } catch (err) {
    console.error('获取提现记录失败:', err)
  } finally {
    loading.value = false
  }
  try {
    const res = await walletService.getOverview()
    const data = res.data || res
    // getOverview 的 totalAssets 是总资产（含不可提现部分），这里展示的是「可提现」，
    // 优先取 balance；老接口没有 balance 时才退回总资产，避免把不可提现的钱算进去。
    balance.value = Number(data.balance ?? data.totalAssets ?? 0)
  } catch (err) {
    console.error('获取可提现余额失败:', err)
  }
}

onMounted(async () => {
  if (!isLoggedIn()) {
    toast.error('请先登录')
    router.replace('/login')
    return
  }
  await fetchRecords()
})

// 返回提现记录页时静默刷新；未登录时保持原跳转逻辑
const refreshOnShow = () => {
  if (isLoggedIn()) fetchRecords()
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
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.records-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.record-status-wrap {
  text-align: right;
  flex: none;
}

.record-amount {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  display: block;
}

.record-status {
  display: inline-block;
  margin-top: var(--space-2xs);
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-sm);
}

.record-status.success {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.record-status.rejected {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.record-status.pending {
  color: var(--color-warning);
  background: var(--color-warning-soft);
}

.total {
  font-size: var(--font-sm);
  font-weight: 600;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>
