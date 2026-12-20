<template>
  <PageLayout>
    <template #nav>
      <NavBar title="卡密充值" />
    </template>

    <view class="content">
    <section class="card-form">
      <view class="form-icon"><AppIcon name="ticket" :size="48" /></view>

      <view class="form-desc">输入25位充值密钥即可充值</view>

      <view class="key-input-wrapper">
        <input
          v-model="displayKey"
          type="text"
          inputmode="text"
          autocapitalize="characters"
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
          class="key-input"
          maxlength="29"
          :disabled="loading"
          @input="onKeyInput"
        />
        <view class="key-blocks">
          <text
            v-for="(group, gi) in keyGroups"
            :key="gi"
            class="key-block"
            :class="{ filled: group.length === 5 }"
          >
            <text
              v-for="(ch, ci) in group.padEnd(5, ' ')"
              :key="ci"
              class="key-char"
              :class="{ placeholder: ch === ' ' }"
            >{{ ch }}</text>
          </text>
        </view>
      </view>

      <button
        class="submit-btn"
        :disabled="!canSubmit || loading || retryCooldown > 0"
        @click="submitRecharge"
      >
        <text v-if="loading" class="btn-loading"></text>
        {{ retryCooldown > 0 ? retryCooldown + 's 后可重试' : (loading ? '验证中…' : '立即充值') }}
      </button>

    </section>

    <SectionPanel title="使用说明">
      <view class="tips">
        <view class="tip-item" v-for="tip in tips" :key="tip">
          <text class="tip-dot">·</text>
          <text class="tip-text">{{ tip }}</text>
        </view>
      </view>
    </SectionPanel>
    </view>

    <CenterModal
      :model-value="showResult"
      :title="resultSuccess ? '充值成功' : '充值失败'"
      :teleport="false"
      box-class="result-content"
      @update:model-value="!$event && closeResult()"
    >
      <view class="result-icon" :class="{ success: resultSuccess }">
        <AppIcon :name="resultSuccess ? 'check-circle' : 'x-circle'" :size="48" />
      </view>
      <view class="result-desc">
        <text v-if="resultSuccess">已到账 <strong>{{ resultAmount }}</strong> 金币</text>
        <text v-else>{{ resultMsg }}</text>
      </view>

      <template #footer>
        <button class="modal-btn confirm" @click="closeResult">确定</button>
      </template>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRouter } from '@/common/route'
import payService from '../services/payService'
import { useUserStore } from '../store/user-info'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'

// 改用 view/text 渲染说明列表：ul/li 在小程序端不被支持
const tips = [
  '输入平台发放的25位充值密钥',
  '每张密钥仅可使用一次',
  '充值成功后余额将立即到账'
]

const router = useRouter()
const userStore = useUserStore()
const displayKey = ref('')
const rawKey = ref('')
const loading = ref(false)
const showResult = ref(false)
const resultSuccess = ref(false)
const resultMsg = ref('')
const resultAmount = ref(0)
// C-7：卡密校验接口有 cardLimiter，429 时按服务端给的冷却时间禁用按钮
const retryCooldown = ref(0)
let retryTimer = null

const startRetryCooldown = (seconds) => {
  const safe = Math.max(1, Math.min(Number(seconds) || 0, 3600))
  if (!safe) return
  retryCooldown.value = safe
  if (retryTimer) clearInterval(retryTimer)
  retryTimer = setInterval(() => {
    retryCooldown.value -= 1
    if (retryCooldown.value <= 0) {
      clearInterval(retryTimer)
      retryTimer = null
      retryCooldown.value = 0
    }
  }, 1000)
}

const normalizeKey = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const keyGroups = computed(() => {
  const clean = normalizeKey(rawKey.value)
  const groups = []
  for (let i = 0; i < 5; i++) {
    groups.push(clean.substring(i * 5, (i + 1) * 5))
  }
  return groups
})

const canSubmit = computed(() => normalizeKey(rawKey.value).length === 25)

const onKeyInput = () => {
  // 只保留数字
  const chars = normalizeKey(displayKey.value).slice(0, 25)

  // 自动加分隔符
  let formatted = ''
  for (let i = 0; i < chars.length; i++) {
    if (i > 0 && i % 5 === 0) formatted += '-'
    formatted += chars[i]
  }

  rawKey.value = chars
  displayKey.value = formatted
}

const goBack = () => window.history.length > 1 ? router.back() : router.push('/wallet')

const refreshBalance = async () => {
  try {
    await userStore.fetchUserInfo()
  } catch (err) {
    // 余额刷新失败不影响已经成功的充值提示
    console.error('刷新余额失败:', err)
  }
}

const submitKeyRecharge = async () => {
  loading.value = true
  try {
    const key = normalizeKey(rawKey.value)
    const amount = await payService.redeemCardByKey(key)
    resultAmount.value = amount
    showResultModal(true, '')
    await refreshBalance()
  } catch (err) {
    console.error('密钥充值失败:', err)
    showResultModal(false, err.message || '网络错误，请稍后重试')
    if (err.retryAfterSec) startRetryCooldown(err.retryAfterSec)
  } finally {
    loading.value = false
  }
}

const submitRecharge = async () => {
  if (!canSubmit.value || loading.value || retryCooldown.value > 0) return
  return submitKeyRecharge()
}

const showResultModal = (success, msg) => {
  resultSuccess.value = success
  resultMsg.value = msg
  showResult.value = true
  if (success) {
    displayKey.value = ''
    rawKey.value = ''
  }
}

const closeResult = () => {
  showResult.value = false
}
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.card-form {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-lg) var(--space-md) var(--space-md);
  border: 1px solid var(--border);
}

.form-icon {
  text-align: center;
  margin-bottom: var(--space-xs);
  color: var(--color-primary);
}

.form-desc {
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-base);
  margin-bottom: var(--space-lg);
}

.key-input-wrapper {
  position: relative;
  margin-bottom: var(--space-md);
}

.key-input {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  font-size: 16px;
  z-index: 2;
  cursor: text;
}

.key-blocks {
  display: flex;
  gap: var(--space-xs);
  justify-content: center;
}

.key-block {
  display: flex;
  gap: 2px;
  padding: var(--space-sm) var(--space-xs);
  background: var(--surface-sunken, #f2f3f7);
  border-radius: var(--radius-md);
  border: 2px solid var(--border-strong);
  transition: border-color var(--duration-base) var(--ease-standard),
    background-color var(--duration-base) var(--ease-standard);
}

.key-block.filled {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.key-char {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 28px;
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  font-family: var(--font-family-base, inherit);
  letter-spacing: 2px;
}

.key-char.placeholder {
  color: var(--text-hint);
}

.submit-btn {
  width: 100%;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，只缩高度与字号 */
  height: calc(48px * var(--ui-scale));
  margin-top: var(--space-xs);
  background: var(--gradient-primary);
  color: #fff;
  border: none;
  border-radius: var(--radius-pill);
  font-size: calc(var(--font-lg) * var(--ui-scale));
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  transition: opacity var(--duration-base) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.submit-btn:disabled,
.submit-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
  box-shadow: none;
}

.submit-btn:active:not(:disabled):not([disabled="true"]) {
  transform: scale(0.97);
}

.btn-loading {
  width: 18px;
  height: 18px;
  border: 2px solid rgba(255,255,255,0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.tips {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

.tip-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-xs);
}

.tip-dot {
  flex: none;
  font-size: var(--font-base);
  color: var(--color-primary);
  line-height: 1.6;
}

.tip-text {
  flex: 1;
  min-width: 0;
  font-size: var(--font-sm);
  color: var(--text-muted);
  line-height: 1.6;
}

/* 结果弹层容器由 CenterModal 提供，这里只留内容样式 */
.result-icon {
  text-align: center;
  margin-bottom: var(--space-xs);
  color: var(--color-danger);
}

.result-icon.success {
  color: var(--color-success);
}

.result-desc {
  font-size: var(--font-base);
  color: var(--text-secondary);
  text-align: center;
  line-height: 1.6;
}

.result-desc strong {
  color: var(--color-primary);
  font-size: var(--font-xl);
  font-weight: 700;
}

/* 弹层底部按钮：确认操作统一主色实心 */
.modal-btn {
  flex: 1;
  height: 44px;
  /* uni-button 默认 line-height 约 2.56em + 左右 padding，固定高度下文字会被顶到上沿 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  font-size: var(--font-lg);
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.modal-btn.confirm {
  color: #fff;
  font-weight: 600;
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.modal-btn.confirm:active {
  transform: scale(0.97);
}
/* 移动端表单说明统一 13px */
@media (max-width: 767px) {
  .form-desc {
    font-size: var(--font-sm);
  }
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
