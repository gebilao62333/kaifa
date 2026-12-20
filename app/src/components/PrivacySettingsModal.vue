<template>
  <!-- 隐私设置弹窗：自「我的」九宫格与设置页共用，状态/持久化全部内聚在本组件 -->
  <view class="modal" v-if="modelValue" @click.self="close">
    <view class="modal-content">
      <view class="modal-title">
        <view class="modal-close" role="button" tabindex="0" aria-label="关闭" @click="close" @keydown.enter.prevent="close">
          <AppIcon name="x" :size="16" />
        </view>
        <text>隐私设置</text>
      </view>
      <view class="modal-body">
        <view class="setting-item">
          <text class="setting-text">显示在线状态</text>
          <view class="switch" :class="{ active: privacy.showOnline }" @click="privacy.showOnline = !privacy.showOnline"></view>
        </view>
        <view class="setting-item">
          <text class="setting-text">显示位置信息</text>
          <view class="switch" :class="{ active: privacy.showLocation }" @click="privacy.showLocation = !privacy.showLocation"></view>
        </view>
        <view class="setting-item">
          <text class="setting-text">允许访客记录</text>
          <view class="switch" :class="{ active: privacy.allowVisit }" @click="privacy.allowVisit = !privacy.allowVisit"></view>
        </view>
        <view class="setting-item">
          <text class="setting-text">允许被搜索</text>
          <view class="switch" :class="{ active: privacy.allowSearch }" @click="privacy.allowSearch = !privacy.allowSearch"></view>
        </view>
        <view class="setting-item">
          <text class="setting-text">时间自动撤回</text>
          <view class="select-wrap" @click="openPicker('recall')">
            <text class="select-value" :class="{ muted: privacy.autoRecall === 0 }">{{ recallTimeOptions.find(o => o.value === privacy.autoRecall)?.label || '关闭' }}</text>
            <AppIcon class="select-arrow" name="chevron-right" :size="14" />
          </view>
        </view>
        <view class="setting-item">
          <text class="setting-text">已读自动销毁</text>
          <view class="select-wrap" @click="openPicker('destroy')">
            <text class="select-value" :class="{ muted: privacy.autoDestroy === 0 }">{{ destroyTimeOptions.find(o => o.value === privacy.autoDestroy)?.label || '关闭' }}</text>
            <AppIcon class="select-arrow" name="chevron-right" :size="14" />
          </view>
        </view>
      </view>
      <view class="modal-footer">
        <button class="modal-btn cancel" @click="close">取消</button>
        <button class="modal-btn confirm" @click="savePrivacy">保存</button>
      </view>
    </view>
  </view>

  <!-- 档位选择：底部抽屉（原实现是 280px 宽、撑满高度的白色竖条贴边显示，改为遮罩 + 底部滑入） -->
  <transition name="picker">
    <view class="picker" v-if="pickerVisible" @click.self="closePicker">
      <view class="picker-mask" @click="closePicker"></view>
      <view class="picker-sheet">
        <view class="picker-header">
          <text class="picker-title">{{ pickerTitle }}</text>
          <view class="picker-close" role="button" aria-label="关闭" @click="closePicker">
            <AppIcon name="x" :size="16" />
          </view>
        </view>
        <view class="picker-list">
          <view
            v-for="option in pickerOptions"
            :key="option.value"
            class="picker-option"
            :class="{ active: pickerValue === option.value }"
            @click="selectPickerOption(option.value)"
          >
            <text class="picker-label">{{ option.label }}</text>
            <AppIcon v-if="pickerValue === option.value" class="picker-check" name="check" :size="16" />
          </view>
        </view>
      </view>
    </view>
  </transition>
</template>

<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import AppIcon from './AppIcon.vue'
import userPrefService from '../services/userPrefService'
import { getItem, setItem } from '../common/storage'
import { toast } from '../composables/useToast'
import { useFullscreenOverlay } from '../composables/useFullscreenOverlay'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])

// 全屏弹窗打开时隐藏底部导航（BottomNav 在 uni-app 的 transform stacking context 之外，z-index 盖不住）
useFullscreenOverlay(computed(() => !!props.modelValue))

// 档位选择抽屉：pickerType 决定展示哪组档位（recall=自动撤回 / destroy=已读销毁）
const pickerType = ref('')
const pickerVisible = ref(false)

const closePicker = () => {
  pickerVisible.value = false
}

const close = () => {
  closePicker()
  emit('update:modelValue', false)
}

const privacy = ref({
  showOnline: true,
  showLocation: true,
  allowVisit: true,
  allowSearch: true,
  autoRecall: 0,
  autoDestroy: 0
})

const recallTimeOptions = [
  { label: '关闭', value: 0 },
  { label: '30秒后', value: 30 },
  { label: '1分钟后', value: 60 },
  { label: '2分钟后', value: 120 },
  { label: '3分钟后', value: 180 },
  { label: '5分钟后', value: 300 }
]

const destroyTimeOptions = [
  { label: '关闭', value: 0 },
  { label: '20秒后', value: 20 },
  { label: '30秒后', value: 30 },
  { label: '1分钟后', value: 60 }
]

// 历史档位（5/10/300 秒）已下线：加载时归一到当前档位，避免弹窗显示空值
const normalizeDestroySeconds = (value) => {
  const seconds = Number(value) || 0
  if (destroyTimeOptions.some((o) => o.value === seconds)) return seconds
  if (seconds <= 0) return 0
  if (seconds <= 20) return 20
  return 60
}

const pickerOptions = computed(() => (pickerType.value === 'recall' ? recallTimeOptions : destroyTimeOptions))
const pickerTitle = computed(() => (pickerType.value === 'recall' ? '时间自动撤回' : '已读自动销毁'))
const pickerValue = computed(() => (pickerType.value === 'recall' ? privacy.value.autoRecall : privacy.value.autoDestroy))

const openPicker = (type) => {
  pickerType.value = type
  pickerVisible.value = true
}

const selectPickerOption = (value) => {
  if (pickerType.value === 'recall') privacy.value.autoRecall = value
  else privacy.value.autoDestroy = value
  closePicker()
}

// 每次打开弹窗都拉取最新值：本地只作离线兜底，服务端偏好（跨设备）优先
const loadPrivacy = async () => {
  const savedPrivacy = getItem('privacy')
  if (savedPrivacy) {
    try {
      privacy.value = JSON.parse(savedPrivacy)
      privacy.value.autoDestroy = normalizeDestroySeconds(privacy.value.autoDestroy)
    } catch (e) { /* 本机值损坏时沿用默认值 */ }
  }
  try {
    const res = await userPrefService.get()
    const prefs = (res && res.data && res.data.data) || {}
    if (prefs.privacy && typeof prefs.privacy === 'object') {
      Object.assign(privacy.value, prefs.privacy)
      privacy.value.autoDestroy = normalizeDestroySeconds(privacy.value.autoDestroy)
    }
  } catch (e) { /* 离线时沿用本机值 */ }
}

const originalBodyOverflow = ref('')
watch(() => props.modelValue, (open) => {
  if (typeof document !== 'undefined') {
    if (open) {
      originalBodyOverflow.value = document.body.style.overflow || ''
      document.body.style.overflow = 'hidden'
      document.documentElement.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = originalBodyOverflow.value
      document.documentElement.style.overflow = ''
    }
  }
  if (open) loadPrivacy()
})

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = originalBodyOverflow.value
    document.documentElement.style.overflow = ''
  }
})

const savePrivacy = async () => {
  // 本地只作离线兜底：时间自动撤回/已读销毁需要服务端在收发时写 expire_at/destroy_at，
  // 四个隐私开关（在线/位置/访客/被搜索）也由服务端消费，必须持久化到 xn_user_pref。
  setItem('privacy', JSON.stringify(privacy.value))
  try {
    await userPrefService.save({
      privacy: {
        autoRecall: privacy.value.autoRecall,
        autoDestroy: privacy.value.autoDestroy,
        // C-9：4 个开关不再是本地展示态
        showOnline: !!privacy.value.showOnline,
        showLocation: !!privacy.value.showLocation,
        allowVisit: !!privacy.value.allowVisit,
        allowSearch: !!privacy.value.allowSearch
      }
    })
  } catch (e) {
    toast.error('已保存到本机，云端同步失败，请稍后重试')
    return
  }
  toast.success('隐私设置已保存')
  close()
}
</script>

<style scoped>
.modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  display: flex;
  overflow: hidden;
}

.modal-content {
  width: 100%;
  height: 100%;
  background: var(--surface, #fff);
  border-radius: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.modal-title {
  padding: 16px 20px;
  font-size: 18px;
  font-weight: bold;
  text-align: center;
  color: #fff;
  background: var(--gradient-primary, linear-gradient(135deg, #667eea, #764ba2));
  border-bottom: none;
  flex-shrink: 0;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-close {
  position: absolute;
  left: 16px;
  /* 图标继承文字色：与标题在同一渐变底上保持白色 */
  color: #fff;
  cursor: pointer;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  -webkit-overflow-scrolling: touch;
}

.modal-footer {
  display: flex;
  border-top: 1px solid var(--divider);
  flex-shrink: 0;
}

.modal-btn {
  flex: 1;
  padding: 16px;
  font-size: 16px;
  border: none;
  background: none;
  cursor: pointer;
}

.modal-btn.cancel {
  color: var(--text-muted);
  border-right: 1px solid var(--divider);
}

.modal-btn.confirm {
  /* 保存按钮固定 188px，左侧取消按钮占据剩余宽度 */
  flex: 0 0 188px;
  width: 188px;
  color: var(--color-primary);
  font-weight: 500;
}

.setting-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  /* 不能用固定 px：窄屏（320~360 CSS px）下 340px + 弹窗左右 padding 40px
     会超出视口，右侧开关被裁掉一半。跟随容器宽度自适应 */
  width: 100%;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
  height: 40px;
}

.setting-item:last-child {
  border-bottom: none;
}

.setting-text {
  font-size: var(--font-base);
  color: var(--text-primary);
}

.switch {
  width: 48px;
  height: 24px;
  border-radius: 12px;
  background-color: var(--border-strong, #dddddd);
  position: relative;
  transition: all 0.3s;
}

/* 轨道高度改为 24px 后，滑块按同样 2px 内边距缩到 20px，避免圆点上下溢出轨道 */
.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--surface, #fff);
  box-shadow: 0 2px 4px rgba(0,0,0,0.15);
  transition: all 0.3s;
}

.switch.active {
  background: var(--gradient-primary);
}

.switch.active::after {
  left: 26px;
}

.select-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px 6px 12px;
  background: var(--bg-soft, #f2f3f7);
  border-radius: var(--radius-sm, 8px);
  cursor: pointer;
}

.select-value {
  font-size: var(--font-base, 14px);
  color: var(--color-primary);
}

.select-value.muted {
  color: var(--text-muted);
}

.select-arrow {
  display: flex;
  align-items: center;
  color: var(--text-muted);
}

/* ===== 档位选择抽屉 ===== */
.picker {
  position: fixed;
  inset: 0;
  /* 高于隐私设置主弹窗（1000），保证抽屉盖在弹窗之上 */
  z-index: 1100;
  display: flex;
  align-items: flex-end;
}

.picker-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
}

.picker-sheet {
  position: relative;
  width: 100%;
  max-height: 70%;
  display: flex;
  flex-direction: column;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg, 16px) var(--radius-lg, 16px) 0 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  overflow: hidden;
}

.picker-header {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--divider);
}

.picker-title {
  font-size: var(--font-lg, 16px);
  font-weight: 700;
  color: var(--text-primary);
}

.picker-close {
  position: absolute;
  right: 16px;
  display: flex;
  align-items: center;
  color: var(--text-muted);
  cursor: pointer;
}

.picker-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.picker-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  font-size: var(--font-base, 14px);
  color: var(--text-primary);
  border-bottom: 1px solid var(--divider);
  cursor: pointer;
}

.picker-option:last-child {
  border-bottom: none;
}

.picker-option.active {
  color: var(--color-primary);
  font-weight: 500;
  background: var(--bg-primary-soft, rgba(102, 126, 234, 0.1));
}

.picker-check {
  color: var(--color-primary);
}

/* 抽屉滑入/滑出：遮罩淡入淡出，面板纵向位移 */
.picker-enter-active,
.picker-leave-active {
  transition: opacity var(--duration-base, 0.2s) var(--ease-standard, ease);
}

.picker-enter-active .picker-sheet,
.picker-leave-active .picker-sheet {
  transition: transform var(--duration-base, 0.2s) var(--ease-standard, ease);
}

.picker-enter-from,
.picker-leave-to {
  opacity: 0;
}

.picker-enter-from .picker-sheet,
.picker-leave-to .picker-sheet {
  transform: translateY(100%);
}

/* 深色主题：dark class 挂在 documentElement 上，与设置页保持一致 */
.dark .modal-content {
  background-color: #1e1e1e;
}

.dark .modal-title {
  /* 标题栏仍是主色渐变底，文字保持白色以保证对比度 */
  color: #fff;
  border-bottom-color: #2a2a2a;
}

.dark .modal-body {
  background-color: #1e1e1e;
}

.dark .setting-item {
  border-bottom-color: #2a2a2a;
}

.dark .setting-text {
  color: #e0e0e0;
}

.dark .switch {
  background-color: #444;
}
</style>
