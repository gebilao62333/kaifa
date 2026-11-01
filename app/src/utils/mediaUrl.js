import { isApp } from '../common/platform'

// 后端在未启用 COS 时返回的是相对路径（/uploads/images/xxx.png），
// H5 同源部署可直接用；App 的 WebView 里相对路径会被当成 file:// 页面路径，图片/视频必失效。
// 这里统一在 App 端补上 VITE_API_ORIGIN，H5 与已带协议头的地址原样返回。
const ORIGIN = String(import.meta.env.VITE_API_ORIGIN || '').replace(/\/+$/, '')

export const resolveMediaUrl = (value) => {
  const src = value === undefined || value === null ? '' : String(value).trim()
  if (!src || !src.startsWith('/uploads/')) return src
  if (!isApp || !ORIGIN) return src
  return ORIGIN + src
}

const walk = (value, seen) => {
  if (typeof value === 'string') return resolveMediaUrl(value)
  if (!value || typeof value !== 'object') return value
  if (seen.has(value)) return value
  seen.add(value)
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = walk(value[i], seen)
    return value
  }
  Object.keys(value).forEach((key) => {
    value[key] = walk(value[key], seen)
  })
  return value
}

// 只对 App 且配置了绝对域名时生效；原地改写接口响应里的媒体路径，避免每个页面各写一份
export const normalizeMediaUrls = (payload) => {
  if (!isApp || !ORIGIN) return payload
  return walk(payload, new WeakSet())
}

export default { resolveMediaUrl, normalizeMediaUrls }
