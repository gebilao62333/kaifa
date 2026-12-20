<template>
  <view
    v-if="privacyLock.locked"
    class="privacy-lock"
    role="dialog"
    aria-modal="true"
    aria-label="隐私模式已锁定"
    @touchmove.stop.prevent
    @wheel.stop.prevent
  >
    <view class="lock-card">
      <view class="lock-icon">
        <AppIcon name="shield" :size="30" />
      </view>
      <text class="lock-title">隐私模式已开启</text>
      <text class="lock-desc">请输入密码解锁后继续使用</text>
      <input
        v-if="!isApp"
        type="password"
        class="lock-input"
        v-model="password"
        placeholder="请输入密码"
        @confirm="submit"
      />
      <input
        v-else
        :password="true"
        class="lock-input"
        v-model="password"
        placeholder="请输入密码"
        @confirm="submit"
      />
      <text v-if="error" class="lock-error">{{ error }}</text>
      <button class="lock-btn" @click="submit">解锁</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { isApp } from '../common/platform'
import { privacyLock, unlockWithPassword } from '../composables/usePrivacyLock'

const password = ref('')
const error = ref('')

const submit = async () => {
  if (!password.value) {
    error.value = '请输入密码'
    return
  }
  const ok = await unlockWithPassword(password.value)
  if (ok) {
    password.value = ''
    error.value = ''
    return
  }
  error.value = '密码错误，请重试'
}
</script>

<style scoped>
.privacy-lock {
  position: fixed;
  inset: 0;
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-lg);
  /* 毛玻璃：模糊下层所有界面（页面、底栏、弹窗、Toast） */
  background: rgba(244, 246, 251, 0.55);
  -webkit-backdrop-filter: blur(20px) saturate(120%);
  backdrop-filter: blur(20px) saturate(120%);
  touch-action: none;
}

.lock-card {
  width: 100%;
  max-width: 320px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-xl) var(--space-lg);
  background: var(--surface-elevated, #fff);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal, var(--shadow-md));
  box-sizing: border-box;
}

.lock-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  color: #fff;
  background: var(--gradient-primary);
}

.lock-title {
  font-size: var(--font-lg);
  font-weight: 700;
  color: var(--text-primary);
}

.lock-desc {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.lock-input {
  width: 100%;
  height: 44px;
  margin-top: var(--space-xs);
  padding: 0 14px;
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface, #fff);
  color: var(--text-primary);
  font-size: var(--font-base);
  text-align: center;
}

.lock-error {
  font-size: var(--font-sm);
  color: var(--color-danger);
}

.lock-btn {
  width: 100%;
  height: 44px;
  margin-top: var(--space-xs);
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  border: none;
  border-radius: var(--radius-md);
  background: var(--gradient-primary);
  color: #fff;
  font-size: var(--font-base);
  font-weight: 600;
  cursor: pointer;
}

.lock-btn:active {
  opacity: 0.7;
}

.dark .privacy-lock {
  background: rgba(10, 10, 12, 0.55);
}

.dark .lock-card {
  background: #1e1e1e;
}

.dark .lock-title {
  color: #e0e0e0;
}

.dark .lock-input {
  background: #2a2a2a;
  border-color: #3a3a3a;
  color: #e0e0e0;
}
</style>
