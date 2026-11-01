<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的钱包" />
    </template>

    <view class="content">
      <!-- 资产卡：主色渐变，点击看构成 -->
      <section class="balance-card" role="button" @click="showBreakdown = true">
        <view class="balance-header">
          <text class="balance-label">
            总资产
            <text v-if="userInfo.vip" class="vip-badge">VIP</text>
          </text>
          <text class="asset-detail">查看构成 ›</text>
        </view>
        <view class="balance-main">
          <AppIcon name="coins" :size="40" class="coin-icon" />
          <view class="balance-info">
            <view class="balance-row">
              <text class="balance-num">{{ formatBalance(totalAssets) }}</text>
              <text class="balance-unit">金币</text>
            </view>
            <text class="balance-hint">≈ ¥{{ formatBalance(totalAssetsFiat) }}</text>
          </view>
        </view>
      </section>

      <view class="quick-actions">
        <view class="action-btn" role="button" @click="goRecharge">
          <AppIcon name="gem" :size="22" class="action-icon" />
          <text class="action-text">充值</text>
        </view>
        <view class="action-btn" role="button" @click="goWithdraw">
          <AppIcon name="banknote" :size="22" class="action-icon" />
          <text class="action-text">提现</text>
        </view>
      </view>

      <SectionPanel title="今日概览">
        <view class="stats-grid">
          <view class="stat-card income" role="button" @click="goIncomeRecords">
            <view class="stat-header">
              <AppIcon name="trending-up" :size="18" class="stat-icon income" />
              <text class="stat-label">今日收入</text>
            </view>
            <text class="stat-value income">+{{ formatBalance(todayIncome) }}</text>
          </view>
          <view class="stat-card expense" role="button" @click="goExpenseRecords">
            <view class="stat-header">
              <AppIcon name="trending-down" :size="18" class="stat-icon expense" />
              <text class="stat-label">今日支出</text>
            </view>
            <text class="stat-value expense">-{{ formatBalance(todayExpense) }}</text>
          </view>
          <view class="stat-card" role="button" @click="goWithdrawRecords">
            <view class="stat-header">
              <AppIcon name="credit-card" :size="18" class="stat-icon" />
              <text class="stat-label">累计提现</text>
            </view>
            <text class="stat-value">{{ formatBalance(totalWithdraw) }}</text>
          </view>
          <view class="stat-card" role="button" @click="goIncomeRecords">
            <view class="stat-header">
              <AppIcon name="banknote" :size="18" class="stat-icon income" />
              <text class="stat-label">累计收入</text>
            </view>
            <text class="stat-value income">+{{ formatBalance(grossIncome) }}</text>
          </view>
        </view>
      </SectionPanel>

      <!-- P2-10：支出总览卡片/入口（walletService.getExpenseOverview） -->
      <section class="expense-overview-card" role="button" @click="showExpenseOverview = true">
        <view class="expense-overview-header">
          <text class="expense-overview-title">
            <AppIcon name="trending-down" :size="15" class="title-icon" /> 支出总览
          </text>
          <text class="expense-overview-more">查看详情 ›</text>
        </view>
        <view class="expense-overview-body">
          <view class="expense-overview-item">
            <text class="expense-overview-label">支出总额</text>
            <text class="expense-overview-value">{{ formatBalance(expenseOverview.totalExpense) }} 金币</text>
          </view>
          <view class="expense-overview-item">
            <text class="expense-overview-label">今日支出</text>
            <text class="expense-overview-value expense">{{ formatBalance(expenseOverview.todayExpense) }} 金币</text>
          </view>
        </view>
      </section>

      <ListCard title="交易记录">
        <ListRow label="收入记录" icon="trending-up" arrow clickable @click="goIncomeRecords" />
        <ListRow label="支出记录" icon="trending-down" danger arrow clickable @click="goExpenseRecords" />
        <ListRow label="提现记录" icon="credit-card" arrow clickable @click="goWithdrawRecords" />
      </ListCard>
    </view>

    <BreakdownSheet
      :visible="showBreakdown"
      title="收入来源构成"
      total-label="收入合计"
      :total="`${formatBalance(grossIncome)} 金币`"
      :items="assetSources"
      @close="showBreakdown = false"
    />

    <BreakdownSheet
      :visible="showExpenseOverview"
      title="支出总览"
      total-label="支出总额"
      :total="`${formatBalance(expenseOverview.totalExpense)} 金币`"
      :items="expenseBreakdown"
      @close="showExpenseOverview = false"
    />
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import ListCard from '../components/ui/ListCard.vue'
import ListRow from '../components/ui/ListRow.vue'
import BreakdownSheet from '../components/ui/BreakdownSheet.vue'
import AppIcon from '@/components/AppIcon.vue'
import walletService from '../services/walletService'
import { convertToFiat } from '../utils/currency'
import { isLoggedIn } from '@/common/common'
import { toast } from '../composables/useToast'

const router = useRouter()

const totalAssets = ref(0)
const grossIncome = ref(0)
const todayIncome = ref(0)
const todayExpense = ref(0)
const totalWithdraw = ref(0)
const assetSources = ref([])
const userInfo = ref({ vip: false })

const showBreakdown = ref(false)
const showExpenseOverview = ref(false)
// 金币→元统一走 utils/currency（1 元 = 10 金币），避免页面各自写死 /10
const totalAssetsFiat = computed(() => convertToFiat(totalAssets.value))
// 支出总览单独取数：失败时保留 0，不影响总资产/收入等主数据
const expenseOverview = ref({ totalExpense: 0, todayExpense: 0 })

// 与收入构成同风格：两项按占比展示（今日 / 往期）
const expenseBreakdown = computed(() => {
  const total = Number(expenseOverview.value.totalExpense) || 0
  const today = Number(expenseOverview.value.todayExpense) || 0
  const todayPercent = total > 0 ? Math.min(100, Math.round((today / total) * 100)) : 0
  return [
    { name: '今日支出', icon: 'calendar', amount: formatBalance(today), percent: todayPercent, bgColor: 'var(--color-danger-soft)' },
    { name: '往期支出', icon: 'receipt', amount: formatBalance(Math.max(0, total - today)), percent: total > 0 ? 100 - todayPercent : 0, bgColor: 'var(--bg-primary-soft)' }
  ]
})

const fetchWallet = async () => {
  try {
    const res = await walletService.getOverview()
    const data = res.data || res
    totalAssets.value = data.totalAssets || 0
    grossIncome.value = data.grossIncome || 0
    todayIncome.value = data.todayIncome || 0
    todayExpense.value = data.todayExpense || 0
    totalWithdraw.value = data.totalWithdraw || 0
  } catch (err) {
    console.error('获取钱包总览失败:', err)
  }
  try {
    const res = await walletService.getIncomeBreakdown()
    const data = res.data || res
    assetSources.value = data.list || []
  } catch (err) {
    console.error('获取收入构成失败:', err)
  }
  // P2-10：支出总览失败静默，不能影响上面已渲染的主数据
  try {
    const res = await walletService.getExpenseOverview()
    const data = res.data || res
    expenseOverview.value = {
      totalExpense: data.totalExpense || 0,
      todayExpense: data.todayExpense || 0
    }
  } catch (err) {
    console.error('获取支出总览失败:', err)
  }
}

onMounted(async () => {
  if (!isLoggedIn()) {
    toast.error('请先登录')
    router.replace('/login')
    return
  }
  await fetchWallet()
})

// 返回钱包页（充值/提现后）静默刷新余额，未登录时保持原跳转逻辑
const refreshOnShow = () => {
  if (isLoggedIn()) fetchWallet()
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

const formatBalance = (balance) => Number(balance || 0).toFixed(2)

const goRecharge = () => router.push('/recharge')
const goWithdraw = () => router.push('/withdraw')
const goIncomeRecords = () => router.push('/income-records')
const goExpenseRecords = () => router.push('/expense-records')
const goWithdrawRecords = () => router.push('/withdraw-records')
</script>

<style scoped>
/* 钱包页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

/* 本页「交易记录」卡片的标题行与列表行内边距统一为 8px（仅作用于钱包页） */
.list-card :deep(.list-card-head) {
  padding: 8px;
}

.list-card :deep(.list-row) {
  padding: 8px;
}

.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--page-gutter) 0;
}

.balance-card {
  background: var(--gradient-primary);
  border-radius: var(--card-radius, 12px);
  padding: 8px;
  box-shadow: var(--shadow-primary-btn);
  cursor: pointer;
}

.balance-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-md);
}

.balance-label {
  font-size: var(--font-base);
  color: rgba(255, 255, 255, 0.85);
}

.asset-detail {
  font-size: var(--font-xs);
  color: #fff;
  background: rgba(255, 255, 255, 0.18);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
  cursor: pointer;
}

.vip-badge {
  background: var(--gradient-gold);
  color: #fff;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
  font-weight: 700;
  margin-left: var(--space-2xs);
}

.balance-main {
  display: flex;
  align-items: center;
  gap: var(--space-md);
}

.coin-icon {
  color: #fff;
  flex: none;
}

.balance-info {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  min-width: 0;
}

.balance-row {
  display: flex;
  align-items: baseline;
  gap: var(--space-xs);
}

.balance-num {
  font-size: 34px;
  font-weight: 700;
  color: #fff;
  font-variant-numeric: tabular-nums;
}

.balance-unit {
  font-size: var(--font-base);
  color: rgba(255, 255, 255, 0.75);
}

.balance-hint {
  font-size: var(--font-sm);
  color: rgba(255, 255, 255, 0.65);
}

.quick-actions {
  display: flex;
  gap: var(--space-sm);
}

.action-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  padding: 8px;
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  cursor: pointer;
  transition: transform var(--duration-fast) var(--ease-standard);
}

.action-btn:active {
  transform: scale(0.97);
}

.action-icon {
  color: var(--color-primary);
}

.action-text {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-sm);
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-md);
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.stat-card:active {
  transform: scale(0.97);
}

.stat-card.income {
  background: var(--color-success-soft);
}

.stat-card.expense {
  background: var(--color-danger-soft);
}

.stat-header {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.stat-icon {
  color: var(--text-secondary);
}

.stat-icon.income {
  color: var(--color-success);
}

.stat-icon.expense {
  color: var(--color-danger);
}

.stat-label {
  font-size: var(--font-sm);
  color: var(--text-secondary);
}

.stat-value {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.stat-value.income {
  color: var(--color-success);
}

.stat-value.expense {
  color: var(--color-danger);
}

/* P2-10：支出总览卡片（与收入构成弹窗同风格） */
.expense-overview-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: 8px;
  border: 1px solid var(--border);
  cursor: pointer;
}

.expense-overview-card:active {
  transform: scale(0.97);
}

.expense-overview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-sm);
}

.expense-overview-title {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
}

.title-icon {
  color: var(--color-danger);
}

.expense-overview-more {
  font-size: var(--font-xs);
  color: var(--color-primary);
}

.expense-overview-body {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-sm);
}

.expense-overview-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  padding: var(--space-sm);
  background: var(--color-danger-soft);
  border-radius: var(--radius-md);
}

.expense-overview-label {
  font-size: var(--font-xs);
  color: var(--text-secondary);
}

.expense-overview-value {
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.expense-overview-value.expense {
  color: var(--color-danger);
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
</style>
