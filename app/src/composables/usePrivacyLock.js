import { reactive, readonly } from 'vue'
import storage from '../common/storage'

// 隐私模式（当前实现：安全锁模式）本地状态
// - 密码只以「盐 + 摘要」形式落本地存储，不保存明文
// - 开启后每次冷启动/刷新都会重新锁定（locked 只存在内存里）
const STORAGE_KEY = 'privacy_lock_v1'

const state = reactive({
  enabled: false,
  locked: false,
  hasPassword: false
})

let salt = ''
let passwordHash = ''

const randomHex = (bytes = 16) => {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const buffer = new Uint8Array(bytes)
      globalThis.crypto.getRandomValues(buffer)
      return Array.from(buffer).map((b) => b.toString(16).padStart(2, '0')).join('')
    }
  } catch (e) {}
  let result = ''
  for (let i = 0; i < bytes; i += 1) {
    result += Math.floor(Math.random() * 256).toString(16).padStart(2, '0')
  }
  return result
}

const digest = async (text) => {
  try {
    if (globalThis.crypto && globalThis.crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buffer = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('')
    }
  } catch (e) {}
  // 无 WebCrypto 的旧 WebView 兜底：双轮 FNV-1a，只避免明文直读，不作为强安全存储
  let h1 = 0x811c9dc5 >>> 0
  let h2 = 0x9e3779b9 >>> 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0
  }
  const seed = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
  return seed.repeat(4)
}

const persist = () => {
  storage.setItem(STORAGE_KEY, JSON.stringify({
    enabled: state.enabled,
    salt,
    hash: passwordHash
  }))
}

const load = () => {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!data || typeof data !== 'object') return
    salt = String(data.salt || '')
    passwordHash = String(data.hash || '')
    state.hasPassword = !!passwordHash
    state.enabled = data.enabled === true && state.hasPassword
    // 冷启动默认锁定：必须输入密码才能进入页面
    state.locked = state.enabled
  } catch (e) {
    // 存储损坏时按「未开启」处理，避免把用户永久锁在门外
  }
}

load()

// 设置/更新解锁密码（6-32 位）
export const setPrivacyPassword = async (password) => {
  const value = String(password || '')
  if (value.length < 6 || value.length > 32) {
    throw new Error('密码需为 6-32 位')
  }
  salt = randomHex()
  passwordHash = await digest(`${salt}:${value}`)
  state.hasPassword = true
  persist()
}

// 开启安全锁：必须有密码，开启后立即锁定全部界面
export const enableSafeLock = () => {
  if (!state.hasPassword) return false
  state.enabled = true
  state.locked = true
  persist()
  return true
}

// 关闭安全锁（保留已设置的密码，下次开启可直接使用）
export const disableSafeLock = () => {
  state.enabled = false
  state.locked = false
  persist()
}

// 校验密码并解锁；密码正确返回 true
export const unlockWithPassword = async (password) => {
  if (!state.enabled) return true
  if (!state.hasPassword) return false
  const value = await digest(`${salt}:${String(password || '')}`)
  if (value !== passwordHash) return false
  state.locked = false
  return true
}

export const privacyLock = readonly(state)
