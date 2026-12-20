<template>
  <PageLayout>
    <template #nav>
      <NavBar :title="pageTitle" />
    </template>

    <view class="gateway-body">
      <view class="method-banner" :style="{ background: methodBg }">
        <text class="method-icon"><AppIcon v-if="methodIconName" :name="methodIconName" :size="22" /><template v-else>{{ methodIcon }}</template></text>
        <view class="method-info">
          <text class="method-name">{{ methodName }}</text>
          <text class="method-desc">{{ payDesc }}</text>
        </view>
      </view>

      <view class="amount-card" v-if="!isProcessing && !isDone && !waitingPay">
        <text class="label">{{ amountLabel }}</text>
        <text class="amount-value">{{ isRechargeWithFiat ? '¥' + formatPrice(amount) : formatPrice(amount) + ' 金币' }}</text>
      </view>

      <view class="pay-qr-section" v-if="waitingPay && !isDone">
        <view class="qr-box">
          <view class="qr-placeholder">
            <image v-if="qrImage" mode="aspectFit" :src="qrImage" class="qr-img" />
            <text v-else class="qr-tip">二维码生成失败，请检查微信支付配置</text>
          </view>
          <text class="qr-tip">请使用微信扫码支付</text>
          <button class="qr-check-btn" @click="checkPaidNow">我已完成支付</button>
        </view>
      </view>

      <view class="card-form" v-if="methodId === 'card' && !isProcessing && !isDone">
        <view class="card-input-group">
          <text class="card-input-label">卡号</text>
          <input type="text" class="card-input" v-model="cardNo" placeholder="请输入卡号" maxlength="32" />
        </view>
        <view class="card-input-group">
          <text class="card-input-label">密码</text>
          <input type="text" class="card-input" v-model="cardPwd" placeholder="请输入密码" maxlength="32" />
        </view>
      </view>



      <view class="processing-state" v-if="isProcessing && !isDone">
        <view class="processing-animation">
          <view class="spinner"></view>
        </view>
        <text class="processing-text">支付处理中...</text>
        <text class="processing-hint">请勿关闭页面</text>
      </view>

      <view class="done-state" v-if="isDone">
        <view class="done-icon"><AppIcon name="check-circle" :size="64" /></view>
        <view class="done-title">支付成功</view>
        <view class="done-amount">{{ isRechargeWithFiat ? '¥' + formatPrice(amount) : formatPrice(amount) + ' 金币' }}</view>
        <view class="done-method">通过 {{ methodName }} 支付</view>
        <view class="done-balance">剩余金币：{{ formatPrice(newBalance) }}</view>
        <button class="done-btn" @click="finish">完成</button>
      </view>

      <view class="gateway-actions" v-if="!isProcessing && !isDone && !waitingPay">
        <button class="pay-now-btn" :disabled="!canPay" @click="startPay">
          {{ payBtnText }}
        </button>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import qrcode from 'qrcode-generator'
import { useRouter, useRoute } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '@/components/AppIcon.vue'
import payService from '../services/payService'
import paymentSdk from '../services/paymentSdk'
import { useUserStore } from '../store/user-info'
import { toast } from '../composables/useToast'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

const type = ref(route.query.type || 'recharge')
const methodId = ref(route.query.method || 'wechat')
const amount = ref(Number(route.query.amount) || 0)
const balance = ref(Number(route.query.balance) || 0)
const isProcessing = ref(false)
const isDone = ref(false)
const newBalance = ref(0)
const cardNo = ref('')
const cardPwd = ref('')
const wxCodeUrl = ref('')
const wxOrderNo = ref('')
const waitingPay = ref(false)
let pollTimer = null

const methodConfig = {
  coin: { name: '金币支付', iconName: 'coins', bg: 'linear-gradient(135deg, #fbbf24, #f59e0b)', desc: '暂未开通' },
  alipay: { name: '支付宝', icon: 'Z', bg: 'linear-gradient(135deg, #1677ff, #4096ff)', desc: 'SDK 已预留，即将开放' },
  wechat: { name: '微信支付', icon: 'W', bg: 'linear-gradient(135deg, #07c160, #39d97e)', desc: '微信扫码支付，服务端回调入账' },
  card: { name: '卡密兑换', iconName: 'credit-card', bg: 'linear-gradient(135deg, #fa8c16, #ffc53d)', desc: '输入卡号密码兑换金币' },
  balance: { name: '余额支付', iconName: 'coins', bg: 'var(--gradient-primary)', desc: '暂未开通' }
}

const config = computed(() => methodConfig[methodId.value] || methodConfig.wechat)
const methodName = computed(() => config.value.name)
const methodIcon = computed(() => config.value.icon || '')
const methodIconName = computed(() => config.value.iconName || '')
const methodBg = computed(() => config.value.bg)
const payDesc = computed(() => config.value.desc)

const pageTitle = computed(() => (type.value === 'recharge' ? '充值' : type.value === 'order' ? '订单支付' : '提现'))
const amountLabel = computed(() => (type.value === 'recharge' ? '充值金额' : type.value === 'order' ? '支付金额' : '提现金额'))
const isRechargeWithFiat = computed(() => type.value === 'recharge' && ['wechat', 'alipay'].includes(methodId.value))

// 真实微信支付二维码：codeUrl 由服务端统一下单（trade_type=NATIVE）返回。
// 本地生成 data URL，避免把支付串发给境外第三方二维码服务，
// 也不再依赖外部网络可用性。
const qrImage = computed(() => {
  if (!wxCodeUrl.value) return ''
  try {
    const qr = qrcode(0, 'M')
    qr.addData(wxCodeUrl.value)
    qr.make()
    return qr.createDataURL(6, 2)
  } catch (e) {
    console.error('生成支付二维码失败:', e)
    return ''
  }
})

const canPay = computed(() => {
  if (methodId.value === 'card') return cardNo.value.trim().length > 0 && cardPwd.value.trim().length > 0
  if (methodId.value === 'wechat' || methodId.value === 'alipay') {
    const pkgRaw = route.query.packageId
    if (pkgRaw === undefined || pkgRaw === null || pkgRaw === '') return false
    // packageId=0（不指定套餐/其他金额）：必须带有有效的自定义金额（元）
    if (Number(pkgRaw) === 0) return Number(route.query.amount) > 0
    return Number(pkgRaw) > 0
  }
  return false
})

const payBtnText = computed(() => {
  if (methodId.value === 'card') return '确认兑换'
  if (methodId.value === 'wechat') return '生成支付二维码'
  if (methodId.value === 'alipay') return '支付宝支付'
  return '暂未开通'
})

const formatPrice = (num) => Number(num || 0).toFixed(2)

const goBack = () => {
  if (isProcessing.value) return
  router.back()
}

const refreshBalance = async () => {
  try {
    const res = await payService.getWalletBalance()
    const data = res?.data || res || {}
    balance.value = Number(data.balance) || 0
    if (isDone.value) newBalance.value = balance.value
  } catch (err) {
    console.error('获取余额失败:', err)
  }
}

onMounted(refreshBalance)
onUnmounted(() => stopPolling())

const stopPolling = () => {
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = null }
}

// 轮询服务端支付单状态（最大 3 分钟），入账事实只认服务端回调/反查结果
const pollOrderPaid = (orderNo, timeoutMs = 180000) => new Promise((resolve) => {
  const start = Date.now()
  const tick = async () => {
    try {
      const res = await payService.getOrderStatus(orderNo)
      const d = res?.data || res || {}
      const st = d.status ?? d.state
      if (st === 1 || st === 'paid' || st === 'success' || d.isPaid === true) { resolve(true); return }
    } catch (e) { /* 单次查询失败不终止轮询 */ }
    if (!waitingPay.value) { resolve(false); return }
    if (Date.now() - start >= timeoutMs) { resolve(false); return }
    pollTimer = setTimeout(tick, 2000)
  }
  tick()
})

const markPaid = async () => {
  stopPolling()
  await refreshBalance()
  newBalance.value = balance.value
  waitingPay.value = false
  isDone.value = true
  try { await userStore.fetchUserInfo() } catch (e) { /* 资料刷新失败不影响支付结果 */ }
}

const checkPaidNow = async () => {
  if (!wxOrderNo.value) return
  try {
    const res = await payService.getOrderStatus(wxOrderNo.value)
    const d = res?.data || res || {}
    const st = d.status ?? d.state
    if (st === 1 || st === 'paid' || st === 'success' || d.isPaid === true) {
      await markPaid()
    } else {
      toast.info('尚未检测到支付完成，请扫码支付后再试')
    }
  } catch (error) {
    toast.error(error.message || '查询支付状态失败')
  }
}

const generateWxQr = async () => {
  const pkgRaw = route.query.packageId
  if (pkgRaw === undefined || pkgRaw === null || pkgRaw === '') { toast.error('缺少充值套餐，请返回重试'); return }
  const packageId = Number(pkgRaw)
  if (!Number.isFinite(packageId) || packageId < 0) { toast.error('充值套餐参数无效，请返回重试'); return }
  // packageId=0 为「不指定套餐」（其他金额）：金额取路由 amount（元），随下单请求传给服务端
  const customAmount = packageId === 0 ? Number(route.query.amount) : undefined
  if (packageId === 0 && (!Number.isFinite(customAmount) || customAmount <= 0)) {
    toast.error('缺少充值金额，请返回重试')
    return
  }
  isProcessing.value = true
  try {
    const orderOptions = { tradeType: 'NATIVE' }
    if (packageId === 0) orderOptions.amount = customAmount
    const res = await payService.createWxOrder(packageId, orderOptions)
    const data = res?.data || res || {}
    // 微信内 JSAPI：服务端返回 jsApiParams 时直接调起微信支付 SDK
    if (data.jsApiParams) {
      const sdk = await paymentSdk.invokeWechatJsapi(data.jsApiParams)
      if (sdk.supported) {
        if (sdk.ok) { await markPaid() } else { toast.info('支付未完成或已取消') }
        return
      }
      if (sdk.reason === 'not-in-wechat') toast.info('请在微信内打开，或使用扫码支付')
    }
    if (!data.codeUrl) throw new Error('未获取到支付二维码，请检查微信支付配置')
    wxCodeUrl.value = data.codeUrl
    wxOrderNo.value = data.orderNo
    waitingPay.value = true
    pollOrderPaid(data.orderNo).then(async (paid) => {
      if (paid) { await markPaid() }
      else if (waitingPay.value) { toast.info('暂未检测到支付完成，请完成扫码后点击「我已完成支付」') }
    })
  } catch (error) {
    console.error('创建微信支付单失败:', error)
    if (error.status === 503) toast.error('微信支付未配置，请使用卡密充值')
    else toast.error(error.message || '生成支付二维码失败')
  } finally {
    isProcessing.value = false
  }
}

const startPay = async () => {
  if (methodId.value === 'card') {
    if (!cardNo.value.trim() || !cardPwd.value.trim()) { toast.error('请输入卡号和密码'); return }
    isProcessing.value = true
    try {
      await payService.redeemCard(cardNo.value.trim(), cardPwd.value.trim())
      const res = await payService.getWalletBalance()
      const data = res?.data || res || {}
      newBalance.value = Number(data.balance) || 0
      isDone.value = true
      try { await userStore.fetchUserInfo() } catch (e) { /* ignore */ }
    } catch (error) {
      console.error('卡密兑换错误:', error)
      toast.error(error.message || '网络错误，请稍后重试')
    } finally {
      isProcessing.value = false
    }
    return
  }

  if (methodId.value === 'wechat') {
    await generateWxQr()
    return
  }

  if (methodId.value === 'alipay') {
    // 支付宝 SDK 预留入口：先请求服务端预留接口；未配置时明确提示
    try {
      const packageId = Number(route.query.packageId)
      // packageId=0（不指定套餐/其他金额）：附带自定义金额（元）
      const res = await payService.createAlipayOrder(
        packageId,
        packageId === 0 ? Number(route.query.amount) : undefined
      )
      const data = res?.data || res || {}
      if (!data.orderStr) throw new Error('支付宝下单参数为空')
      const sdk = await paymentSdk.invokeAlipay(data.orderStr)
      if (!sdk.supported) {
        toast.info('请在支付宝客户端内打开，或等待支付宝渠道开放')
      } else if (sdk.ok) {
        await markPaid()
      } else {
        toast.info('支付宝支付未完成或已取消')
      }
    } catch (error) {
      toast.info(error.status === 503 ? '支付宝暂未开放，请使用微信支付或卡密充值' : (error.message || '支付宝暂未开放'))
    }
    return
  }

  // coin/balance 等历史入口：后端没有对应入账接口，明确提示而不是伪造成功
  toast.info('该支付方式暂未开通，请使用微信扫码或卡密充值')
}

const finish = () => {
  if (type.value === 'order' && route.query.orderId) {
    router.push({ path: '/my-order', query: { paidOrderId: route.query.orderId } })
  } else {
    router.back()
  }
}
</script>

<style scoped>
.gateway-body {
  padding: var(--space-md) 0;
}

.method-banner {
  display: flex;
  align-items: center;
  padding: var(--space-md);
  border-radius: var(--card-radius, 12px);
  color: #fff;
  margin-bottom: var(--space-md);
}

.method-icon {
  width: 44px;
  height: 44px;
  flex: none;
  background: rgba(255, 255, 255, 0.25);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  font-weight: 700;
  margin-right: var(--space-sm);
}

.method-info {
  flex: 1;
  min-width: 0;
}

.method-name {
  font-size: var(--font-lg);
  font-weight: 600;
  display: block;
  margin-bottom: 2px;
}

.method-desc {
  font-size: var(--font-xs);
  opacity: 0.85;
}

.amount-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-lg);
  text-align: center;
  margin-bottom: var(--space-md);
  border: 1px solid var(--border);
}

.amount-card .label {
  font-size: var(--font-sm);
  color: var(--text-muted);
  display: block;
  margin-bottom: var(--space-xs);
}

.amount-value {
  font-size: 34px;
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.pay-qr-section {
  display: flex;
  justify-content: center;
  margin-bottom: 16px;
}

.qr-box {
  background: var(--surface, #fff);
  border-radius: 14px;
  padding: 24px;
  text-align: center;
}

.qr-placeholder {
  width: 200px;
  height: 200px;
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--space-sm);
  overflow: hidden;
}

.qr-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.qr-tip {
  font-size: 13px;
  color: var(--text-muted);
}

.card-form {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin: 12px 0 0;
}

.card-input-group {
  margin-bottom: 16px;
}

.card-input-group.half {
  flex: 1;
}


.card-input-label {
  font-size: 13px;
  color: var(--text-secondary);
  display: block;
  margin-bottom: 8px;
}

.card-input {
  width: 100%;
  padding: 12px 16px;
  border: 2px solid var(--border-strong);
  border-radius: 10px;
  font-size: 16px;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.2s;
}

.card-input:focus {
  border-color: var(--color-primary);
}













.processing-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 0;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid var(--surface-sunken, #e8e8e8);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: var(--space-md);
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.processing-text {
  font-size: var(--font-xl);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.processing-hint {
  font-size: 13px;
  color: var(--text-muted);
}

.done-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 60px 0;
}

.done-icon {
  margin-bottom: var(--space-md);
  color: var(--color-success);
}

.done-title {
  font-size: 22px;
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.done-amount {
  font-size: 36px;
  font-weight: bold;
  color: var(--color-success);
  margin-bottom: 8px;
}

.done-method {
  font-size: 13px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.done-balance {
  font-size: 14px;
  color: var(--text-secondary);
  margin-bottom: 32px;
}

.done-btn {
  width: 100%;
  max-width: 280px;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，高度（内边距）与字号按 80% */
  padding: calc(14px * var(--ui-scale));
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 24px;
  font-size: calc(16px * var(--ui-scale));
  font-weight: 600;
  cursor: pointer;
}

.gateway-actions {
  margin-top: 16px;
}

.pay-now-btn {
  width: 100%;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，高度（内边距）与字号按 80% */
  padding: calc(16px * var(--ui-scale));
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 24px;
  font-size: calc(16px * var(--ui-scale));
  font-weight: bold;
  cursor: pointer;
  transition: opacity 0.2s;
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.pay-now-btn:disabled,
.pay-now-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
}

.qr-check-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  margin-top: 10px;
  padding: 8px 18px;
  border: 1px solid #07c160;
  background: var(--surface, #fff);
  color: #07c160;
  border-radius: 20px;
  font-size: 14px;
  cursor: pointer;
}
/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .gateway-body {
    padding: 16px 0;
  }
}
/* #endif */

</style>
