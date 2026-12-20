<template>
  <!--
    居中弹窗：遮罩 + 标题栏（标题 + 关闭）+ 内容 + 可选底部操作。
    各页面此前都手写一遍 .modal-overlay / .modal-box / .modal-header，
    收敛后遮罩层级、圆角、入场动画全站一致。
  -->
  <Teleport to="body" :disabled="!teleport">
    <transition name="center-modal">
      <view
        v-if="modelValue"
        class="modal-overlay"
        :class="[overlayClass, `placement-${placement}`, { 'is-inline': !teleport }]"
        role="dialog"
        :aria-modal="true"
        :aria-label="title"
        @click.self="onMaskClick"
      >
        <view
          class="modal-box"
          :class="boxClass"
          :style="[maxWidth ? { maxWidth } : null, boxHeight ? { height: boxHeight } : null]"
        >
          <view v-if="showHeader" class="modal-header">
            <!-- 默认「标题 + 关闭」；需要「取消 / 标题 / 完成」三段的弹层可覆写 #header -->
            <slot name="header">
              <text class="modal-title">{{ title }}</text>
              <text v-if="closable" class="modal-close" role="button" aria-label="关闭" @click="close">
                <AppIcon name="x" :size="18" />
              </text>
            </slot>
          </view>

          <view class="modal-body">
            <slot />
          </view>

          <view v-if="$slots.footer" class="modal-footer">
            <slot name="footer" />
          </view>
        </view>
      </view>
    </transition>
  </Teleport>
</template>

<script setup>
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  // 点遮罩是否关闭：表单类弹窗建议关掉，避免误触丢失填写内容
  closeOnMask: { type: Boolean, default: true },
  closable: { type: Boolean, default: true },
  // 业务侧宽度/圆角覆盖（如详情弹层需要更宽）
  boxClass: { type: [String, Array, Object], default: '' },
  // 页面内已经自带遮罩容器/或需要留在原 DOM 位置时关掉 teleport
  teleport: { type: Boolean, default: true },
  // 保留旧类名（如测试与样式依赖 .modal）
  overlayClass: { type: [String, Array, Object], default: '' },
  // 弹层最大宽度：表单类需要更宽的内容列
  maxWidth: { type: String, default: '' },
  // 弹层固定高度（如底部抽屉选择器），不传则按内容与 max-height 自适应
  boxHeight: { type: String, default: '' },
  // 纯内容弹层（确认框、图片预览）可关掉表头
  showHeader: { type: Boolean, default: true },
  // 展示位置：center 居中对话框 / bottom 底部抽屉（移动端详情、选择器更顺手）
  placement: {
    type: String,
    default: 'center',
    validator: (value) => ['center', 'bottom'].includes(value)
  }
})

const emit = defineEmits(['update:modelValue', 'close'])

const close = () => {
  emit('update:modelValue', false)
  emit('close')
}

const onMaskClick = () => {
  if (props.closeOnMask) close()
}
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-overlay, 1000);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-lg);
  background: rgba(0, 0, 0, 0.5);
}

.modal-box {
  width: 100%;
  max-width: 360px;
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal, var(--shadow-md));
  overflow: hidden;
}

/* 底部抽屉：内容从下方推入，适合移动端的详情/选择器 */
.modal-overlay.placement-bottom {
  align-items: flex-end;
  padding: 0;
}

.placement-bottom .modal-box {
  max-width: 640px;
  max-height: 85vh;
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  padding-bottom: env(safe-area-inset-bottom, 0);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  padding: var(--space-md) var(--space-lg);
  border-bottom: 1px solid var(--divider);
  flex: none;
}

.modal-title {
  flex: 1;
  min-width: 0;
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
}

.modal-close {
  flex: none;
  display: flex;
  align-items: center;
  color: var(--text-muted);
  cursor: pointer;
}

.modal-close:active {
  color: var(--text-secondary);
}

.modal-body {
  flex: 1;
  min-height: 0;
  padding: var(--space-lg);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.modal-footer {
  flex: none;
  display: flex;
  gap: var(--space-sm);
  padding: var(--space-md) var(--space-lg);
  border-top: 1px solid var(--divider);
}

.center-modal-enter-active,
.center-modal-leave-active {
  transition: opacity var(--duration-base) var(--ease-standard);
}

.center-modal-enter-active .modal-box,
.center-modal-leave-active .modal-box {
  transition: transform var(--duration-base) var(--ease-standard);
}

.center-modal-enter-from,
.center-modal-leave-to {
  opacity: 0;
}

.center-modal-enter-from .modal-box,
.center-modal-leave-to .modal-box {
  transform: scale(0.96);
}

/* 底部抽屉改为纵向位移，缩放会显得别扭 */
.placement-bottom.center-modal-enter-from .modal-box,
.placement-bottom.center-modal-leave-to .modal-box {
  transform: translateY(100%);
}

/* 桌面端：遮罩铺满整个视口（不再只覆盖 800×1200 画布，避免两侧露出未被压暗的空白） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .modal-overlay {
    inset: 0;
    width: 100%;
    height: 100%;
    left: 0;
    top: 0;
    /* 覆盖 global.css 桌面端 fixed 收敛层（max-width: var(--layout-max-width-pc)=100%、
       margin-left/right: auto、right: 0 !important），否则 >1600px 视口会被 auto 外边距右移 */
    right: 0 !important;
    max-width: none;
    margin: 0;
    transform: none;
  }

  /* 非 teleport 弹窗已位于画布 DOM 内，画布本身已缩放，
     无需再套一层 800×1200 + scale，否则会双重缩放导致宽度不足。
     注意必须显式写 top/left/right/bottom 覆盖基类的 left:50%/top:50%
     （longhand 优先级高于 inset shorthand） */
  .modal-overlay.is-inline {
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    width: auto;
    height: auto;
    transform: none;
  }

  /* 底部抽屉保持居中原点：若改成 bottom center，缩放后弹窗底边会停在未缩放的
     1200px 底边（约视口下方 170px），抽屉整体被推出可视区，底部按钮被裁切 */
  .modal-overlay.placement-bottom {
    transform-origin: center center;
  }
}
/* #endif */
</style>
