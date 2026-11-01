import { reactive, readonly } from 'vue'

const state = reactive({
  visible: false,
  message: '',
  type: 'info'
})

let timer = null
let domEl = null  // 自己创建的 DOM toast 元素
let domTimer = null

// 内联样式 — 完全不依赖 uni-app 运行时 CSS，保证 100% 可见
const INLINE_STYLE = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  position: 'fixed',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  maxWidth: '80%',
  minWidth: '80px',
  minHeight: '40px',
  padding: '10px 18px',
  backgroundColor: 'rgba(0, 0, 0, 0.78)',
  color: '#ffffff',
  fontSize: '14px',
  lineHeight: '1.4',
  borderRadius: '8px',
  textAlign: 'center',
  wordBreak: 'break-all',
  zIndex: '99999',
  boxSizing: 'border-box',
  pointerEvents: 'none',
  transition: 'opacity 0.15s ease'
}

function showDomToast(message, duration) {
  // 清理上一个
  if (domEl) {
    domEl.remove()
    domEl = null
  }
  if (domTimer) clearTimeout(domTimer)

  // 创建新元素
  const el = document.createElement('div')
  el.className = 'kaifa-toast'
  Object.assign(el.style, INLINE_STYLE)
  el.textContent = String(message)
  document.body.appendChild(el)
  domEl = el

  // 自动消失
  domTimer = setTimeout(() => {
    el.style.opacity = '0'
    setTimeout(() => {
      if (domEl === el) {
        el.remove()
        domEl = null
      }
    }, 150)
  }, duration)
}

function hideDomToast() {
  if (domTimer) { clearTimeout(domTimer); domTimer = null }
  if (domEl) { domEl.remove(); domEl = null }
}

export const toast = {
  show(message, type = 'info', duration = 2000) {
    if (timer) clearTimeout(timer)
    state.message = message
    state.type = type
    state.visible = true

    // 主路径：自己创建 DOM toast（100% 可控）
    showDomToast(message, duration)

    // 备选：uni.showToast（部分平台有效，H5 偶发 CSS 丢失导致 0x0）
    if (typeof uni !== 'undefined' && uni.showToast) {
      try { uni.showToast({ title: String(message), icon: 'none', duration }) } catch (e) {}
    }

    if (duration > 0) {
      timer = setTimeout(() => { state.visible = false }, duration)
    }
  },
  success(message, duration = 2000) { this.show(message, 'success', duration) },
  error(message, duration = 2000) { this.show(message, 'error', duration) },
  warning(message, duration = 2000) { this.show(message, 'warning', duration) },
  info(message, duration = 2000) { this.show(message, 'info', duration) },
  hide() {
    state.visible = false
    if (timer) clearTimeout(timer)
    hideDomToast()
    if (typeof uni !== 'undefined' && uni.hideToast) {
      try { uni.hideToast() } catch (e) {}
    }
  }
}

export function useToast() {
  return { state: readonly(state), toast }
}

export default toast
