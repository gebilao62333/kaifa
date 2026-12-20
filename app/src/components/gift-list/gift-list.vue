<template>
  <view class="gift-list-overlay" v-if="visible" @click.self="close">
    <view class="gift-list-panel">
      <view class="panel-header">
        <text class="panel-title"><AppIcon name="gift" :size="20" /> 发送礼物</text>
        <text class="panel-close" @click="close"><AppIcon name="x" :size="20" /></text>
      </view>

      <view class="gift-tabs">
        <text
          v-for="tab in tabs"
          :key="tab.id"
          :class="['tab-item', { active: activeTab === tab.id }]"
          @click="activeTab = tab.id"
        >
          {{ tab.name }}
        </text>
      </view>

      <view class="gift-grid">
        <view
          v-for="gift in currentGifts"
          :key="gift.id"
          :class="['gift-item', { selected: selectedGift?.id === gift.id, luxury: gift.giftType === 1 }]"
          @click="selectGift(gift)"
        >
          <view class="gift-icon">
            <SafeImage v-if="gift.icon" mode="aspectFit" class="gift-img" :src="gift.icon" :fallback="gift.name || '礼物'" />
            <text v-else>🎁</text>
            <text class="gift-badge" v-if="gift.giftType === 1">豪华</text>
            <text class="gift-badge vip-badge" v-else-if="gift.isVip">VIP</text>
          </view>
          <view class="gift-name">{{ gift.name }}</view>
          <view class="gift-price">
            <AppIcon class="coin-icon" name="coins" :size="12" />
            <text class="price-value">{{ gift.price }}</text>
          </view>
        </view>
      </view>

      <view class="panel-footer">
        <view class="balance-info">
          <text class="balance-label">金币余额</text>
          <text class="balance-value">{{ userBalance }}</text>
        </view>
        <view class="gift-count" v-if="selectedGift">
          <text class="count-label">x</text>
          <view class="count-control">
            <text class="count-btn" @click="decreaseCount">-</text>
            <text class="count-value">{{ giftCount }}</text>
            <text class="count-btn" @click="increaseCount">+</text>
          </view>
        </view>
        <button
          class="send-btn"
          :disabled="!selectedGift"
          @click="sendGift"
        >
          发送礼物
        </button>
      </view>

      <view class="gift-animation" v-if="showAnimation">
        <view class="animation-content">
          <image mode="aspectFit"
            v-if="animatingGift?.icon && /^https?:/.test(animatingGift.icon)"
            class="animation-icon-img"
            :src="animatingGift.icon"
            alt=""
          />
          <text v-else class="animation-icon">{{ animatingGift?.icon }}</text>
          <text class="animation-name">{{ animatingGift?.name }}</text>
          <text class="animation-count">x{{ animatingCount }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import giftService from '../../services/giftService'
import { toast } from '../../composables/useToast'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  userBalance: {
    type: Number,
    default: 128.50
  },
  receiverId: {
    type: [String, Number],
    default: ''
  }
})

const emit = defineEmits(['close', 'send'])

const activeTab = ref('all')
const selectedGift = ref(null)
const giftCount = ref(1)
const showAnimation = ref(false)
const animatingGift = ref(null)
const animatingCount = ref(0)

const tabs = [
  { id: 'all', name: '全部' },
  { id: 'popular', name: '热门' },
  { id: 'luxury', name: '豪华' }
]

const gifts = ref([])

// 接口失败时的兜底数据
const fallbackGifts = [
  { id: 1, icon: '🌹', name: '玫瑰', price: 10, giftType: 0, isVip: 0 },
  { id: 2, icon: '🍫', name: '巧克力', price: 20, giftType: 0, isVip: 0 },
  { id: 3, icon: '🎀', name: '蝴蝶结', price: 30, giftType: 0, isVip: 0 },
  { id: 4, icon: '💎', name: '钻石', price: 50, giftType: 0, isVip: 1 },
  { id: 5, icon: '👑', name: '皇冠', price: 100, giftType: 0, isVip: 1 },
  { id: 6, icon: '🚀', name: '火箭', price: 200, giftType: 0, isVip: 0 },
  { id: 7, icon: '🏎️', name: '豪华跑车', price: 500, giftType: 1, isVip: 1 },
  { id: 8, icon: '✈️', name: '豪华飞机', price: 800, giftType: 1, isVip: 1 },
  { id: 9, icon: '🚀', name: '飞船', price: 1000, giftType: 1, isVip: 1 }
]

const loadGifts = async () => {
  try {
    const res = await giftService.getGiftList()
    const list = res?.data || []
    if (list.length > 0) {
      gifts.value = list.map(item => ({
        id: item.giftId,
        icon: item.image || '',
        name: item.name,
        price: Number(item.goldCoins),
        giftType: Number(item.giftType) || 0,
        isVip: Number(item.isVip) || 0,
        animation: item.animation || ''
      }))
    } else {
      gifts.value = fallbackGifts
    }
  } catch (e) {
    gifts.value = fallbackGifts
  }
}

const currentGifts = computed(() => {
  if (activeTab.value === 'all') return gifts.value
  const type = activeTab.value === 'luxury' ? 1 : 0
  return gifts.value.filter(g => g.giftType === type)
})

onMounted(loadGifts)

const totalPrice = computed(() => {
  if (!selectedGift.value) return 0
  return selectedGift.value.price * giftCount.value
})

watch(() => props.visible, (newVal) => {
  if (!newVal) {
    selectedGift.value = null
    giftCount.value = 1
  }
})

const selectGift = (gift) => {
  selectedGift.value = gift
  giftCount.value = 1
}

const decreaseCount = () => {
  if (giftCount.value > 1) {
    giftCount.value--
  }
}

const increaseCount = () => {
  const maxCount = Math.floor(props.userBalance / selectedGift.value.price)
  if (giftCount.value < maxCount) {
    giftCount.value++
  }
}

const close = () => {
  emit('close')
}

const sendGift = () => {
  if (!selectedGift.value) return

  if (totalPrice.value > props.userBalance) {
    toast.error('金币不足，请先充值')
    return
  }

  animatingGift.value = selectedGift.value
  animatingCount.value = giftCount.value
  showAnimation.value = true

  emit('send', {
    gift: selectedGift.value,
    count: giftCount.value,
    totalPrice: totalPrice.value,
    receiverId: props.receiverId,
    giftType: selectedGift.value.giftType || 0,
    isVip: selectedGift.value.isVip || 0,
    animation: selectedGift.value.animation || ''
  })

  setTimeout(() => {
    showAnimation.value = false
    selectedGift.value = null
    giftCount.value = 1
    close()
  }, 1500)
}
</script>

<style scoped>
.gift-list-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 100;
}

.gift-list-panel {
  width: 100%;
  max-width: var(--layout-max-width-pc, 650px);
  background: linear-gradient(180deg, #1a1a2e 0%, #16213e 100%);
  border-radius: 20px 20px 0 0;
  max-height: 70vh;
  overflow: hidden;
  position: relative;
  display: flex;
  flex-direction: column;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  flex: 0 0 auto;
}

.panel-title {
  font-size: 18px;
  font-weight: bold;
  color: white;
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
  margin: -10px -10px -10px 0;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  touch-action: manipulation;
}

.panel-close:hover {
  color: white;
}

.gift-tabs {
  display: flex;
  padding: 16px 20px;
  gap: 16px;
  flex: 0 0 auto;
}

.tab-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 等分胶囊 Tab：宽度由 flex 撑满，只缩高度与字号到 80% */
  min-height: calc(44px * var(--ui-scale));
  padding: 0 0;
  font-size: calc(14px * var(--ui-scale));
  color: rgba(255, 255, 255, 0.6);
  border-radius: 22px;
  cursor: pointer;
  touch-action: manipulation;
  transition: all 0.3s;
}

.tab-item.active {
  background: var(--gradient-primary);
  color: white;
}

.gift-grid {
  display: grid;
  /* minmax(0,1fr)：礼物名/价格的 min-content 不能把 4 列撑出面板宽度 */
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  padding: 16px 20px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.gift-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 8px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 12px;
  cursor: pointer;
  border: 2px solid transparent;
  transition: all 0.3s;
}

.gift-item:hover {
  background: rgba(255, 255, 255, 0.1);
}

.gift-item.selected {
  border-color: var(--color-primary);
  background: rgba(102, 126, 234, 0.2);
}

.gift-item.luxury {
  border-color: rgba(255, 215, 0, 0.4);
  background: linear-gradient(180deg, rgba(255, 215, 0, 0.12) 0%, rgba(255, 180, 0, 0.05) 100%);
}

.gift-item.luxury.selected {
  border-color: #ffd700;
  box-shadow: 0 0 12px rgba(255, 215, 0, 0.5);
}

.gift-icon {
  position: relative;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 36px;
  margin-bottom: 8px;
}

.gift-img {
  width: 44px;
  height: 44px;
  object-fit: contain;
  border-radius: 8px;
}

.gift-badge {
  position: absolute;
  top: -8px;
  right: -14px;
  font-size: 12px;
  color: #fff;
  background: linear-gradient(135deg, #ffd700, #ff9d00);
  padding: 1px 5px;
  border-radius: 8px;
  font-weight: bold;
  white-space: nowrap;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
}

.gift-badge.vip-badge {
  background: linear-gradient(135deg, #a855f7, #6366f1);
}

.gift-name {
  font-size: 13px;
  color: white;
  margin-bottom: 4px;
}

.gift-price {
  display: flex;
  align-items: center;
  gap: 2px;
}

.coin-icon {
  display: flex;
  align-items: center;
  color: #ffd700;
}

.price-value {
  font-size: 12px;
  color: #ffd700;
  font-weight: bold;
}

.panel-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  background: rgba(0, 0, 0, 0.3);
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  padding-bottom: calc(16px + env(safe-area-inset-bottom));
  flex: 0 0 auto;
}

.balance-info {
  display: flex;
  flex-direction: column;
  flex: none;
}

.balance-label {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}

.balance-value {
  font-size: 16px;
  color: #ffd700;
  font-weight: bold;
}

.gift-count {
  display: flex;
  align-items: center;
  margin-left: 20px;
  gap: 8px;
}

.count-label {
  font-size: 14px;
  color: white;
}

.count-control {
  display: flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  overflow: hidden;
}

.count-btn {
  position: relative;
  /* 数量加减热区 44×44（视觉按键仍为 44 宽 × 32 高 + 上下透明扩展） */
  width: 44px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  color: white;
  cursor: pointer;
  touch-action: manipulation;
}

/* 视觉保持 32px，热区扩到 44px，不额外撑宽底部操作栏 */
.count-btn::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: -6px;
  bottom: -6px;
}

.count-btn:hover {
  background: rgba(255, 255, 255, 0.1);
}

.count-value {
  width: 40px;
  text-align: center;
  font-size: 14px;
  color: white;
}

.send-btn {
  flex: 1;
  margin-left: auto;
  background: var(--gradient-primary);
  color: white;
  border: none;
  padding: 12px 32px;
  border-radius: 24px;
  font-size: var(--font-base);
  font-weight: bold;
  white-space: nowrap;
  cursor: pointer;
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.send-btn:disabled,
.send-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
}

.send-btn:not(:disabled):not([disabled="true"]):hover {
  transform: scale(1.02);
}

.gift-animation {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 10;
}

.animation-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: giftFloat 1.5s ease-out forwards;
}

.animation-icon {
  font-size: 80px;
  animation: giftBounce 0.5s ease-in-out infinite;
}

.animation-icon-img {
  width: 80px;
  height: 80px;
  object-fit: contain;
  animation: giftBounce 0.5s ease-in-out infinite;
}

.animation-name {
  font-size: 18px;
  color: white;
  font-weight: bold;
  margin-top: 8px;
}

.animation-count {
  font-size: 24px;
  color: #ffd700;
  font-weight: bold;
}

@keyframes giftFloat {
  0% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.5);
  }
  50% {
    opacity: 1;
    transform: translate(-50%, -80%) scale(1.2);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -120%) scale(1);
  }
}

@keyframes giftBounce {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-10px);
  }
}

/* 320 窄屏：收紧宫格间距与图标尺寸，保证第 4 列完整可见。
   放在文件末尾，确保覆盖上方同优先级的 .gift-item/.gift-icon 基础尺寸 */
@media (max-width: 359px) {
  .gift-grid {
    gap: 10px;
    padding: 14px 12px;
  }

  .gift-item {
    padding: 10px 4px;
  }

  .gift-icon,
  .gift-img {
    width: 40px;
    height: 40px;
  }
}

/* 手机端：选中礼物后「余额 + 数量控件 + 发送按钮」单行放不下，
   发送按钮换到第二行并铺满，避免文案被压成两行或横向溢出 */
@media (max-width: 767px) {
  .panel-footer {
    flex-wrap: wrap;
    row-gap: 10px;
  }

  .balance-info {
    flex: 1 1 auto;
  }

  .gift-count {
    margin-left: auto;
  }

  .send-btn {
    flex: 1 0 100%;
    margin-left: 0;
  }
}
</style>
