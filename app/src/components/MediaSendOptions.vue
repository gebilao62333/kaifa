<template>
  <transition name="media-sheet" @after-leave="restoreBodyScroll">
    <view v-if="visible" class="media-options-mask" @click.self="onCancel">
      <view class="media-options" @click.stop>
        <view class="mo-header">
          <text class="mo-title">{{ titleText }}</text>
          <view class="mo-close" @click="onCancel"><AppIcon name="x" :size="18" /></view>
        </view>

        <view class="mo-body">
          <!-- 还没选文件时显示选择入口；已选则显示缩略图与元数据 -->
          <view v-if="!hasFile" class="mo-preview mo-pick" @click="pickCurrent">
            <view class="mo-thumb mo-thumb-empty">
              <AppIcon :name="isVideo ? 'video' : 'image'" :size="24" />
            </view>
            <view class="mo-meta">
              <text class="mo-name">点击选择{{ isVideo ? '视频' : '图片' }}</text>
              <text class="mo-sub">{{ isVideo ? '支持 MP4 / MOV 等视频' : '支持 JPG / PNG / GIF 等图片' }}</text>
            </view>
          </view>
          <view v-else class="mo-preview" @click="pickCurrent">
            <image v-if="isImage" class="mo-thumb" :src="previewUrl" mode="aspectFill" />
            <view v-else class="mo-thumb mo-thumb-video">
              <AppIcon name="video" :size="26" />
            </view>
            <view class="mo-meta">
              <text class="mo-name">{{ fileName || (isVideo ? '视频' : '图片') }}</text>
              <text class="mo-sub">
                {{ sizeText }}<text v-if="dimensionText"> · {{ dimensionText }}</text>
                <text v-if="isVideo && durationText"> · {{ durationText }}</text>
              </text>
            </view>
            <text class="mo-reselect">重新选择</text>
          </view>

          <!-- 原图/原视频：视频无法在客户端无损压缩，固定按原视频上传 -->
          <view class="mo-row">
            <view class="mo-row-main">
              <AppIcon :name="isVideo ? 'video' : 'image'" :size="18" />
              <view class="mo-row-text">
                <text class="mo-row-title">{{ isVideo ? '原视频上传' : '原图上传' }}</text>
                <text class="mo-row-desc">{{ isVideo ? '关闭后按压缩画质发送，速度更快' : '关闭后将压缩画质以加快发送' }}</text>
              </view>
            </view>
            <view
              class="mo-switch"
              :class="{ on: original }"
              @click="toggleOriginal"
            >
              <text class="mo-switch-dot"></text>
            </view>
          </view>

          <!-- 阅后即焚：与付费查看互斥（焚毁内容不可退款） -->
          <view class="mo-row">
            <view class="mo-row-main">
              <AppIcon name="flame" :size="18" />
              <view class="mo-row-text">
                <text class="mo-row-title">阅后即焚</text>
                <text class="mo-row-desc">对方仅可查看 1 次，看完双方均不可再见</text>
              </view>
            </view>
            <view class="mo-switch" :class="{ on: burnAfterRead }" @click="toggleBurn">
              <text class="mo-switch-dot"></text>
            </view>
          </view>

          <!-- 付费查看：与阅后即焚互斥，需自定义金额 -->
          <view class="mo-row">
            <view class="mo-row-main">
              <AppIcon name="coins" :size="18" />
              <view class="mo-row-text">
                <text class="mo-row-title">付费查看</text>
                <text class="mo-row-desc">对方支付金币后方可解锁查看</text>
              </view>
            </view>
            <view class="mo-switch" :class="{ on: paid }" @click="togglePaid">
              <text class="mo-switch-dot"></text>
            </view>
          </view>

          <view v-if="paid" class="mo-price">
            <text class="mo-price-label">设置金额</text>
            <view class="mo-price-input">
              <input
                class="mo-input"
                type="digit"
                v-model="priceText"
                placeholder="0.00"
                maxlength="7"
              />
              <text class="mo-unit">金币</text>
            </view>
          </view>

          <view v-if="errorText" class="mo-error">{{ errorText }}</view>
        </view>

        <view class="mo-footer">
          <view class="mo-btn mo-btn-cancel" @click="onCancel">取消</view>
          <view class="mo-btn mo-btn-send" @click="onConfirm">发送</view>
        </view>
      </view>
    </view>
  </transition>
</template>

<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  // image | video
  mediaType: { type: String, default: 'image' },
  previewUrl: { type: String, default: '' },
  fileName: { type: String, default: '' },
  fileSize: { type: Number, default: 0 },
  width: { type: Number, default: 0 },
  height: { type: Number, default: 0 },
  duration: { type: Number, default: 0 }
})

const emit = defineEmits(['cancel', 'confirm', 'pick'])

// 与后端 chatService.normalizeMediaExtra 的区间保持一致
const MIN_PRICE = 0.01
const MAX_PRICE = 9999

const currentType = ref(props.mediaType)
const isImage = computed(() => currentType.value === 'image')
const isVideo = computed(() => currentType.value === 'video')
const hasFile = computed(() => !!props.previewUrl)

const original = ref(true)
const burnAfterRead = ref(false)
const paid = ref(false)
// 金额不再预填，由发送方自己填（占位提示 0.00）
const priceText = ref('')
const errorText = ref('')

const titleText = computed(() => (isVideo.value ? '发送视频' : '发送图片'))

// 每次打开都回到默认态
watch(() => props.visible, (v) => {
  if (!v) return
  currentType.value = props.mediaType
  original.value = true
  priceText.value = ''
  errorText.value = ''
  burnAfterRead.value = false
  paid.value = false
})

// 全屏弹层打开时锁定 body 滚动，滑出动画结束后恢复，避免页面右侧滚动条闪动
const originalBodyOverflow = ref('')
const restoreBodyScroll = () => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = originalBodyOverflow.value
  document.documentElement.style.overflow = ''
}
watch(() => props.visible, (v) => {
  if (typeof document === 'undefined') return
  if (v) {
    originalBodyOverflow.value = document.body.style.overflow || ''
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
  }
})

onUnmounted(() => {
  restoreBodyScroll()
})

watch(() => props.mediaType, (t) => {
  if (t) currentType.value = t
})

const pickCurrent = () => {
  emit('pick', currentType.value)
}

const sizeText = computed(() => {
  const size = Number(props.fileSize) || 0
  if (!size) return '未知大小'
  if (size >= 1024 * 1024) return (size / 1024 / 1024).toFixed(1) + 'MB'
  return Math.max(1, Math.round(size / 1024)) + 'KB'
})

const dimensionText = computed(() => {
  if (!props.width || !props.height) return ''
  return `${props.width}×${props.height}`
})

const durationText = computed(() => {
  const total = Math.round(Number(props.duration) || 0)
  if (!total) return ''
  const mm = Math.floor(total / 60).toString().padStart(2, '0')
  const ss = (total % 60).toString().padStart(2, '0')
  return `${mm}:${ss}`
})

const toggleOriginal = () => {
  original.value = !original.value
}

const toggleBurn = () => {
  burnAfterRead.value = !burnAfterRead.value
  if (burnAfterRead.value) paid.value = false
}

const togglePaid = () => {
  paid.value = !paid.value
  if (paid.value) burnAfterRead.value = false
}

const onCancel = () => {
  emit('cancel')
}

const onConfirm = () => {
  if (!hasFile.value) {
    errorText.value = '请先选择' + (isVideo.value ? '视频' : '图片')
    return
  }
  let payPrice = 0
  if (paid.value) {
    if (!String(priceText.value).trim()) {
      errorText.value = '请输入金额'
      return
    }
    const price = Number(priceText.value)
    if (!Number.isFinite(price) || price <= 0) {
      errorText.value = '请输入大于 0 的金额'
      return
    }
    if (price < MIN_PRICE || price > MAX_PRICE) {
      errorText.value = `金额需在 ${MIN_PRICE}～${MAX_PRICE} 金币之间`
      return
    }
    // 与后端一致：只保留两位小数
    payPrice = Math.round(price * 100) / 100
  }
  errorText.value = ''
  emit('confirm', {
    original: original.value,
    burnAfterRead: burnAfterRead.value,
    payPrice
  })
}
</script>

<style scoped>
.media-options-mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  /* 弹层贴在页面底部 */
  align-items: flex-end;
  justify-content: center;
  padding: 0;
  box-sizing: border-box;
  overflow: hidden;
  z-index: 1200;
}

.media-options {
  width: 100%;
  height: 500px;
  max-height: 100%;
  max-width: none;
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  padding: 16px;
  padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* 与「+」功能面板一致：从底部滑入 / 滑出，遮罩淡入淡出 */
.media-sheet-enter-active,
.media-sheet-leave-active {
  transition: opacity 0.2s ease;
}

.media-sheet-enter-active .media-options,
.media-sheet-leave-active .media-options {
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.media-sheet-enter-from,
.media-sheet-leave-to {
  opacity: 0;
}

.media-sheet-enter-from .media-options,
.media-sheet-leave-to .media-options {
  transform: translateY(100%);
}

.mo-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.mo-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.mo-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary, #222222);
}

.mo-close {
  color: var(--text-muted);
}

.mo-preview {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
  background: var(--surface-sunken, #f7f7f9);
  border-radius: 10px;
  margin-bottom: 12px;
}

.mo-pick {
  border: 1px dashed var(--border-strong);
  background: var(--surface-sunken, #fbfbfd);
}

.mo-thumb {
  width: 52px;
  height: 52px;
  border-radius: 8px;
  background: var(--surface-sunken, #e6e6ea);
  flex-shrink: 0;
}

.mo-thumb-empty,
.mo-thumb-video {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #8a8a94;
}

.mo-thumb-empty {
  background: var(--surface-sunken, #ededf2);
}

.mo-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

.mo-name {
  font-size: 14px;
  color: var(--text-primary, #222222);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mo-sub {
  font-size: 12px;
  color: var(--text-muted);
}

.mo-reselect {
  font-size: 12px;
  color: var(--color-price);
  flex-shrink: 0;
}

.mo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 2px;
  border-bottom: 1px solid var(--divider);
}

.mo-row-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.mo-row-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mo-row-title {
  font-size: 14px;
  color: var(--text-primary, #222222);
}

.mo-row-desc {
  font-size: 12px;
  color: var(--text-muted);
}

.mo-switch {
  width: 44px;
  height: 26px;
  border-radius: 13px;
  background: var(--surface-sunken, #dcdce2);
  position: relative;
  transition: background 0.2s;
  flex-shrink: 0;
}

.mo-switch.on {
  background: #ff6b6b;
}

.mo-switch-dot {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--surface, #fff);
  transition: left 0.2s;
}

.mo-switch.on .mo-switch-dot {
  left: 21px;
}

.mo-price {
  padding: 12px 2px 4px;
}

.mo-price-label {
  font-size: 13px;
  color: var(--text-secondary);
}

.mo-price-input {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
}

.mo-input {
  flex: 1;
  font-size: 16px;
  color: var(--text-primary, #222222);
  border: none;
  outline: none;
  background: transparent;
}

.mo-unit {
  font-size: 13px;
  color: var(--text-muted);
}

.mo-error {
  margin-top: 8px;
  font-size: 12px;
  color: #f5222d;
}

.mo-footer {
  display: flex;
  gap: 10px;
  margin-top: 12px;
  flex-shrink: 0;
}

.mo-btn {
  flex: 1;
  /* 等分胶囊按钮：宽度由 flex 撑满，只缩高度与字号到 80% */
  height: calc(44px * var(--ui-scale));
  border-radius: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(var(--font-base) * var(--ui-scale));
}

.mo-btn-cancel {
  background: var(--surface-sunken, #f2f2f5);
  color: var(--text-secondary);
}

.mo-btn-send {
  background: #ff6b6b;
  color: #fff;
  font-weight: 600;
}
</style>
