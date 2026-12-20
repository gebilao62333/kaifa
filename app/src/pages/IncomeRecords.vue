<template>
  <PageLayout>
    <template #nav>
      <NavBar title="收入明细">
        <template #right>
          <text class="total">今日 +{{ formatAmount(todayIncome) }} 金币</text>
        </template>
      </NavBar>
    </template>

    <view class="content">
      <SummaryCard :items="summaryItems" />

      <StateBlock
        v-if="loading && records.length === 0"
        state="loading"
        loading-text="加载收入明细..."
      />

      <template v-else>
        <view v-if="records.length > 0" class="records-list">
          <RecordCard
            v-for="(item, idx) in records"
            :key="idx"
            :icon="item.icon"
            :icon-bg="item.bgColor"
            :title="item.title"
            :desc="item.desc"
            :time="item.time"
          >
            <text class="record-amount income">+{{ formatAmount(item.amount) }} 金币</text>
          </RecordCard>
        </view>

        <StateBlock v-else state="empty" empty-icon="coins" empty-text="暂无收入记录" />

        <LoadMoreRow v-if="records.length > 0" :state="loadState" @load-more="loadMore" />
      </template>
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onReachBottom, onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SummaryCard from '../components/ui/SummaryCard.vue'
import RecordCard from '../components/ui/RecordCard.vue'
import LoadMoreRow from '../components/ui/LoadMoreRow.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import walletService from '../services/walletService'
import { isLoggedIn } from '@/common/common'
import { toast } from '../composables/useToast'

const router = useRouter()

// P2-5：明细改为 page/pageSize 分页 + 触底加载，避免历史记录多时只看到最近 50 条
const PAGE_SIZE = 20

const records = ref([])
const totalIncome = ref(0)
const todayIncome = ref(0)
const totalCount = ref(0)
const currentPage = ref(1)
const hasMore = ref(false)
const loading = ref(false)
const loadingMore = ref(false)

const formatAmount = (val) => Number(val || 0).toFixed(2)

const summaryItems = computed(() => [
  { label: '收入总额', value: `+${formatAmount(totalIncome.value)} 金币`, tone: 'income' },
  { label: '收入笔数', value: `${totalCount.value} 笔`, tone: '' }
])

const loadState = computed(() => {
  if (loadingMore.value) return 'loading'
  return hasMore.value ? 'more' : 'done'
})

// 汇总数字取钱包总览（累计收入/今日收入），不能用当前页记录累加，否则翻页前后会跳变
const loadOverview = async () => {
  try {
    const res = await walletService.getOverview()
    const data = res.data || res || {}
    totalIncome.value = Number(data.grossIncome) || 0
    todayIncome.value = Number(data.todayIncome) || 0
  } catch (err) {
    console.error('获取收入汇总失败:', err)
  }
}

const loadPage = async (reset = false) => {
  const targetPage = reset ? 1 : currentPage.value
  if (reset) {
    if (loading.value) return
    loading.value = true
  } else {
    if (loadingMore.value || !hasMore.value) return
    loadingMore.value = true
  }
  try {
    const res = await walletService.getIncomeRecords({ page: targetPage, pageSize: PAGE_SIZE })
    const data = res.data || res || {}
    const list = Array.isArray(data.list) ? data.list : []
    records.value = reset ? list : records.value.concat(list)
    const total = Number(data.total)
    totalCount.value = Number.isFinite(total) ? total : records.value.length
    hasMore.value = Number.isFinite(total) ? records.value.length < total : list.length >= PAGE_SIZE
    currentPage.value = targetPage + 1
  } catch (err) {
    console.error('获取收入明细失败:', err)
    if (reset) toast.error(err && err.message ? err.message : '加载收入明细失败')
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

const loadMore = () => {
  loadPage()
}

onMounted(async () => {
  if (!isLoggedIn()) {
    toast.error('请先登录')
    router.replace('/login')
    return
  }
  // 汇总与第一页并行；汇总失败不影响明细展示
  await Promise.all([loadOverview(), loadPage(true)])
})

// 返回收入明细页时静默刷新；未登录时保持原跳转逻辑
const refreshOnShow = () => {
  if (!isLoggedIn()) return
  loadOverview()
  loadPage(true)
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

// H5/App 触底加载；同时保留「加载更多」按钮兜底
onReachBottom(() => {
  loadMore()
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

.record-amount {
  font-size: var(--font-xl);
  font-weight: 700;
  flex: none;
  white-space: nowrap;
}

.record-amount.income {
  color: var(--color-success);
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */

/* 320 窄屏：导航右侧「今日 +xx 金币」会与居中标题叠在一起，窄屏隐藏 */
@media (max-width: 359px) {
  .total {
    display: none;
  }
}
</style>
