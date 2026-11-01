import { ref } from 'vue'

// 页面内确认弹窗状态：原生 confirm() 在 Trae 内置浏览器等 WebView 中不渲染，
// 会阻塞主线程导致整页无响应，管理端统一改用 ConfirmDialog 组件。
const confirmState = ref({ show: false, message: '', resolve: null })

export function askConfirm(message) {
  return new Promise((resolve) => {
    confirmState.value = { show: true, message: String(message || ''), resolve }
  })
}

export function answerConfirm(result) {
  const resolve = confirmState.value.resolve
  confirmState.value = { show: false, message: '', resolve: null }
  if (resolve) resolve(result)
}

export function useConfirm() {
  return { confirmState, askConfirm, answerConfirm }
}
