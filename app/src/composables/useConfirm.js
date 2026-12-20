import { reactive } from 'vue'

// 全站统一确认弹层：GlobalUI 挂一个 <ConfirmDialog>，各页面用 Promise 调用。
// 之前各页面要么用原生 window.confirm/prompt（样式脱离设计系统、桌面画布内不居中），
// 要么用 uni.showModal，同一场景在不同端呈现多套样式。
export const confirmState = reactive({
  visible: false,
  // confirm=二选一确认；prompt=带输入框的确认
  mode: 'confirm',
  title: '',
  content: '',
  confirmText: '确定',
  cancelText: '取消',
  danger: false,
  inputValue: '',
  placeholder: '',
  maxlength: 100,
  quickReasons: []
})

let resolver = null

const DEFAULTS = {
  mode: 'confirm',
  title: '',
  content: '',
  confirmText: '确定',
  cancelText: '取消',
  danger: false,
  inputValue: '',
  placeholder: '',
  maxlength: 100,
  quickReasons: []
}

function open(options, mode) {
  // 上一轮未结算的弹窗（如连点触发两次）按取消处理，避免 Promise 悬挂
  if (resolver) {
    const prev = resolver
    const prevMode = confirmState.mode
    resolver = null
    prev(prevMode === 'prompt' ? null : false)
  }
  Object.assign(confirmState, DEFAULTS, options, { mode, visible: true })
  return new Promise((resolve) => { resolver = resolve })
}

/**
 * 打开确认弹层，返回 Promise<boolean>
 * @param {{title?: string, content?: string, confirmText?: string, cancelText?: string, danger?: boolean}} options
 */
export function confirm(options = {}) {
  return open(options, 'confirm')
}

/**
 * 打开带输入的确认弹层，确认返回 Promise<string>（可能是空串），取消返回 null
 * @param {{title?: string, content?: string, placeholder?: string, maxlength?: number,
 *   defaultValue?: string, quickReasons?: string[], confirmText?: string, cancelText?: string}} options
 */
export function promptConfirm(options = {}) {
  const { defaultValue, ...rest } = options
  return open({ ...rest, inputValue: defaultValue || '' }, 'prompt')
}

// 由 ConfirmDialog 调用：确认回传 true / 输入值，取消、点遮罩或 Esc 回传 false / null
export function settleConfirm(ok) {
  const isPrompt = confirmState.mode === 'prompt'
  const value = isPrompt ? (ok ? String(confirmState.inputValue ?? '') : null) : !!ok
  confirmState.visible = false
  const resolve = resolver
  resolver = null
  if (resolve) resolve(value)
}
