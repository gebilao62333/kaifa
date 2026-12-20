<template>
  <PageLayout>
    <template #nav>
      <NavBar title="充值中心" />
    </template>

    <view class="content">
      <section class="balance-card">
        <view class="label">我的钱包</view>
        <view class="amount">{{ formatAmount(balance) }}</view>
        <view class="unit">金币</view>
      </section>

      <SectionPanel title="充值金额">
        <view class="amount-grid">
          <view
            v-for="item in options"
            :key="item.id"
            class="amount-item"
            :class="{ active: selectedId === item.id }"
            role="button"
            @click="selectOption(item)"
          >
            <template v-if="item.custom">
              <view class="amount">其他金额</view>
              <view class="price">自定义金额</view>
            </template>
            <template v-else>
              <view class="amount">{{ item.coins }} 金币</view>
              <view class="price">¥{{ item.price }}</view>
            </template>
            <view v-if="item.tag" class="tag">{{ item.tag }}</view>
            <view v-if="item.bonus" class="bonus">赠 {{ item.bonus }} 金币</view>
          </view>
        </view>
      </SectionPanel>

      <section class="custom-amount-card" v-if="selectedId === CUSTOM_PACKAGE_ID">
        <view class="custom-amount-row">
          <text class="custom-label">充值金额</text>
          <view class="custom-input-wrap">
            <text class="custom-prefix">¥</text>
            <input
              type="digit"
              class="custom-input"
              v-model.number="customAmount"
              placeholder="请输入金额"
              maxlength="9"
            />
          </view>
        </view>
        <view class="custom-hint">1 元 = {{ exchangeRate }} 金币，按输入金额实时换算，无赠币</view>
      </section>

      <SectionPanel title="支付方式">
        <view class="payment-methods">
          <view
            v-for="method in payMethodsList"
            :key="method.id"
            class="payment-item"
            :class="{ active: payMethod === method.id, disabled: method.disabled }"
            role="button"
            @click="selectMethod(method)"
          >
            <text class="pay-icon" :style="{ background: method.bg }">{{ method.icon }}</text>
            <view class="pay-info">
              <text class="pay-name">{{ method.name }}</text>
              <text class="pay-desc">{{ method.desc }}</text>
            </view>
            <text class="radio" :class="{ checked: payMethod === method.id }"></text>
          </view>
        </view>
      </SectionPanel>
    </view>

    <view class="bottom-bar">
      <view class="total">
        <text class="label">支付金额</text>
        <text class="price">¥{{ selectedPrice }}</text>
        <text class="note" v-if="selectedBonus">（含赠币 {{ selectedBonus }}）</text>
      </view>
      <button class="recharge-btn" :disabled="submitting" @click="doRecharge">
        {{ submitting ? '处理中...' : '立即支付' }}
      </button>
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { getRechargeMethods } from '../common/payMethods'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import { toast } from '../composables/useToast'
import payService from '../services/payService'
import { EXCHANGE_RATE } from '../utils/currency'

const router = useRouter()
// 换算比例以 utils/currency 为准，文案与后端同一口径
const exchangeRate = EXCHANGE_RATE

const balance = ref(0)
const options = ref([])
const selectedId = ref(3)
const payMethod = ref('wechat')
const submitting = ref(false)
// packageId=0 与后端「不指定套餐」约定一一对应：自定义金额充值，必传 amount（元）
const CUSTOM_PACKAGE_ID = 0
const customAmount = ref('')
// 支付方式开关：后台关闭后隐藏对应入口（卡密充值始终保留）
const paymentSettings = ref({ alipayEnabled: true, wechatPayEnabled: true })
const loadingBalance = ref(false)
// 是否成功拿到过服务端余额：拿到过之后刷新失败就保留当前值，
// 不能用 localStorage 的旧兜底值覆盖（会让用户看到过期余额）
const hasServerBalance = ref(false)

const loadBalance = async () => {
  loadingBalance.value = true
  try {
    const res = await payService.getWalletBalance()
    balance.value = res.data?.balance || res.balance || 0
    hasServerBalance.value = true
  } catch (err) {
    console.error('加载余额失败:', err)
    // 本地兜底只服务「首次加载且从未拿到服务端余额」的场景
    if (hasServerBalance.value) return
    try {
      const saved = localStorage.getItem('userInfo')
      if (saved) {
        const data = JSON.parse(saved)
        balance.value = data.balance || 0
      }
    } catch {}
  } finally {
    loadingBalance.value = false
  }
}

// 「其他金额」选项固定追加在套餐列表末尾，id=0 对应后端「不指定套餐」参数
const CUSTOM_OPTION = { id: CUSTOM_PACKAGE_ID, custom: true, coins: '', price: '', tag: '', bonus: '' }
const FALLBACK_OPTIONS = [
  { id: 1, coins: '60', price: '6', tag: '', bonus: '' },
  { id: 2, coins: '180', price: '18', tag: '', bonus: '10' },
  { id: 3, coins: '300', price: '30', tag: '', bonus: '30' },
  { id: 4, coins: '680', price: '68', tag: '', bonus: '80' },
  { id: 5, coins: '1280', price: '128', tag: '', bonus: '200' },
  { id: 6, coins: '3280', price: '328', tag: '', bonus: '500' }
]

const loadPackages = async () => {
  try {
    const res = await payService.getPackages()
    const list = res.data || res || []
    options.value = list.length > 0
      ? list.map((item, idx) => ({
        id: item.id || idx + 1,
        coins: String(item.coins || item.amount || 0),
        price: String(item.price || 0),
        tag: item.tag || '',
        bonus: item.bonus ? String(item.bonus) : ''
      }))
      : [...FALLBACK_OPTIONS]
  } catch (err) {
    console.error('加载充值套餐失败:', err)
    options.value = [...FALLBACK_OPTIONS]
  }
  options.value = [...options.value, { ...CUSTOM_OPTION }]
}

onMounted(() => {
  loadBalance()
  loadPackages()
  loadPaymentSettings()
})

// 从支付网关/卡密页返回时余额与套餐可能已变，静默刷新对账数据；
// loadBalance 的 loading 标记未参与模板渲染，不会闪整页 loading
const refreshOnShow = () => {
  loadBalance()
  loadPackages()
  loadPaymentSettings()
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

const formatAmount = (num) => Number(num).toFixed(2)

const payMethodsList = computed(() => {
  // 微信/支付宝 SDK 入口均保留；支付宝当前仅预留 SDK 接口，选择时提示即将开放
  // 后台「系统设置 → 功能开关」关闭对应支付方式后不再展示；卡密充值始终保留
  const enabledIds = []
  if (paymentSettings.value.alipayEnabled) enabledIds.push('alipay')
  if (paymentSettings.value.wechatPayEnabled) enabledIds.push('wechat')
  enabledIds.push('card')
  return getRechargeMethods().filter(m => enabledIds.includes(m.id)).map(m => {
    if (m.id === 'card') return { ...m, name: '卡密充值', desc: '前往卡密充值页' }
    if (m.id === 'alipay') return { ...m, desc: 'SDK 已预留，即将开放' }
    return m
  })
})

const loadPaymentSettings = async () => {
  try {
    const res = await payService.getPaymentSettings()
    const data = res.data || res || {}
    paymentSettings.value = {
      alipayEnabled: data.alipayEnabled !== false,
      wechatPayEnabled: data.wechatPayEnabled !== false
    }
    // 当前选中的方式被后台关闭时，回退到第一个可用方式
    if (!payMethodsList.value.some(m => m.id === payMethod.value)) {
      payMethod.value = payMethodsList.value[0]?.id || 'card'
    }
  } catch (err) {
    // 读取失败保持全部开启，避免设置表异常导致用户无法充值
    console.error('加载支付方式开关失败:', err)
  }
}

const selectedPrice = computed(() => {
  if (selectedId.value === CUSTOM_PACKAGE_ID) {
    const v = Number(customAmount.value)
    return Number.isFinite(v) && v > 0 ? (Math.round(v * 100) / 100).toFixed(2) : '0.00'
  }
  const selected = options.value.find(o => o.id === selectedId.value)
  return selected ? selected.price : 0
})

const selectedBonus = computed(() => {
  if (selectedId.value === CUSTOM_PACKAGE_ID) return ''
  const selected = options.value.find(o => o.id === selectedId.value)
  return selected?.bonus || ''
})

const selectOption = (item) => {
  selectedId.value = item.id
}

const selectMethod = (method) => {
  if (method.disabled) return
  payMethod.value = method.id
}

const doRecharge = async () => {
  if (submitting.value) return

  if (payMethod.value === 'card') {
    router.push('/card-recharge')
    return
  }

  // 「其他金额」（packageId=0）：金额由用户输入，前端先按后端口径校验（元，>0，两位小数）
  if (selectedId.value === CUSTOM_PACKAGE_ID) {
    const v = Math.round(Number(customAmount.value) * 100) / 100
    if (!Number.isFinite(v) || v < 0.01) {
      toast.error('请输入有效的充值金额')
      return
    }
    customAmount.value = v
  }

  submitting.value = true

  try {
    // 支付单由支付网关按所选支付方式创建（微信统一下单 / 支付宝充值单），此处仅透传套餐ID
    const params = new URLSearchParams({
      type: 'recharge',
      method: payMethod.value,
      amount: String(selectedPrice.value),
      balance: balance.value,
      packageId: String(selectedId.value)
    })
    router.push(`/payment-gateway?${params.toString()}`)
  } catch (err) {
    toast.error('创建订单失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
/* 底部留出固定结算条 + 底栏的总高度，避免最后一块内容被遮住 */
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  /* 结算条约 76px + 抬高的底栏总高（导航 56 + 安全区 + 外壳 24）+ 8px 呼吸 */
  padding: var(--space-sm) 0 calc(var(--bottom-nav-height) + var(--bottom-nav-safe) + 108px);
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding-left: 0;
    padding-right: 0;
    /* 桌面端结算条抬高量为底栏外壳总高 88 + 8 呼吸 */
    padding-bottom: calc(var(--bottom-nav-height-pc) + 40px + 108px);
  }
}
/* #endif */

.balance-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-lg);
  text-align: center;
  border: 1px solid var(--border);
}

.balance-card .label {
  font-size: var(--font-base);
  color: var(--text-muted);
  margin-bottom: var(--space-xs);
}

.balance-card .amount {
  font-size: 34px;
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: var(--space-2xs);
  font-variant-numeric: tabular-nums;
}

.balance-card .unit {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.amount-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-sm);
}

.amount-item {
  position: relative;
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
  padding: var(--space-md) var(--space-2xs);
  text-align: center;
  border: 2px solid transparent;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}

.amount-item.active {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.amount-item .amount {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: var(--space-2xs);
  /* 「1280 金币」不允许在空格处断行，否则末字会单独掉到第二行 */
  white-space: nowrap;
}

/* 320 窄屏：三列每格仅约 80px，字号收到 16px 保证金额完整一行展示 */
@media (max-width: 359px) {
  .amount-item .amount {
    font-size: 16px;
  }
}

.amount-item .price {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.amount-item .tag {
  position: absolute;
  top: -8px;
  right: 6px;
  background: linear-gradient(135deg, #ff6b6b, #ff8e53);
  color: #fff;
  font-size: 12px;
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
}

.amount-item .bonus {
  position: absolute;
  bottom: -8px;
  left: 50%;
  transform: translateX(-50%);
  background: linear-gradient(135deg, #43e97b, #38f9d7);
  color: #fff;
  font-size: 12px;
  padding: 2px var(--space-xs);
  border-radius: var(--radius-sm);
  white-space: nowrap;
}

.custom-amount-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-md);
  border: 1px solid var(--border);
}

.custom-amount-row {
  display: flex;
  align-items: center;
  gap: var(--space-md);
}

.custom-label {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  flex: none;
}

.custom-input-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  border: 2px solid var(--border-strong);
  border-radius: var(--radius-md);
  padding: 0 var(--space-sm);
  transition: border-color var(--duration-fast) var(--ease-standard);
  box-sizing: border-box;
}

.custom-input-wrap:focus-within {
  border-color: var(--color-primary);
}

.custom-prefix {
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
  flex: none;
}

.custom-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  border: none;
  outline: none;
  font-size: var(--font-lg);
  color: var(--text-primary);
  background: transparent;
  box-sizing: border-box;
}

.custom-hint {
  margin-top: var(--space-xs);
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.payment-methods {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.payment-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  background: var(--surface-sunken, #f7f8fa);
  padding: var(--space-md);
  border-radius: var(--radius-md);
  border: 2px solid transparent;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}

.payment-item.disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.payment-item.active {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.pay-icon {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-lg);
  font-weight: 700;
  color: #fff;
}

.pay-info {
  flex: 1;
  min-width: 0;
}

.pay-name {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  display: block;
  margin-bottom: 2px;
}

.pay-desc {
  font-size: var(--font-xs);
  color: var(--text-muted);
  display: block;
}

.radio {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 50%;
  border: 2px solid var(--border-strong);
  position: relative;
  transition: border-color var(--duration-fast) var(--ease-standard);
}

.radio.checked {
  border-color: var(--color-primary);
}

.radio.checked::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--color-primary);
}

/* 底部结算条：固定在内容列底部，不横跨整个视口 */
.bottom-bar {
  position: fixed;
  /* 抬到底部导航上方：BottomNav 外壳总高 = 导航高度 + 安全区 + 上下内边距 16px，
     再留 8px 呼吸。原来 bottom:0 会与 BottomNav 完全重叠 72px，充值按钮被底栏盖住点不到 */
  bottom: calc(var(--bottom-nav-height) + var(--bottom-nav-safe) + 24px);
  left: 0;
  right: var(--scrollbar-width, 0px);
  max-width: var(--layout-max-width-pc, 650px);
  margin: 0 auto;
  background: var(--surface-elevated, #fff);
  padding: var(--space-md) var(--space-lg) calc(var(--space-md) + var(--bottom-nav-safe, 0px));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  border-top: 1px solid var(--divider);
  box-shadow: var(--shadow-float);
  z-index: var(--z-sticky, 100);
}

.total .label {
  font-size: var(--font-sm);
  color: var(--text-secondary);
  display: block;
  margin-bottom: var(--space-2xs);
}

.total .price {
  font-size: var(--font-2xl);
  font-weight: 700;
  color: var(--color-price);
  font-variant-numeric: tabular-nums;
}

.total .note {
  font-size: var(--font-xs);
  color: var(--color-success);
  margin-left: var(--space-2xs);
}

.recharge-btn {
  flex: none;
  background: var(--gradient-primary);
  color: #fff;
  border: none;
  padding: var(--space-sm) var(--space-xl);
  border-radius: var(--radius-pill);
  font-size: var(--font-lg);
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  transition: opacity var(--duration-fast) var(--ease-standard);
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.recharge-btn:disabled,
.recharge-btn[disabled="true"] {
  opacity: 0.5;
}

.recharge-btn:active {
  opacity: 0.7;
}

/* 桌面端抬高量必须写在这条基础规则之后：同特异性按出现顺序层叠，
   写在文件中部会被下方 .bottom-bar 的 bottom 覆盖回去（PC 重叠 8px 的根因） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .bottom-bar {
    /* 桌面端底栏外壳总高 = 64 + 24，再加 8px 呼吸 */
    bottom: calc(var(--bottom-nav-height-pc) + 32px);
  }
}
/* #endif */

/* 移动端余额卡标签统一 13px */
@media (max-width: 767px) {
  .balance-card .label {
    font-size: var(--font-sm);
  }
}

/* #ifdef H5 */
@media (min-width: 1024px) {
  .bottom-bar {
    max-width: var(--layout-max-width-pc-lg, 800px);
  }
}
/* #endif */
</style>
