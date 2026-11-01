// 全局颜色模式（深色/浅色）唯一真源。
// 原先深色模式是 Settings.vue 的本地 ref，.dark 类只在该页 onMounted 时挂到
// documentElement，导致其它页面冷启动/刷新时不应用、各页颜色模式不一致。
// 这里抽成单例：启动时（main.js）统一读存储并挂载 .dark 类，全站任意页面都能读同一份状态。
import { ref } from 'vue'
import { isH5 } from '../common/platform'
import { getItem, setItem } from '../common/storage'

const STORAGE_KEY = 'darkMode'

// 单例状态：模块级 ref，所有调用方共享同一份，保证切换与读取全局一致
const darkMode = ref(false)
let initialized = false

// 只在 H5 用 documentElement class 切换主题（App 端 WebView 没有等价 DOM 能力，
// 但开关状态仍要持久化，见 setDarkMode）。
const applyDarkClass = (enabled) => {
  if (!isH5) return
  try {
    const root = typeof document !== 'undefined' ? document.documentElement : null
    if (!root || !root.classList) return
    if (enabled) root.classList.add('dark')
    else root.classList.remove('dark')
  } catch (e) { /* 主题类失败不影响开关持久化 */ }
}

// 启动时调用一次：读存储 → 同步 ref → 挂 .dark 类。幂等，可重复调用。
const initTheme = () => {
  if (initialized) return
  initialized = true
  const saved = getItem(STORAGE_KEY)
  const enabled = saved === 'true'
  darkMode.value = enabled
  applyDarkClass(enabled)
}

const setDarkMode = (val) => {
  darkMode.value = !!val
  setItem(STORAGE_KEY, darkMode.value ? 'true' : 'false')
  applyDarkClass(darkMode.value)
}

const toggleDarkMode = () => {
  setDarkMode(!darkMode.value)
}

// 模块级命名导出：main.js 在组件外（createApp）需要直接调用 initTheme，
// 故单独导出；组件内仍可用 useTheme() 拿到同一份单例状态。
export { initTheme, setDarkMode, toggleDarkMode }

export function useTheme() {
  return { darkMode, initTheme, setDarkMode, toggleDarkMode }
}
