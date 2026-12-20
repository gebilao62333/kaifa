<template>
  <!--
    图片/头像来源选择：底部弹出「拍照 / 从相册选择 / 取消」。
    申请表单、我的服务都各自写过一份（遮罩 + 菜单 + 样式），这里统一一份。
  -->
  <view v-if="modelValue" class="image-source-overlay">
    <view class="image-source-mask" @click="close"></view>
    <view class="image-source-sheet">
      <view class="sheet-item" role="button" @click="choose('camera')">
        <text class="sheet-icon"><AppIcon name="camera" :size="24" /></text>
        <text class="sheet-text">拍照</text>
      </view>
      <view class="sheet-item" role="button" @click="choose('gallery')">
        <text class="sheet-icon"><AppIcon name="image" :size="24" /></text>
        <text class="sheet-text">从相册选择</text>
      </view>
      <view class="sheet-item cancel" role="button" @click="close">
        <text class="sheet-text">取消</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useFullscreenOverlay } from '@/composables/useFullscreenOverlay'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})

// 底部弹出层贴屏幕底边：BottomNav 在 uni-app 的 transform stacking context 之外，
// 桌面端 z-index 压不过它，会盖住「取消 / 从相册选择」，打开期间隐藏底部导航
useFullscreenOverlay(computed(() => !!props.modelValue))

const emit = defineEmits(['update:modelValue', 'camera', 'gallery'])

const close = () => emit('update:modelValue', false)

const choose = (source) => {
  emit('update:modelValue', false)
  emit(source)
}
</script>

<style scoped>
.image-source-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-overlay, 1000);
  display: flex;
  align-items: flex-end;
}

.image-source-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
}

.image-source-sheet {
  position: relative;
  width: 100%;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  padding: var(--space-2xs) 0 env(safe-area-inset-bottom, 0);
  animation: sheet-up var(--duration-base) var(--ease-standard);
}

@keyframes sheet-up {
  from {
    transform: translateY(100%);
  }
  to {
    transform: translateY(0);
  }
}

.sheet-item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  height: 52px;
  font-size: var(--font-lg);
  color: var(--text-primary);
  cursor: pointer;
  border-bottom: 1px solid var(--divider);
}

.sheet-item:active {
  background: var(--surface-sunken, #f7f8fa);
}

.sheet-item.cancel {
  margin-top: var(--space-2xs);
  border-bottom: none;
  border-top: 1px solid var(--divider);
  color: var(--text-muted);
}

.sheet-icon {
  display: flex;
  align-items: center;
  color: var(--text-secondary);
}
</style>
