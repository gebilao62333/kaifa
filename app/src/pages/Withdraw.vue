<template>
  <PageLayout>
    <template #nav>
      <NavBar title="提现">
        <template #right>
          <text class="history-btn" role="button" @click="goRecords">明细</text>
        </template>
      </NavBar>
    </template>

    <view class="balance-card">
      <view class="label">可提现余额</view>
      <view class="amount">{{ formatAmount(balance) }}</view>
      <view class="unit">金币</view>
    </view>

    <view class="fee-standard">
      <AppIcon name="clipboard" :size="16" class="fee-standard-icon" />
      <text class="fee-standard-text">手续费 {{ feeRatePercent }}%，{{ exchangeRate }} 金币 = ¥1.00</text>
    </view>

    <view class="section-title">提现金额</view>
    <view class="amount-input-wrap">
      <AppIcon name="coins" :size="24" class="amount-symbol" />
      <!-- H5 保留 number input；App 用 digit 才能输入两位小数 -->
      <input v-if="!isApp" type="number" class="amount-input" v-model="withdrawAmount" placeholder="0.00" min="0" step="0.01" />
      <input v-else type="digit" class="amount-input" v-model="withdrawAmount" placeholder="0.00" />
      <text class="amount-unit">金币</text>
    </view>
    <view class="amount-tips">
      <text>最低提现 {{ MIN_WITHDRAW_AMOUNT }} 金币</text>
      <text class="all-btn" @click="withdrawAmount = Math.floor(balance * 100) / 100">全部提现</text>
    </view>

    <view class="quick-amounts">
      <text
        v-for="amt in quickAmounts"
        :key="amt"
        :class="['quick-item', { active: withdrawAmount === amt }]"
        @click="withdrawAmount = amt"
      >{{ amt }} 金币</text>
    </view>

    <view class="section-title">提现到</view>
    <view class="payment-methods">
      <view
        v-for="method in payMethods"
        :key="method.id"
        :class="['payment-item', { active: payMethod === method.id }]"
        @click="switchPayMethod(method.id)"
      >
        <text class="pay-icon" :style="{ background: method.bg }"><AppIcon v-if="method.iconName" :name="method.iconName" :size="20" /><template v-else>{{ method.icon }}</template></text>
        <view class="pay-info">
          <text class="pay-name">{{ method.name }}</text>
          <text class="pay-desc">{{ method.desc }}</text>
        </view>
        <text class="radio" :class="{ checked: payMethod === method.id }"></text>
      </view>
    </view>

    <view class="section-title">收款信息</view>
    <view class="receiver-card">
      <view class="receiver-field">
        <text class="receiver-label">收款人姓名</text>
        <input type="text" class="receiver-input" v-model="receiverName" placeholder="请输入收款人姓名" />
      </view>

      <template v-if="payMethod === 'card'">
        <view class="receiver-field">
          <text class="receiver-label">收款银行卡号</text>
          <input type="text" class="receiver-input" v-model="cardNo" placeholder="请输入收款银行卡号" maxlength="19" />
        </view>
        <view class="receiver-field">
          <text class="receiver-label">开户银行</text>
          <view class="receiver-select" @click="showBankPicker = true">
            <text class="receiver-select-text">{{ bankName || '请选择开户银行' }}</text>
            <text class="select-arrow">›</text>
          </view>
        </view>
      </template>

      <template v-if="payMethod === 'alipay'">
        <view class="receiver-field">
          <text class="receiver-label">支付宝账号</text>
          <input type="text" class="receiver-input" v-model="alipayAccount" placeholder="请输入支付宝账号/手机号" />
        </view>
        <view class="receiver-field">
          <text class="receiver-label">收款二维码</text>
          <view class="qr-upload" @click="triggerQrUpload('alipay')">
            <image mode="aspectFit" v-if="alipayQrUrl" :src="alipayQrUrl" class="qr-preview" />
            <template v-else>
              <AppIcon name="camera" :size="36" class="qr-upload-icon" />
              <text class="qr-upload-text">上传支付宝收款码</text>
            </template>
            <text v-if="qrUploading" class="qr-uploading">上传中…</text>
          </view>
        </view>
      </template>

      <template v-if="payMethod === 'wechat'">
        <view class="receiver-field">
          <text class="receiver-label">微信账号</text>
          <input type="text" class="receiver-input" v-model="wechatAccount" placeholder="请输入微信号/手机号" />
        </view>
        <view class="receiver-field">
          <text class="receiver-label">收款二维码</text>
          <view class="qr-upload" @click="triggerQrUpload('wechat')">
            <image mode="aspectFit" v-if="wechatQrUrl" :src="wechatQrUrl" class="qr-preview" />
            <template v-else>
              <AppIcon name="camera" :size="36" class="qr-upload-icon" />
              <text class="qr-upload-text">上传微信收款码</text>
            </template>
            <text v-if="qrUploading" class="qr-uploading">上传中…</text>
          </view>
        </view>
      </template>
    </view>

    <CenterModal
      :model-value="showBankPicker"
      :teleport="false"
      placement="bottom"
      overlay-class="bank-picker-overlay"
      box-class="bank-picker-content"
      @update:model-value="showBankPicker = $event"
    >
      <template #header>
        <view class="bank-picker-header">
          <text class="bank-picker-cancel" role="button" @click="showBankPicker = false">取消</text>
          <text class="bank-picker-title">选择开户银行</text>
          <text class="bank-picker-confirm" role="button" @click="showBankPicker = false">完成</text>
        </view>
      </template>

      <view class="bank-picker-list">
        <view
          v-for="bank in bankOptions"
          :key="bank"
          :class="['bank-picker-item', { active: bankName === bank }]"
          role="button"
          @click="bankName = bank; showBankPicker = false"
        >
          {{ bank }}
        </view>
      </view>
    </CenterModal>

    <view class="section-title">到账信息</view>
    <view class="account-card">
      <view class="account-row">
        <text class="account-label">到账方式</text>
        <text class="account-value">{{ currentPayMethod }}</text>
      </view>
      <view class="account-row">
        <text class="account-label">收款账户</text>
        <text class="account-value">{{ receiverName || '待填写' }} · {{ currentPayAccount || '待填写' }}</text>
      </view>
      <view class="account-row">
        <text class="account-label">提现金币</text>
        <text class="account-value amount">{{ formatAmount(withdrawAmount) }} 金币</text>
      </view>
      <view class="account-row">
        <text class="account-label">预计到账金额</text>
        <text class="account-value">¥ {{ formatAmount(actualArrival) }}</text>
      </view>
      <view class="account-row">
        <text class="account-label">预计到账</text>
        <text class="account-value">2小时内到账</text>
      </view>
      <view class="account-row">
        <text class="account-label">手续费</text>
        <text class="account-value">{{ feeRatePercent }}% ({{ formatAmount(feeCoins) }} 金币 ≈ ¥{{ formatAmount(feeCoinsFiat) }})</text>
      </view>
    </view>

    <view class="withdraw-bottom">
      <button
        class="withdraw-btn"
        :disabled="!canWithdraw || submitting"
        @click="doWithdraw"
      >
        {{ withdrawBtnText }}
      </button>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { getWithdrawMethods } from '../common/payMethods'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'
import { toast } from '../composables/useToast'
import walletService from '../services/walletService'
import payService from '../services/payService'
import { uploadFile } from '../services/uploadService'
import { chooseImages } from '../services/mediaPicker'
import { isApp } from '../common/platform'
import { isLoggedIn } from '@/common/common'
import { openFilePicker } from '../utils/filePicker'
import {
  EXCHANGE_RATE,
  MIN_WITHDRAW_AMOUNT,
  WITHDRAW_FEE_RATE,
  calculateWithdrawFee,
  calculateNetWithdrawFiat,
  convertToFiat
} from '../utils/currency'

const router = useRouter()

const balance = ref(0)
const withdrawAmount = ref(0)
const payMethod = ref('alipay')
const submitting = ref(false)

const receiverName = ref('')
const cardNo = ref('')
const bankName = ref('')
const alipayAccount = ref('')
const wechatAccount = ref('')
const alipayQrUrl = ref('')
const wechatQrUrl = ref('')
const showBankPicker = ref(false)
const currentQrType = ref('')
const qrUploading = ref(false)

const bankOptions = [
  '中国工商银行', '中国农业银行', '中国银行', '中国建设银行',
  '交通银行', '招商银行', '浦发银行', '中信银行',
  '中国光大银行', '华夏银行', '中国民生银行', '广发银行',
  '兴业银行', '平安银行', '上海银行', '北京银行'
]

// 快捷额度以起提额为最小档，避免出现点一下就被「最低提现」拦住的按钮
const quickAmounts = [MIN_WITHDRAW_AMOUNT, 300, 500, 1000, 2000]

const bankDesc = computed(() => {
  if (bankName.value) return bankName.value
  return '支持各大银行'
})

const payMethods = computed(() => getWithdrawMethods(bankDesc.value))

const canWithdraw = computed(() => {
  const num = Number(withdrawAmount.value)
  if (isNaN(num) || num <= 0) return false
  if (num < MIN_WITHDRAW_AMOUNT || num > Math.floor(balance.value * 100) / 100) return false
  if (!receiverName.value.trim()) return false
  if (payMethod.value === 'card' && (!cardNo.value.trim() || !bankName.value)) return false
  if (payMethod.value === 'alipay' && !alipayAccount.value.trim() && !alipayQrUrl.value) return false
  if (payMethod.value === 'wechat' && !wechatAccount.value.trim() && !wechatQrUrl.value) return false
  return true
})

const withdrawBtnText = computed(() => {
  if (submitting.value) return '提交中…'
  if (!receiverName.value.trim()) return '请填写收款人姓名'
  const num = Number(withdrawAmount.value)
  if (num < MIN_WITHDRAW_AMOUNT) return `最低提现 ${MIN_WITHDRAW_AMOUNT} 金币`
  if (num > Math.floor(balance.value * 100) / 100) return '超出可提现余额'
  if (payMethod.value === 'card' && (!cardNo.value.trim() || !bankName.value)) return '请完善收款卡信息'
  if (payMethod.value === 'alipay' && !alipayAccount.value.trim() && !alipayQrUrl.value) return '请填写支付宝账号或上传收款码'
  if (payMethod.value === 'wechat' && !wechatAccount.value.trim() && !wechatQrUrl.value) return '请填写微信账号或上传收款码'
  return '确认提现'
})

const currentPayMethod = computed(() => {
  const method = payMethods.value.find(m => m.id === payMethod.value)
  return method ? method.name : ''
})

const currentPayAccount = computed(() => {
  if (payMethod.value === 'card') {
    let info = cardNo.value ? `尾号${cardNo.value.slice(-4)}` : ''
    if (bankName.value) info = bankName.value + (info ? ` ${info}` : '')
    return info
  }
  if (payMethod.value === 'alipay') return alipayAccount.value
  if (payMethod.value === 'wechat') return wechatAccount.value
  return ''
})

const formatAmount = (num) => {
  return Number(num || 0).toFixed(2)
}

// 手续费率/兑换率统一取自 utils/currency（与后端 walletService 同一口径）
const feeRatePercent = WITHDRAW_FEE_RATE * 100
const exchangeRate = EXCHANGE_RATE

const feeCoins = computed(() => calculateWithdrawFee(withdrawAmount.value))
const feeCoinsFiat = computed(() => convertToFiat(feeCoins.value))

const actualArrival = computed(() => calculateNetWithdrawFiat(withdrawAmount.value))

const goRecords = () => {
  router.push('/withdraw-records')
}

const fetchBalance = async () => {
  try {
    // 可提现余额以钱包真实余额为准（getOverview 返回的是总资产，含不可提现部分）
    const res = await payService.getWalletBalance()
    const data = res.data || res
    balance.value = Number(data.balance) || 0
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
  await fetchBalance()
})

// 从提现记录/支付页返回时余额可能已变，静默刷新可提现余额；
// 提现费率是前端常量（utils/currency 的 WITHDRAW_FEE_RATE），没有可刷新的服务端来源
const refreshOnShow = () => {
  fetchBalance()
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

const switchPayMethod = (id) => {
  payMethod.value = id
}

// App 端没有可点击的 <input type=file>，统一走 mediaPicker（相册/相机）
const triggerQrUpload = async (type) => {
  if (qrUploading.value) return
  currentQrType.value = type
  if (!isApp) { openFilePicker({ accept: 'image/*' }, handleQrUpload); return }
  try {
    const { supported, files } = await chooseImages(1)
    if (supported && files.length) await applyQrFile(files[0])
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

// H5 与 App 共用：H5 传 File，App 传 mediaPicker 的 { path, name, type, size }。
// 收款码选图后立即直传（COS，失败自动回退后端中转），表单只保存返回的图片链接。
// 不能把 base64 dataURL 当 image 提交：后端 xn_withdraw.image 为 STRING(255)。
const applyQrFile = async (file) => {
  if (!file || qrUploading.value) return

  const target = currentQrType.value
  const urlRef = target === 'alipay' ? alipayQrUrl : wechatQrUrl
  const previous = urlRef.value
  const preview = isApp ? file.path : URL.createObjectURL(file)
  urlRef.value = preview
  qrUploading.value = true
  try {
    const res = await uploadFile(file, 'image')
    const url = res?.data?.url
    if (!url) throw new Error(res?.message || '上传失败')
    urlRef.value = url
  } catch (err) {
    urlRef.value = previous
    toast.error(err.message || '收款码上传失败，请稍后重试')
  } finally {
    qrUploading.value = false
    if (!isApp) URL.revokeObjectURL(preview)
  }
}

const handleQrUpload = async (e) => {
  const file = e.target.files?.[0]
  e.target.value = ''
  await applyQrFile(file)
}

const doWithdraw = async () => {
  if (!canWithdraw.value || submitting.value) return
  if (qrUploading.value) {
    toast.error('收款码上传中，请稍候')
    return
  }
  submitting.value = true

  try {
    const type = payMethod.value === 'alipay' ? 1 : (payMethod.value === 'wechat' ? 2 : 3)
    const account = payMethod.value === 'card'
      ? cardNo.value
      : (payMethod.value === 'alipay' ? alipayAccount.value : wechatAccount.value)
    const image = payMethod.value === 'alipay'
      ? alipayQrUrl.value
      : (payMethod.value === 'wechat' ? wechatQrUrl.value : '')

    // 提交完整收款信息：收款人姓名、收款二维码、开户银行
    await walletService.withdraw({
      amount: Number(withdrawAmount.value),
      type,
      account,
      name: receiverName.value.trim(),
      image,
      bank: payMethod.value === 'card' ? bankName.value : ''
    })
    toast.success('提现申请已提交')
    setTimeout(() => {
      router.push('/withdraw-records')
    }, 1500)
  } catch (error) {
    console.error('提现错误:', error)
    toast.error(error.message || '网络错误，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.history-btn {
  flex: none;
  font-size: var(--font-sm);
  font-weight: 600;
  color: var(--color-primary);
  cursor: pointer;
  /* 导航右侧纯文字按钮只有 26×17，扩大命中区到约 38×33，负外边距保持视觉位置不变 */
  padding: 8px 6px;
  margin: -8px -6px;
}

.balance-card {
  margin: 12px var(--page-gutter) 0;
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: 30px;
  text-align: center;
}

.balance-card .label {
  font-size: 14px;
  color: var(--text-muted);
  margin-bottom: 8px;
}

.balance-card .amount {
  font-size: 36px;
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 4px;
}

.balance-card .unit {
  font-size: 13px;
  color: var(--text-muted);
}

.fee-standard {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px var(--page-gutter);
  margin: 12px var(--page-gutter) 0;
  background: var(--color-warning-soft);
  border-radius: var(--radius-md);
  border: 1px solid rgba(250, 140, 22, 0.28);
}

.fee-standard-icon {
  color: var(--color-warning);
}

.fee-standard-text {
  font-size: var(--font-sm);
  color: var(--color-warning);
  font-weight: 500;
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
  padding: var(--space-lg) var(--page-gutter) var(--space-sm);
}

.amount-input-wrap {
  display: flex;
  align-items: center;
  background: var(--card-bg, #fff);
  margin: 12px var(--page-gutter) 0;
  padding: 20px;
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
}

.amount-symbol {
  color: var(--text-primary);
  margin-right: 8px;
}

.amount-input {
  flex: 1;
  /* 大号金额输入仍需 44px 可点高度，避免只点中数字下缘才能聚焦 */
  height: 44px;
  border: none;
  outline: none;
  font-size: 28px;
  font-weight: bold;
  color: var(--text-primary);
  background: transparent;
}

.amount-input::placeholder {
  color: var(--text-hint);
}

.amount-tips {
  display: flex;
  justify-content: space-between;
  padding: 10px var(--page-gutter) 0;
  font-size: 12px;
  color: var(--text-muted);
}

.all-btn {
  color: var(--color-primary);
  cursor: pointer;
  /* 文字操作热区 44×44 */
  display: inline-flex;
  align-items: center;
  min-width: 44px;
  min-height: 44px;
  justify-content: flex-end;
  margin: -10px 0 -10px auto;
  touch-action: manipulation;
}

.quick-amounts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px var(--page-gutter);
}

.quick-item {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  background: var(--card-bg, #fff);
  border: 2px solid transparent;
  border-radius: 22px;
  /* 快捷金额热区 44px */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  touch-action: manipulation;
  transition: all 0.2s;
}

.quick-item.active {
  border-color: var(--color-primary);
  color: var(--color-primary);
  background: rgba(102, 126, 234, 0.05);
}

.payment-methods {
  padding: 0 var(--page-gutter);
}

.payment-item {
  display: flex;
  align-items: center;
  background: var(--card-bg, #fff);
  padding: 16px 20px;
  border-radius: 12px;
  margin: 12px 0 0;
  border: 2px solid var(--border);
  cursor: pointer;
  transition: all 0.2s;
}

.payment-item.active {
  border-color: var(--color-primary);
  background: rgba(102, 126, 234, 0.03);
}

.pay-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: bold;
  color: white;
  margin-right: 14px;
  flex-shrink: 0;
}

.pay-info {
  flex: 1;
}

.pay-name {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  display: block;
  margin-bottom: 2px;
}

.pay-desc {
  font-size: 12px;
  color: var(--text-muted);
  display: block;
}

.receiver-card {
  background: var(--card-bg, #fff);
  margin: 12px var(--page-gutter) 0;
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: 4px 16px;
}

.receiver-field {
  padding: 16px 0;
  border-bottom: 1px solid var(--divider);
}

.receiver-field:last-child {
  border-bottom: none;
}

.receiver-label {
  font-size: 13px;
  color: var(--text-secondary);
  display: block;
  margin-bottom: 8px;
}

.receiver-input {
  width: 100%;
  /* 收款信息输入热区 44px（原 20px 内容区，手指很难点中） */
  height: 44px;
  padding: 0;
  border: none;
  outline: none;
  font-size: 16px;
  color: var(--text-primary);
  background: transparent;
  box-sizing: border-box;
}

.receiver-input::placeholder {
  color: var(--text-hint);
}

.receiver-select {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 44px;
  padding: 0;
  cursor: pointer;
  touch-action: manipulation;
}

.receiver-select-text {
  font-size: 16px;
  color: var(--text-primary);
}

.select-arrow {
  font-size: var(--font-xl);
  color: var(--text-hint);
}

.qr-upload {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: var(--surface-sunken, #f8f9fa);
  border-radius: var(--radius-md);
  border: 2px dashed var(--border-strong);
  cursor: pointer;
  margin-top: 4px;
}

.qr-upload-icon {
  color: var(--text-muted);
  margin-bottom: 8px;
}

.qr-upload-text {
  font-size: 13px;
  color: var(--text-muted);
}

.qr-preview {
  max-width: 100%;
  max-height: 160px;
  border-radius: 8px;
  object-fit: contain;
}

.qr-uploading {
  margin-top: 8px;
  font-size: 13px;
  color: #ff6b9d;
}

/* 弹层容器与底部抽屉形态由 CenterModal 提供，这里只留三段式表头与列表样式 */
.bank-picker-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  width: 100%;
}

.bank-picker-cancel,
.bank-picker-confirm {
  flex: none;
  font-size: var(--font-base);
  color: var(--color-primary);
  cursor: pointer;
}

.bank-picker-title {
  flex: 1;
  text-align: center;
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.bank-picker-list {
  padding: var(--space-2xs) 0;
}

.bank-picker-item {
  padding: var(--space-md);
  font-size: var(--font-lg);
  color: var(--text-primary);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

@media (hover: hover) {
  .bank-picker-item:hover {
    background: var(--surface-sunken, #f7f8fa);
  }
}

.bank-picker-item.active {
  color: var(--color-primary);
  font-weight: 600;
  background: var(--bg-primary-soft);
}

.radio {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid var(--border-strong);
  position: relative;
  flex-shrink: 0;
  transition: all 0.2s;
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

.account-card {
  background: var(--card-bg, #fff);
  margin: 12px var(--page-gutter) 0;
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: 4px 16px;
}

.account-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 0;
  border-bottom: 1px solid var(--divider);
}

.account-row:last-child {
  border-bottom: none;
}

.account-label {
  font-size: 14px;
  color: var(--text-secondary);
}

.account-value {
  font-size: 14px;
  color: var(--text-primary);
  font-weight: 500;
}

.account-value.amount {
  font-size: 18px;
  font-weight: bold;
  color: var(--color-price);
}

.account-value.free {
  color: var(--color-success);
}

.withdraw-bottom {
  position: sticky;
  bottom: 0;
  padding: 16px var(--page-gutter);
  background: var(--card-bg, #fff);
  border-top: 1px solid var(--divider);
  padding-bottom: calc(16px + env(safe-area-inset-bottom) + 50px);
  z-index: 999;
}

.withdraw-btn {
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

.withdraw-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
/* 移动端：区块标题 14px、余额卡标签 13px */
@media (max-width: 767px) {
  .section-title {
    font-size: var(--font-base);
  }

  .balance-card .label {
    font-size: var(--font-sm);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .balance-card,
  .fee-standard,
  .amount-input-wrap,
  .receiver-card {
    margin: 12px 0 0;
  }

  .section-title {
    padding: 20px 0 12px;
  }

  .amount-tips {
    padding: 10px 0 0;
  }

  .quick-amounts {
    padding: 12px 0;
  }

  .payment-methods {
    padding: 0;
  }
}
</style>
