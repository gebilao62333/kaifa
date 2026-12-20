<template>
  <view class="redpacket-overlay" v-if="visible" @click.self="close">
    <view class="redpacket-panel">
      <view class="panel-header">
        <view class="header-decoration">
          <AppIcon name="sparkles" :size="18" />
          <AppIcon name="sparkles" :size="18" />
        </view>
        <text class="panel-title"><AppIcon name="red-packet" :size="20" /> 发红包</text>
        <text class="panel-close" @click="close"><AppIcon name="x" :size="20" /></text>
      </view>

      <view class="redpacket-decoration">
        <AppIcon name="sparkles" :size="14" />
        <AppIcon name="star-filled" :size="14" />
        <AppIcon name="sparkles" :size="14" />
      </view>

      <view class="input-section">
        <view class="amount-card">
          <view class="amount-input-wrap">
            <AppIcon class="amount-label" name="coins" :size="32" />
            <input name="amount" 
              class="amount-input" 
              type="number" 
              v-model="amount" 
              placeholder="0.00"
              @keyup.enter="sendRedPacket"
              step="0.01"
              min="0.01"
            />
          </view>
          <text class="amount-hint">金币余额：{{ userBalance.toFixed(2) }}</text>
        </view>
      </view>

      <view class="message-section">
        <text class="section-label">祝福语</text>
        <input name="message" 
          class="message-input" 
          type="text" 
          v-model="message" 
          placeholder="恭喜发财，大吉大利"
          maxlength="20"
        />
        <view class="quick-phrases">
          <text 
            v-for="(phrase, index) in quickPhrases" 
            :key="index" 
            class="quick-phrase"
            @click="selectPhrase(phrase)"
          >
            {{ phrase }}
          </text>
        </view>
      </view>

      <view class="send-section">
        <view 
          class="send-btn" 
          :class="{ disabled: !canSend, loading: isLoading }" 
          @click="sendRedPacket"
        >
          <AppIcon v-if="isLoading" class="loading-icon" name="refresh" :size="18" />
          <AppIcon v-else class="btn-icon" name="red-packet" :size="18" />
          <text class="btn-text">{{ isLoading ? '发送中…' : '发红包' }}</text>
        </view>
      </view>

      <view class="success-overlay" v-if="showSuccess">
        <view class="success-content">
          <AppIcon class="success-icon" name="party" :size="64" style="color:#d62929" />
          <text class="success-text">发送成功</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { ref, computed, watch } from 'vue'
import { giftService } from '@/services/giftService'
import { newIdempotencyKey } from '@/common/common'
import { toast } from '@/composables/useToast'
import AppIcon from '@/components/AppIcon.vue'

export default {
  name: 'RedPacketPanel',
  components: { AppIcon },
  props: {
    visible: {
      type: Boolean,
      default: false
    },
    userBalance: {
      type: Number,
      default: 0
    },
    receiverId: {
      type: [String, Number],
      default: ''
    }
  },
  emits: ['close', 'send'],
  setup(props, { emit }) {
    const amount = ref('')
    const message = ref('恭喜发财，大吉大利')
    const isLoading = ref(false)
    const showSuccess = ref(false)
    // 审计 B-22：一次「提交会话」一个幂等键——发送失败重试沿用同一键（服务端回放首次
    // 结果，不重复扣款）；发送成功后立即换新键，保证下一个红包是独立提交
    const idemKey = ref(newIdempotencyKey())
    const quickPhrases = [
      '恭喜发财',
      '大吉大利',
      '万事如意',
      '财源广进',
      '新年快乐',
      '生日快乐'
    ]

    const canSend = computed(() => {
      const num = parseFloat(amount.value) || 0
      return props.receiverId && num > 0 && num <= props.userBalance && !isLoading.value
    })

    const selectPhrase = (phrase) => {
      message.value = phrase
    }

    const sendRedPacket = async () => {
      if (!canSend.value) return

      if (!props.receiverId) {
        toast.error('请选择接收者')
        return
      }

      const num = parseFloat(amount.value) || 0
      
      if (!amount.value || num <= 0) {
        toast.error('请输入红包金额')
        return
      }

      if (num > props.userBalance) {
        toast.error('余额不足')
        return
      }

      const amountFixed = parseFloat(num.toFixed(2))

      isLoading.value = true

      const res = await giftService.sendRedPacket(amountFixed, 1, 0, props.receiverId, message.value, idemKey.value)

      isLoading.value = false

      if (res.code === 200) {
        // 成功后换新幂等键：下一个红包必须被服务端视为全新提交
        idemKey.value = newIdempotencyKey()
        showSuccess.value = true
        setTimeout(() => {
          emit('send', {
            type: 'normal',
            amount: amountFixed,
            count: 1,
            message: message.value,
            // C-1：领取需要 packetNo；服务端 send 响应已返回，随事件透传给聊天页
            packetNo: (res.data && res.data.packetNo) || ''
          })
          close()
        }, 1500)
      } else {
        toast.error(res.message || '红包发送失败，请稍后重试')
      }
    }

    const close = () => {
      amount.value = ''
      message.value = '恭喜发财，大吉大利'
      showSuccess.value = false
      emit('close')
    }

    watch(() => props.visible, (newVal) => {
      if (!newVal) {
        amount.value = ''
        message.value = '恭喜发财，大吉大利'
        isLoading.value = false
        showSuccess.value = false
      }
    })

    return {
      amount,
      message,
      quickPhrases,
      canSend,
      isLoading,
      showSuccess,
      selectPhrase,
      sendRedPacket,
      close
    }
  }
}
</script>

<style scoped>
.redpacket-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.65);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 1000;
  animation: fadeIn 0.3s ease;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

.redpacket-panel {
  width: 100%;
  max-width: none;
  background: var(--surface, #fff);
  border-radius: 24px 24px 0 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  animation: slideUp 0.28s cubic-bezier(0.22, 0.61, 0.36, 1);
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.2);
  position: relative;
  max-height: 85vh;
  overflow-y: auto;
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(100%); }
  to { opacity: 1; transform: translateY(0); }
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 20px 12px;
  background: linear-gradient(135deg, #d62929 0%, #c9184a 50%, #ff6b6b 100%);
  position: relative;
  border-radius: 24px 24px 0 0;
}

.header-decoration {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 12px;
}

.header-decoration svg {
  color: #ffe08a;
  animation: sparkle 1s ease-in-out infinite;
}

.header-decoration svg:nth-child(2) {
  animation-delay: 0.5s;
}

@keyframes sparkle {
  0%, 100% { opacity: 0.6; transform: scale(1); }
  50% { opacity: 1; transform: scale(1.2); }
}

.panel-title {
  font-size: 18px;
  font-weight: bold;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  display: flex;
  align-items: center;
  gap: 6px;
}

.panel-close {
  display: flex;
  align-items: center;
  justify-content: center;
  /* 关闭按钮热区 44×44 */
  width: 44px;
  height: 44px;
  margin: -6px -6px -6px 0;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
  padding: 0;
  touch-action: manipulation;
}

.redpacket-decoration {
  display: flex;
  justify-content: center;
  gap: 6px;
  padding: 6px 20px;
  background: var(--color-danger-soft, #fef2f2);
}

.redpacket-decoration svg {
  color: #f87171;
  animation: bounce 1.5s ease-in-out infinite;
}

.redpacket-decoration svg:nth-child(2) {
  animation-delay: 0.3s;
}

.redpacket-decoration svg:nth-child(3) {
  animation-delay: 0.6s;
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}

.input-section {
  padding: 20px 16px;
}

.amount-card {
  background: var(--color-warning-soft, #fff7ed);
  border: 2px dashed var(--color-warning-soft);
  border-radius: 12px;
  padding: 24px 16px;
  text-align: center;
  margin-bottom: 16px;
}

.amount-input-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.amount-label {
  display: flex;
  align-items: center;
  color: #dc2626;
}

.amount-input {
  font-size: 48px;
  font-weight: bold;
  color: #dc2626;
  text-align: left;
  border: none;
  outline: none;
  background: transparent;
  width: 180px;
  height: 60px;
  line-height: 60px;
  font-family: var(--font-family-base, inherit);
}

.amount-input::placeholder {
  color: #fed7aa;
}

.amount-hint {
  display: block;
  text-align: center;
  font-size: 13px;
  color: var(--text-muted, #9ca3af);
  margin-top: 12px;
}

.message-section {
  padding: 0 16px 16px;
}

.section-label {
  display: block;
  font-size: 14px;
  color: var(--text-primary, #374151);
  margin-bottom: 12px;
  font-weight: 500;
}

.message-input {
  width: 100%;
  /* 祝福语输入热区 44px（uni-input 外层需显式高度） */
  height: 44px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: var(--font-base);
  outline: none;
  background: var(--surface-sunken, #fafafa);
  box-sizing: border-box;
}

.message-input:focus {
  border-color: #f87171;
  background: var(--surface, #fff);
}

.quick-phrases {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.quick-phrase {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 14px;
  background: var(--color-warning-soft, #fef3c7);
  border-radius: 22px;
  font-size: 13px;
  color: var(--color-warning, #d97706);
  cursor: pointer;
  touch-action: manipulation;
  transition: all 0.2s;
}

.quick-phrase:hover {
  background: var(--color-warning-soft, #fde68a);
}

.send-section {
  padding: 16px;
}

.send-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 16px;
  background: linear-gradient(135deg, #d62929 0%, #c9184a 50%, #ff6b6b 100%);
  border-radius: 30px;
  color: #fff;
  font-size: var(--font-xl);
  font-weight: bold;
  cursor: pointer;
  transition: all 0.3s;
  box-shadow: 0 4px 20px rgba(214, 41, 41, 0.4);
  box-sizing: border-box;
}

.send-btn:hover:not(.disabled):not(.loading) {
  transform: translateY(-2px);
  box-shadow: 0 6px 24px rgba(214, 41, 41, 0.5);
}

.send-btn.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.send-btn.loading {
  opacity: 0.8;
}

.loading-icon {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.btn-text {
  letter-spacing: 2px;
}

.success-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(255, 255, 255, 0.95);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 24px;
  animation: fadeIn 0.3s ease;
  z-index: 10;
}

.success-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.success-icon {
  animation: bounce 0.6s ease;
}

.success-text {
  font-size: var(--font-xl);
  font-weight: bold;
  color: var(--text-primary, #1f2937);
}
</style>
