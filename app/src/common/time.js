// 后端 C 端 DTO 的时间戳单位并不统一：
// - 事务型接口（订单/预约/报表/钱包/记录中心）部分返回秒级（10 位）
// - 少数接口返回毫秒级（13 位）或 ISO 字符串
// 页面各自 new Date(x) 会把秒当毫秒解析成 1970 年。这里统一收口：
// 输入秒/毫秒/ISO/Date，输出毫秒；再提供相对时间与常用格式。

export const toMs = (value) => {
  if (value === null || value === undefined || value === '') return 0
  if (value instanceof Date) {
    const t = value.getTime()
    return Number.isFinite(t) && t > 0 ? t : 0
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0
    return value < 1e12 ? value * 1000 : value
  }
  const text = String(value).trim()
  if (!text) return 0
  if (/^\d+$/.test(text)) {
    const n = Number(text)
    if (!Number.isFinite(n) || n <= 0) return 0
    return n < 1e12 ? n * 1000 : n
  }
  const parsed = Date.parse(text)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

const RELATIVE_DAY = 24 * 60 * 60 * 1000
const pad2 = (n) => String(n).padStart(2, '0')

// 相对时间：刚刚 / N分钟前 / N小时前 / N天前，超出阈值走 fallback。
// fallback: 'locale'（2026/10/21）| 'slash'（10-21）| 'cn'（10月21日）| 'days'（N天前）
export const formatTimeAgo = (value, options = {}) => {
  const ms = toMs(value)
  if (!ms) return ''
  const now = Number.isFinite(options.now) && options.now > 0 ? options.now : Date.now()
  const diff = Math.max(0, now - ms)
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return Math.floor(diff / (60 * 1000)) + '分钟前'
  if (diff < RELATIVE_DAY) return Math.floor(diff / (60 * 60 * 1000)) + '小时前'
  const days = Math.floor(diff / RELATIVE_DAY)
  const fallback = options.fallback || 'locale'
  if (fallback === 'days') return days + '天前'
  const relativeDays = Number.isFinite(options.relativeDays) ? options.relativeDays : 7
  if (days < relativeDays) return days + '天前'
  const date = new Date(ms)
  if (fallback === 'slash') return (date.getMonth() + 1) + '-' + date.getDate()
  if (fallback === 'cn') return (date.getMonth() + 1) + '月' + date.getDate() + '日'
  return date.toLocaleDateString()
}

export const formatDateTime = (value) => {
  const ms = toMs(value)
  if (!ms) return ''
  const date = new Date(ms)
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
    ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
}

export const formatClock = (value) => {
  const ms = toMs(value)
  if (!ms) return ''
  const date = new Date(ms)
  return pad2(date.getHours()) + ':' + pad2(date.getMinutes())
}

// 需求有效期窗口：从「当前时刻」到所选日期中最后一天的 23:59:59.999。
// dates 为 ['YYYY-MM-DD', ...]，与顺序、重复无关；非法日期会被忽略。
// 统一返回毫秒差值：空/非法/已过期一律返回 0，不出现负数。
const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

// 解析本地日期并定位到当天最后一毫秒；非法日期（含 2 月 30 日这类不存在日期）返回 0
const parseDayEndMs = (value) => {
  const matched = LOCAL_DATE_RE.exec(String(value ?? '').trim())
  if (!matched) return 0
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  const date = new Date(year, month - 1, day, 23, 59, 59, 999)
  // Date 会自动进位（如 2 月 30 日 → 3 月 2 日），回读校验拦截非法日期
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return 0
  const ms = date.getTime()
  return Number.isFinite(ms) && ms > 0 ? ms : 0
}

// 所选日期窗口的结束时刻（最后一天 23:59:59.999 的毫秒时间戳），空/非法返回 0
export const getDemandWindowEndMs = (dates) => {
  if (!Array.isArray(dates) || dates.length === 0) return 0
  let endMs = 0
  dates.forEach((item) => {
    const ms = parseDayEndMs(item)
    if (ms > endMs) endMs = ms
  })
  return endMs
}

// 剩余有效时长（毫秒）：单天 = 现在到当天 23:59:59.999；多天 = 现在到最后一个所选日期的 23:59:59.999
export const getDemandRemainingMs = (dates, nowMs = Date.now()) => {
  const endMs = getDemandWindowEndMs(dates)
  if (!endMs) return 0
  const now = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now()
  const diff = endMs - now
  // 已过期或异常时间范围统一收敛为 0，避免返回负数
  return diff > 0 ? diff : 0
}

