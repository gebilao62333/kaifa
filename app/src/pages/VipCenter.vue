<template>
  <PageLayout>
    <template #nav>
      <NavBar title="VIP会员" />
    </template>

    <view class="content">
    <section class="vip-card">
      <view class="card-background">
        <view class="vip-level">{{ isVip ? 'VIP会员' : '普通用户' }}</view>
        <view class="expire-time">{{ expireTimeText }}</view>
      </view>
    </section>

    <!-- P2-10：VIP 订单记录入口（消费 /api/vip/orders 与 /api/vip/order/status） -->
    <ListRow
      class="orders-entry"
      label="我的 VIP 订单"
      icon="receipt"
      arrow
      clickable
      @click="openOrders"
    >
      <template #value>
        <text class="orders-entry-hint">查看开通记录与状态</text>
      </template>
    </ListRow>

    <SectionPanel title="套餐选择">
      <view class="package-list">
        <view 
          v-for="pkg in packages" 
          :key="pkg.id"
          :class="['package-item', { active: selectedPkgId === pkg.id }]"
          @click="selectPackage(pkg.id)"
        >
          <view class="pkg-top">
            <view class="pkg-icon"><AppIcon :name="pkgIconName(pkg.icon)" :size="40" /></view>
            <view class="pkg-info">
              <view class="pkg-level">{{ pkg.name }}</view>
              <view class="pkg-desc">{{ pkg.desc }}</view>
            </view>
            <view class="pkg-price-block">
              <view class="price">
                <text class="price-value">{{ currentPkgPrice(pkg) }}</text>
                <text class="price-unit">金币</text>
              </view>
              <view class="original" v-if="currentPkgOriginal(pkg)"><s>{{ currentPkgOriginal(pkg) }} 金币</s></view>
            </view>
          </view>
          <view class="duration-selector" @click.stop>
            <view 
              v-for="d in pkg.durations" 
              :key="d.months"
              :class="['duration-option', { active: selectedDurations[pkg.id] === d.months }]"
              @click="selectDuration(pkg.id, d.months)"
            >
              {{ d.label }}
            </view>
          </view>
          <view class="pkg-benefits">
            <view class="benefit-line" v-for="b in pkg.benefits" :key="b">{{ b }}</view>
          </view>
          <button class="pkg-buy-btn" :class="{ active: selectedPkgId === pkg.id }" @click.stop="buyPackage(pkg)">
            {{ isLoading && selectedPkgId === pkg.id ? '处理中…' : '立即开通' }}
          </button>
        </view>
      </view>
    </SectionPanel>

    <SectionPanel title="专属特权">
      <view class="privilege-grid">
        <view class="privilege-item" v-for="p in privileges" :key="p.id" @click="goPrivilege(p)">
          <AppIcon :name="p.icon" :size="32" :style="p.color ? { color: p.color } : null" />
          <text class="name">{{ p.name }}</text>
          <text class="vip-badge">VIP 专属</text>
        </view>
      </view>
    </SectionPanel>
    </view>

    <!-- P2-10：VIP 订单弹层；空态与加载失败都静默展示，不影响套餐/会员信息 -->
    <view class="orders-mask" v-if="showOrders" @click.self="showOrders = false">
      <view class="orders-sheet">
        <view class="orders-header">
          <text class="orders-title">我的 VIP 订单</text>
          <text class="orders-close" role="button" @click="showOrders = false">
            <AppIcon name="x" :size="20" />
          </text>
        </view>
        <StateBlock
          v-if="orders.length === 0"
          :state="ordersLoading ? 'loading' : 'empty'"
          loading-text="加载中…"
          empty-icon="receipt"
          empty-text="暂无 VIP 订单"
        />
        <view class="orders-list" v-else>
          <view class="order-item" v-for="order in orders" :key="order.orderNo">
            <view class="order-top">
              <text class="order-package">{{ order.packageName || 'VIP 会员' }}</text>
              <text class="order-status" :class="'status-' + order.status">{{ vipOrderStatusText(order.status) }}</text>
            </view>
            <view class="order-meta">
              <text>订单号 {{ order.orderNo }}</text>
              <text>{{ formatVipOrderTime(order.createTime) }}</text>
            </view>
            <view class="order-bottom">
              <text class="order-amount">{{ order.amount }} 金币</text>
              <text class="order-duration" v-if="order.duration">{{ order.duration }} 天</text>
              <text class="order-refresh" v-if="order.status === 0" @click.stop="refreshOrderStatus(order)">
                {{ refreshingOrderNo === order.orderNo ? '刷新中…' : '刷新状态' }}
              </text>
            </view>
          </view>
          <LoadMoreRow
            v-if="ordersHasMore || ordersLoading"
            :state="ordersLoading ? 'loading' : 'more'"
            @load-more="loadOrders(true)"
          />
        </view>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { useUserStore } from '../store/user-info'
import { toast } from '../composables/useToast'
import { confirm } from '../composables/useConfirm'
import { getVipPackages, getUserVipInfo, createVipOrder, completeVipOrder, getVipOrders, getVipOrderStatus } from '../services/vipService'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import ListRow from '../components/ui/ListRow.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import LoadMoreRow from '../components/ui/LoadMoreRow.vue'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const userStore = useUserStore()

const isVip = ref(false)
const vipExpireTime = ref(null)
const selectedPkgId = ref(null)
const selectedDurations = ref({})
const packages = ref([])
const isLoading = ref(false)

// P2-10：VIP 订单记录（后端 xn_vip_order.status：0待支付 1已支付 2已取消）
const VIP_ORDER_STATUS_TEXT = { 0: '待支付', 1: '已支付', 2: '已取消' }
const ORDERS_PAGE_SIZE = 10
const showOrders = ref(false)
const orders = ref([])
const ordersLoading = ref(false)
const ordersPage = ref(1)
const ordersTotal = ref(0)
const refreshingOrderNo = ref('')

// 用户体系二元化：特权不再有黄金/铂金/钻石分级，全部为 VIP 专属。
// ⚠️ 这里的 name 是导航文案，需与后端 utils/vipBenefits.js 的权益真源保持一致；
// icon/route 属于端侧展示信息，保留在前端。
const privileges = ref([
  { id: 1, name: '专属头像框', icon: 'crown', color: '#f59e0b', route: '/avatar-frame' },
  { id: 3, name: '隐身访问', icon: 'ghost', route: '/stealth-visit' },
  { id: 5, name: '优先匹配', icon: 'zap', route: '/priority-matching' },
  { id: 6, name: '装扮商城', icon: 'palette', route: '/skin-shop' },
])

// 后端下发的套餐 icon 可能是旧 emoji，统一翻译成 AppIcon 注册名
const PKG_ICON_MAP = { '🥇': 'medal', '🥈': 'medal', '🥉': 'medal', '💎': 'gem', '👑': 'crown', '⭐': 'star-filled' }
const pkgIconName = (icon) => PKG_ICON_MAP[icon] || icon || 'crown'

const expireTimeText = computed(() => {
  if (!isVip.value || !vipExpireTime.value || vipExpireTime.value === 0) {
    return '尚未开通VIP'
  }
  const date = new Date(vipExpireTime.value * 1000)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `到期时间：${year}-${month}-${day}`
})

const selectPackage = (pkgId) => {
  selectedPkgId.value = pkgId
}

const selectDuration = (pkgId, months) => {
  selectedDurations.value = { ...selectedDurations.value, [pkgId]: months }
}

const currentPkgPrice = (pkg) => {
  const months = selectedDurations.value[pkg.id] || pkg.durations[0].months
  const dur = pkg.durations.find(d => d.months === months)
  return dur ? dur.price : pkg.durations[0].price
}

const currentPkgOriginal = (pkg) => {
  const months = selectedDurations.value[pkg.id] || pkg.durations[0].months
  const dur = pkg.durations.find(d => d.months === months)
  return dur && dur.original ? dur.original : null
}

const buyPackage = (pkg) => {
  selectedPkgId.value = pkg.id
  buyVip()
}

const goPrivilege = (p) => {
  if (p.route) {
    router.push(p.route)
  }
}

// onShow 返回本页会重新拉套餐；若直接套默认热门套餐，会把用户刚选中的套餐/时长重置。
// 刷新前记住当前选择，刷新后该套餐仍存在就恢复，否则才回退默认。
const restoreSelection = (prevPkgId, prevDurations, fallbackId) => {
  const list = packages.value
  if (!list.length) return
  const keptPkg = list.find(p => p.id === prevPkgId)
  const hotPkg = list.find(p => p.hot)
  const fallbackPkg = fallbackId ? list.find(p => p.id === fallbackId) : null
  selectedPkgId.value = keptPkg ? keptPkg.id : (hotPkg ? hotPkg.id : (fallbackPkg ? fallbackPkg.id : list[0].id))
  list.forEach(pkg => {
    const prevMonths = prevDurations[pkg.id]
    const canKeep = prevMonths && pkg.durations.some(d => d.months === prevMonths)
    selectedDurations.value[pkg.id] = canKeep ? prevMonths : pkg.durations[0].months
  })
}

const loadVipPackages = async () => {
  // 快照当前选择：本函数会被 onShow 反复调用，刷新不能重置用户选择
  const prevPkgId = selectedPkgId.value
  const prevDurations = { ...selectedDurations.value }
  // 默认套餐与后端初始化数据一致（VIP月卡/季卡/年卡/永久）。
  // 权益文案现已由后端 utils/vipBenefits.js 随套餐下发，此处仅为「后端未下发」时的兜底，
  // 不要在 short-term 改动里往这个数组加新权益——改文案请改后端。
  const defaultBenefits = ['专属头像框', '隐身访问', '优先匹配', '装扮商城']
  const defaultPackages = [
    {
      id: 1,
      name: 'VIP月卡',
      icon: 'medal',
      desc: '30天VIP体验',
      benefits: defaultBenefits,
      durations: [{ label: '30天', months: 1, price: '18', original: '30' }]
    },
    {
      id: 2,
      name: 'VIP季卡',
      icon: 'gem',
      desc: '90天 · 更划算',
      benefits: defaultBenefits,
      durations: [{ label: '90天', months: 1, price: '48', original: '90' }]
    },
    {
      id: 3,
      name: 'VIP年卡',
      icon: 'crown',
      desc: '365天 · 热门精选',
      hot: true,
      benefits: defaultBenefits,
      durations: [{ label: '365天', months: 1, price: '128', original: '360' }]
    },
    {
      id: 4,
      name: 'VIP永久',
      icon: 'star-filled',
      desc: '一次开通 · 长期有效',
      benefits: defaultBenefits,
      durations: [{ label: '3650天', months: 1, price: '298', original: null }]
    }
  ]
  try {
    // 价格/时长/description/benefits 均由后端下发（前者管理端维护，后者取自 utils/vipBenefits.js）；
    // icon 为纯展示资源，库表无对应列，缺失时按套餐名回退到内置文案。
    const metaByName = {}
    defaultPackages.forEach(p => { metaByName[p.name] = p })
    // request() 返回完整响应 { code, data }，套餐数组在 data 中；此前虽然解了一层 list，
    // 但 data 仍是响应壳，list 恒为空并静默回退到下面的硬编码套餐。
    const res = await getVipPackages()
    const data = res && res.data !== undefined ? res.data : res
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.list) ? data.list : [])
    packages.value = list.map(pkg => {
      const meta = metaByName[pkg.name] || {}
      return {
        ...pkg,
        icon: pkg.icon || meta.icon || 'crown',
        // description 来自管理端维护的 xn_vip_package.description，pkg.desc 兼容旧接口字段
        desc: pkg.description || pkg.desc || meta.desc || `${pkg.duration}天VIP权益`,
        benefits: pkg.benefits || meta.benefits || defaultBenefits,
        durations: (pkg.durations && pkg.durations.length)
          ? pkg.durations
          : [{ label: `${pkg.duration}天`, months: 1, price: String(pkg.price), original: pkg.original ? String(pkg.original) : null }]
      }
    })
    if (packages.value.length === 0) {
      packages.value = defaultPackages
    }
    // 默认回退套餐沿用热门套餐优先，避免首次加载失败时行为变化
    restoreSelection(prevPkgId, prevDurations, 3)
  } catch (error) {
    console.error('获取VIP套餐失败:', error)
    packages.value = defaultPackages
    restoreSelection(prevPkgId, prevDurations, 3)
  }
}

const loadUserVipInfo = async () => {
  if (!userStore.isLogin) {
    isVip.value = false
    vipExpireTime.value = null
    return
  }

  try {
    // request() 返回完整响应，会员信息在 data 中；此前取响应壳导致身份/到期时间恒 undefined。
    const res = await getUserVipInfo()
    const data = (res && res.data) || res || {}
    isVip.value = !!data.isVip
    vipExpireTime.value = data.expireTime
  } catch (error) {
    console.error('获取VIP信息失败:', error)
    isVip.value = userStore.isVip
    vipExpireTime.value = null
  }
}

const vipOrderStatusText = (status) => {
  // Number(null) === 0 会被误映射成「待支付」，先判空再转换
  if (status === null || status === undefined || status === '') return '未知状态'
  return VIP_ORDER_STATUS_TEXT[Number(status)] || '未知状态'
}

const formatVipOrderTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const ordersHasMore = computed(() => orders.value.length < ordersTotal.value)

// 订单列表失败静默：只在弹层回落空态，不影响套餐/会员信息
const loadOrders = async (more = false) => {
  if (ordersLoading.value) return
  const page = more ? ordersPage.value + 1 : 1
  ordersLoading.value = true
  try {
    const res = await getVipOrders({ page, pageSize: ORDERS_PAGE_SIZE })
    const data = ((res && res.data !== undefined) ? res.data : res) || {}
    const list = Array.isArray(data) ? data : (Array.isArray(data.list) ? data.list : [])
    orders.value = more ? orders.value.concat(list) : list
    ordersTotal.value = Number(data.total) || orders.value.length
    ordersPage.value = page
  } catch (error) {
    console.error('获取VIP订单失败:', error)
    if (!more) {
      orders.value = []
      ordersTotal.value = 0
    }
  } finally {
    ordersLoading.value = false
  }
}

const openOrders = () => {
  if (!userStore.isLogin) {
    toast.error('请先登录')
    return
  }
  showOrders.value = true
  orders.value = []
  ordersTotal.value = 0
  ordersPage.value = 1
  loadOrders()
}

// 待支付订单支持主动查一次状态；支付成功后同步会员信息与本地资料
const refreshOrderStatus = async (order) => {
  if (!order || !order.orderNo || refreshingOrderNo.value) return
  refreshingOrderNo.value = order.orderNo
  try {
    const res = await getVipOrderStatus(order.orderNo)
    const data = ((res && res.data !== undefined) ? res.data : res) || {}
    const target = orders.value.find(o => o.orderNo === order.orderNo)
    if (target) {
      if (data.status !== undefined && data.status !== null) target.status = Number(data.status)
      if (data.payTime !== undefined) target.payTime = data.payTime
      if (data.amount !== undefined && data.amount !== null) target.amount = data.amount
    }
    if (Number(data.status) === 1) {
      toast.success('订单已支付，VIP 已开通')
      await loadUserVipInfo()
      if (userStore.fetchUserInfo) await userStore.fetchUserInfo()
    }
  } catch (error) {
    console.error('刷新VIP订单状态失败:', error)
    toast.error(error.message || '刷新订单状态失败')
  } finally {
    refreshingOrderNo.value = ''
  }
}

const buyVip = async () => {
  if (!selectedPkgId.value || isLoading.value) return

  const pkg = packages.value.find(p => p.id === selectedPkgId.value)
  const months = selectedDurations.value[pkg?.id] || 1
  const dur = pkg?.durations.find(d => d.months === months)
  const price = Number(dur?.price || 0)
  // 这里保留了余额预判：createVipOrder 会先落一条 status=0 的待支付单，
  // 若交给服务端在 completeVipOrder 里因余额不足失败，每次尝试都会留一条垃圾订单。
  // 前提是余额已在 onMounted/onShow 用服务端数据刷新过，否则旧快照会误挡。
  if (price > 0 && userStore.balance < price) {
    toast.error('金币不足，请先充值')
    router.push('/recharge')
    return
  }

  // 扣费前二次确认：点击套餐即扣币属于不可逆操作，确认必须放在 createVipOrder 之前，
  // 否则取消也会残留一条 status=0 的待支付单
  if (price > 0) {
    const ok = await confirm({
      title: '确认开通 VIP',
      content: `${pkg?.name || 'VIP'} · ${months} 个月\n应付 ${price} 金币\n当前余额 ${userStore.balance}，支付后 ${userStore.balance - price}`,
      confirmText: `确认支付 ${price} 金币`
    })
    if (!ok) return
  }

  isLoading.value = true

  try {
    // request() 返回完整响应，订单号在 data.orderNo；此前 order.orderNo 恒 undefined，
    // 会在 complete 时被后端 400「订单号不能为空」，VIP 开通 100% 失败。
    const res = await createVipOrder(selectedPkgId.value)
    const order = (res && res.data) || res || {}
    if (import.meta.env.DEV) console.log('创建订单成功:', order)

    await completeVipOrder(order.orderNo)
    if (import.meta.env.DEV) console.log('VIP开通成功')

    await loadUserVipInfo()
    // 服务端已完成扣币，刷新本地余额
    await userStore.fetchUserInfo()

    toast.success(`开通成功，${order.packageName || (pkg ? pkg.name : '')}`)
    router.back()
  } catch (error) {
    console.error('开通VIP失败:', error)
    if (String(error.message).includes('余额不足')) {
      toast.error('金币不足，请先充值')
      router.push('/recharge')
      return
    }
    toast.error(error.message || '开通失败，请稍后重试')
  } finally {
    isLoading.value = false
  }
}

// 余额是本地持久化快照，可能已过期（换设备登录、在别处充值）。进入/返回本页都先同步一次，
// 否则 buyVip 的余额预判会用旧值挡住真实可支付的购买。
const refreshBalance = async () => {
  if (!userStore.fetchUserInfo) return
  try {
    await userStore.fetchUserInfo()
  } catch (err) {
    // 刷新失败沿用本地快照，不阻断购买流程
  }
}

// 从充值页返回时余额可能已补足，静默刷新套餐、余额与当前 VIP 身份/到期时间
const refreshOnShow = () => {
  loadVipPackages()
  loadUserVipInfo()
  refreshBalance()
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

onMounted(() => {
  loadVipPackages()
  loadUserVipInfo()
  refreshBalance()
})
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.vip-card {
  background: var(--gradient-gold);
  border-radius: var(--card-radius, 12px);
  overflow: hidden;
}

.card-background {
  /* 固定 50px 高：纵向留白收到 8px，标题与到期时间两行居中 */
  padding: 8px var(--space-lg);
  text-align: center;
  color: #fff;
  width: 100%;
  height: 50px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.vip-level {
  font-size: 26px;
  font-weight: 700;
  margin-bottom: var(--space-2xs);
}

.expire-time {
  font-size: var(--font-sm);
  opacity: 0.9;
}

.privilege-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: var(--space-md) 0;
}

.privilege-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  color: var(--color-warning);
  cursor: pointer;
}

.privilege-item .name {
  font-size: var(--font-xs);
  color: var(--text-secondary);
}

.vip-badge {
  font-size: var(--font-xs);
  font-weight: 600;
  padding: 2px var(--space-xs);
  border-radius: var(--radius-sm);
  line-height: 1.5;
  background: var(--gradient-gold);
  color: #7a5a00;
}

.package-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.package-item {
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
  /* 四边内边距统一收到 8px */
  padding: 8px;
  border: 2px solid transparent;
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard),
    background-color var(--duration-base) var(--ease-standard),
    box-shadow var(--duration-base) var(--ease-standard);
}

.package-item.active {
  border-color: var(--color-gold);
  background: rgba(255, 215, 0, 0.08);
}

.pkg-top {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.pkg-icon {
  flex: none;
  display: flex;
  align-items: center;
  color: var(--color-warning);
}

.pkg-info {
  flex: 1;
  min-width: 0;
}

.pkg-level {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 2px;
}

.pkg-desc {
  font-size: var(--font-sm);
  color: var(--text-muted);
  line-height: 1.4;
}

.pkg-price-block {
  text-align: right;
  flex: none;
}

.package-item .price {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 2px;
}

.price-value {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-price);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.price-unit {
  font-size: var(--font-xs);
  color: var(--color-price);
}

.package-item .original {
  font-size: var(--font-xs);
  color: var(--text-hint);
  margin-top: 2px;
}

.duration-selector {
  display: flex;
  gap: var(--space-xs);
  margin-bottom: var(--space-sm);
}

.duration-option {
  flex: 1;
  font-size: var(--font-sm);
  font-weight: 500;
  /* 固定 30px 高：纵向留白收到 7px，配合 14px 行高与 1px 描边正好占满 */
  height: 30px;
  padding: 7px 0;
  border-radius: var(--radius-sm);
  background: var(--surface, #fff);
  color: var(--text-secondary);
  border: 1px solid var(--border);
  cursor: pointer;
  text-align: center;
  transition: background var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard);
}

.duration-option.active {
  background: var(--gradient-gold);
  color: #fff;
  border-color: transparent;
  font-weight: 600;
}

.pkg-benefits {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin-bottom: var(--space-sm);
}

.benefit-line {
  font-size: var(--font-xs);
  color: var(--text-secondary);
  padding: var(--space-2xs) var(--space-sm);
  background: var(--surface, #fff);
  border-radius: var(--radius-pill);
  line-height: 1.4;
}

.package-item.active .benefit-line {
  background: rgba(255, 215, 0, 0.14);
  color: #8c5a00;
}

.pkg-buy-btn {
  width: 100%;
  /* 开通按钮固定 30px 高 */
  height: 30px;
  border: none;
  border-radius: var(--radius-pill);
  /* 与 13px 档动作按钮同视觉（0.8 缩放后同为 10.4px） */
  font-size: calc(var(--font-sm) * var(--ui-scale));
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  transition: background var(--duration-base) var(--ease-standard);
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-hint);
}

/* 只有选中的套餐按钮才是可点的主行动，未选中保持禁用灰底 */
.pkg-buy-btn.active {
  background: var(--gradient-gold);
  color: #fff;
  box-shadow: 0 4px 12px rgba(255, 140, 0, 0.24);
}

.pkg-buy-btn.active:active {
  opacity: 0.7;
}

/* 我的 VIP 订单行固定 50px 高：纵向留白收到 7px，避免两行文字溢出 */
.list-row.orders-entry {
  height: 50px;
  padding-top: 7px;
  padding-bottom: 7px;
}

.orders-entry-hint {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.orders-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-overlay, 1000);
  padding: var(--space-lg);
}

.orders-sheet {
  width: 100%;
  max-width: 420px;
  max-height: 80vh;
  overflow-y: auto;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg);
  padding: var(--space-lg);
  animation: modal-pop 0.25s ease;
  -webkit-overflow-scrolling: touch;
}

@keyframes modal-pop {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.orders-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-md);
}

.orders-title {
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
}

.orders-close {
  display: flex;
  align-items: center;
  color: var(--text-muted);
  cursor: pointer;
}

.orders-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.order-item {
  padding: var(--space-sm) var(--space-md);
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
}

.order-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  margin-bottom: var(--space-xs);
}

.order-package {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.order-status {
  flex: none;
  font-size: var(--font-xs);
  font-weight: 600;
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.order-status.status-0 {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.order-status.status-1 {
  background: var(--color-success-soft);
  color: var(--color-success);
}

.order-status.status-2 {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.order-meta {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  margin-bottom: var(--space-xs);
  font-size: var(--font-xs);
  color: var(--text-muted);
  word-break: break-all;
}

.order-bottom {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.order-amount {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--color-price);
}

.order-duration {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.order-refresh {
  margin-left: auto;
  font-size: var(--font-xs);
  color: var(--color-primary);
  cursor: pointer;
}
/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */

/* 320 窄屏：右侧说明文字会把「我的 VIP 订单」挤成省略号，窄屏隐藏说明保留完整标题 */
@media (max-width: 359px) {
  .orders-entry-hint {
    display: none;
  }
}
</style>