<template>
  <div v-if="confirmState.show" class="confirm-overlay" @click.self="answerConfirm(false)">
    <div class="confirm-modal">
      <div class="confirm-header">
        <h3>操作确认</h3>
        <button class="confirm-close" @click="answerConfirm(false)">&times;</button>
      </div>
      <div class="confirm-body">{{ confirmState.message }}</div>
      <div class="confirm-footer">
        <button class="confirm-btn plain" @click="answerConfirm(false)">取消</button>
        <button class="confirm-btn primary" @click="answerConfirm(true)">确定</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useConfirm } from '../composables/useConfirm'

const { confirmState, answerConfirm } = useConfirm()
</script>

<style scoped>
.confirm-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  /* 高于各页面自己的弹窗（1000），保证确认框始终在最上层 */
  z-index: 2000;
}

.confirm-modal {
  background: #fff;
  border-radius: 12px;
  width: 420px;
  max-width: 92vw;
  box-shadow: 0 8px 40px rgba(0, 0, 0, 0.12);
}

.confirm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 0;
}

.confirm-header h3 {
  font-size: 18px;
  font-weight: 600;
  color: #1a1a1a;
  margin: 0;
}

.confirm-close {
  background: none;
  border: none;
  font-size: 24px;
  color: #999;
  cursor: pointer;
  padding: 0;
  line-height: 1;
}

.confirm-close:hover {
  color: #333;
}

.confirm-body {
  padding: 16px 24px;
  font-size: 14px;
  color: #333;
  line-height: 1.6;
  word-break: break-all;
}

.confirm-footer {
  padding: 14px 24px;
  border-top: 1px solid #f0f0f0;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.confirm-btn {
  padding: 8px 22px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  border: 1px solid transparent;
}

.confirm-btn.primary {
  background: #1890ff;
  color: #fff;
}

.confirm-btn.plain {
  background: #fff;
  color: #666;
  border-color: #d9d9d9;
}
</style>
