<template>
  <!--
    权限被拒引导弹层：说明原因 + 开启步骤 + 替代方案。
    此前在申请服务/我的服务/两个申请表单里各写了一份（模板 + 样式近 150 行），
    这里统一成一份，四个入口只传数据。
  -->
  <view v-if="modelValue" class="permission-guide-overlay">
    <view class="permission-guide-modal">
      <view class="guide-header">
        <text class="guide-icon">
          <AppIcon :name="type === 'camera' ? 'camera' : 'mic'" :size="32" />
        </text>
        <text class="guide-title">{{ type === 'camera' ? '相机权限' : '麦克风权限' }}</text>
      </view>

      <view class="guide-content">
        <text class="guide-message">{{ message }}</text>

        <view class="guide-steps" v-if="errorType === 'denied' && steps.length">
          <text class="steps-title">如何开启权限：</text>
          <view v-for="(step, index) in steps" :key="index" class="step-item">
            <text class="step-number">{{ step.step }}</text>
            <text class="step-icon"><AppIcon :name="step.icon" :size="16" /></text>
            <text class="step-text">{{ step.text }}</text>
          </view>
        </view>

        <view class="guide-alternative">
          <text class="alternative-title">你也可以：</text>
          <view class="alternative-actions">
            <button v-if="alternativeText" class="alternative-btn" @click="emit('alternative')">
              {{ alternativeText }}
            </button>
            <!-- App 端可直接跳到系统权限页；H5 无此能力，按钮不渲染 -->
            <button v-if="canJumpSettings" class="alternative-btn" @click="openSystemSettings">
              去系统设置开启权限
            </button>
            <button class="continue-btn" @click="close">{{ continueText }}</button>
          </view>
        </view>
      </view>

      <view class="guide-footer">
        <button class="close-btn" @click="close">关闭</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { isApp } from '@/common/platform'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  // camera / microphone：决定图标、标题与默认文案
  type: { type: String, default: 'camera' },
  message: { type: String, default: '' },
  // denied 时才展示开启步骤（未授权过 vs 明确拒绝，文案策略不同）
  errorType: { type: String, default: '' },
  steps: { type: Array, default: () => [] },
  // 为空则不渲染替代按钮（例如只能录音的场景）
  alternativeText: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue', 'alternative'])

const continueText = computed(() =>
  `暂不使用${props.type === 'camera' ? '相机' : '麦克风'}`
)

// 仅 App 且有原生跳转能力时展示「去系统设置」：H5 只能靠用户手动改浏览器权限
const canJumpSettings = isApp &&
  typeof uni !== 'undefined' &&
  typeof uni.openAppAuthorizeSetting === 'function'

// 打开系统里本应用的权限页；失败时静默（用户可继续按步骤手动操作）
const openSystemSettings = () => {
  try {
    uni.openAppAuthorizeSetting({ fail: () => {} })
  } catch (e) {
    /* 低版本基座无此 API 时忽略，保持弹窗可用 */
  }
}

const close = () => emit('update:modelValue', false)
</script>

<style scoped>
.permission-guide-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-overlay, 1000);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-lg);
  background: rgba(0, 0, 0, 0.55);
}

.permission-guide-modal {
  width: 100%;
  max-width: 340px;
  max-height: 82vh;
  display: flex;
  flex-direction: column;
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal, var(--shadow-md));
  overflow: hidden;
}

.guide-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-lg) var(--space-lg) var(--space-sm);
}

.guide-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}

.guide-title {
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
}

.guide-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.guide-message {
  font-size: var(--font-sm);
  line-height: 1.6;
  color: var(--text-secondary);
  text-align: center;
}

.guide-steps {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  padding: var(--space-sm);
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
}

.steps-title {
  font-size: var(--font-sm);
  font-weight: 600;
  color: var(--text-primary);
}

.step-item {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.step-number {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--color-primary);
  color: #fff;
  font-size: var(--font-xs);
  line-height: 18px;
  text-align: center;
}

.step-icon {
  flex: none;
  display: flex;
  align-items: center;
  color: var(--text-secondary);
}

.step-text {
  flex: 1;
  min-width: 0;
  font-size: var(--font-xs);
  line-height: 1.5;
  color: var(--text-secondary);
}

.guide-alternative {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  margin-top: var(--space-xs);
}

.alternative-title {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.alternative-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.alternative-btn,
.continue-btn {
  width: 100%;
  height: 42px;
  /* uni-button 默认 line-height 约 2.56em + 左右 padding，固定高度下文字会被顶到上沿 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  border-radius: var(--radius-md);
  font-size: var(--font-base);
  font-weight: 600;
  cursor: pointer;
  border: none;
}

.alternative-btn {
  background: var(--gradient-primary);
  color: #fff;
  box-shadow: var(--shadow-primary-btn);
}

.continue-btn {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
}

.alternative-btn:active,
.continue-btn:active {
  transform: scale(0.97);
}

.guide-footer {
  flex: none;
  padding: var(--space-sm) var(--space-lg) var(--space-lg);
}

.close-btn {
  width: 100%;
  height: 42px;
  /* 同上：固定高度下用 flex 居中，避免文字贴上沿 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: none;
  color: var(--text-muted);
  font-size: var(--font-base);
  cursor: pointer;
}
</style>
