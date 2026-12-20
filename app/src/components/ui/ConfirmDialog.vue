<template>
  <teleport to="body">
    <view class="confirm-overlay" v-if="confirmState.visible" @click.self="settleConfirm(false)">
      <view class="confirm-card" role="dialog" aria-modal="true">
        <view class="confirm-title" v-if="confirmState.title">{{ confirmState.title }}</view>
        <view class="confirm-content" v-if="confirmState.content">{{ confirmState.content }}</view>

        <view class="confirm-input-wrap" v-if="confirmState.mode === 'prompt'">
          <view class="confirm-chips" v-if="confirmState.quickReasons.length">
            <text
              v-for="reason in confirmState.quickReasons"
              :key="reason"
              class="confirm-chip"
              :class="{ active: confirmState.inputValue === reason }"
              @click="confirmState.inputValue = reason"
            >{{ reason }}</text>
          </view>
          <input
            class="confirm-input"
            v-model="confirmState.inputValue"
            :placeholder="confirmState.placeholder"
            :maxlength="confirmState.maxlength"
            @confirm="settleConfirm(true)"
          />
        </view>

        <view class="confirm-actions">
          <button class="confirm-btn cancel" @click="settleConfirm(false)">{{ confirmState.cancelText }}</button>
          <button
            class="confirm-btn confirm"
            :class="{ danger: confirmState.danger }"
            @click="settleConfirm(true)"
          >{{ confirmState.confirmText }}</button>
        </view>
      </view>
    </view>
  </teleport>
</template>

<script setup>
import { confirmState, settleConfirm } from '../../composables/useConfirm'
</script>

<style scoped>
.confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.45);
  animation: confirmFadeIn 0.18s;
}

/* 桌面端：约束到 800×1200 画布内并等比缩放，与其他弹层保持一致 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .confirm-overlay {
    inset: auto;
    width: 800px;
    height: 1200px;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%) scale(var(--app-scale, 1));
    transform-origin: center center;
  }
}
/* #endif */

.confirm-card {
  width: 100%;
  max-width: 340px;
  padding: 22px 20px 18px;
  background: var(--surface, #fff);
  border-radius: var(--card-radius, 16px);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
  box-sizing: border-box;
  animation: confirmIn 0.2s ease;
}

.confirm-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary, #1f2329);
  text-align: center;
  margin-bottom: 10px;
}

.confirm-content {
  font-size: var(--font-base);
  line-height: 1.6;
  color: var(--text-secondary, #4e5969);
  text-align: center;
  white-space: pre-line;
  word-break: break-word;
}

.confirm-input-wrap {
  margin-top: 14px;
}

/* 常用原因胶囊：点选后写入输入框，仍可手动改写 */
.confirm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.confirm-chip {
  padding: 6px 12px;
  border-radius: var(--radius-pill, 999px);
  background: var(--surface-sunken, #f2f3f7);
  font-size: var(--font-sm);
  line-height: 1.4;
  color: var(--text-secondary, #4e5969);
  cursor: pointer;
  touch-action: manipulation;
}

.confirm-chip.active {
  background: rgba(91, 110, 245, 0.12);
  color: var(--color-primary, #5b6ef5);
}

.confirm-input {
  width: 100%;
  height: 42px;
  padding: 0 12px;
  box-sizing: border-box;
  border: 1px solid var(--border, #e5e6eb);
  border-radius: var(--radius-md, 10px);
  background: var(--surface-sunken, #f7f8fa);
  font-size: var(--font-base);
  color: var(--text-primary, #1f2329);
}

.confirm-actions {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}

.confirm-btn {
  flex: 1;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: var(--radius-md, 10px);
  font-size: var(--font-base);
  line-height: 44px;
  cursor: pointer;
  touch-action: manipulation;
  transition: opacity 0.2s ease;
}

.confirm-btn.cancel {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary, #4e5969);
}

.confirm-btn.confirm {
  background: var(--gradient-primary, linear-gradient(135deg, #667eea, #764ba2));
  color: #fff;
}

.confirm-btn.confirm.danger {
  background: var(--color-danger, #f53f3f);
}

.confirm-btn:active {
  opacity: 0.85;
}

@keyframes confirmFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes confirmIn {
  from { opacity: 0; transform: scale(0.94); }
  to { opacity: 1; transform: scale(1); }
}
</style>
