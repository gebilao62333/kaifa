/**
 * 需求时间计算（服务端真源，精确到分钟）
 *
 * 需求的时间只有一个来源：date(YYYY-MM-DD) + start_time/end_time(HH:mm[:ss])。
 * 时长、起止时间戳一律由这里按本地时区统一算出，不信任客户端传入的 duration 浮点值，
 * 避免「时长 1.5 / 时间戳偏移一天」这类客户端时区或取整误差。
 */

const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const LOCAL_TIME_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/

const pad = (value) => String(value).padStart(2, '0')

// TIME 列可能返回 'HH:mm:ss'，出参统一按分钟粒度为 'HH:mm'
const formatMinuteTime = (value) => String(value === undefined || value === null ? '' : value).trim().slice(0, 5)

// 'YYYY-MM-DD' / Date 对象 → 'YYYY-MM-DD'（按本地时区取年月日，避免 toISOString 的 UTC 偏移）
const normalizeDateValue = (value) => {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return ''
    return value.getFullYear() + '-' + pad(value.getMonth() + 1) + '-' + pad(value.getDate())
  }
  const text = String(value === undefined || value === null ? '' : value).trim()
  if (!text) return ''
  if (text.length >= 10 && text[4] === '-' && text[7] === '-') return text.slice(0, 10)
  return text
}

const parseDateParts = (value) => {
  const matched = LOCAL_DATE_RE.exec(normalizeDateValue(value))
  if (!matched) return null
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

// 'HH:mm' / 'HH:mm:ss' → 当天第几分钟；非法返回 -1（秒被归一到分钟）
const parseMinuteOfDay = (value) => {
  const matched = LOCAL_TIME_RE.exec(String(value === undefined || value === null ? '' : value).trim())
  if (!matched) return -1
  const hour = Number(matched[1])
  const minute = Number(matched[2])
  const second = matched[3] === undefined ? 0 : Number(matched[3])
  if (hour > 23 || minute > 59 || second > 59) return -1
  return hour * 60 + minute
}

const buildLocalDate = (dateValue, minuteOfDay) => {
  const parts = parseDateParts(dateValue)
  if (!parts) return null
  const date = new Date(parts.year, parts.month - 1, parts.day, Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0)
  if (!Number.isFinite(date.getTime())) return null
  // 拦截 2026-02-30、2026-13-01 这类越界日期（构造后会被 JS 自动进位）
  if (date.getFullYear() !== parts.year || date.getMonth() !== parts.month - 1 || date.getDate() !== parts.day) return null
  return date
}

/**
 * 单个时间点 → 毫秒时间戳（本地时区，精确到分钟，秒与毫秒归零）
 * 参数非法返回 0
 */
const getDemandTimestamp = (dateValue, timeValue) => {
  const minuteOfDay = parseMinuteOfDay(timeValue)
  if (minuteOfDay < 0) return 0
  const date = buildLocalDate(dateValue, minuteOfDay)
  return date ? date.getTime() : 0
}

/**
 * 需求时间窗：起止毫秒时间戳 + 精确分钟时长 + 小时时长（保留 2 位小数）
 * 支持跨天单：startDate 开始日期 → endDate 结束日期（不传视为同一天）
 * 非法入参抛错（创建需求时由控制器映射为 422）
 */
const computeDemandWindow = (startDateValue, startTime, endDateValue, endTime) => {
  if (!parseDateParts(startDateValue)) {
    throw new Error('日期格式不正确，应为 YYYY-MM-DD')
  }
  const startMinutes = parseMinuteOfDay(startTime)
  if (startMinutes < 0) {
    throw new Error('开始时间格式不正确，应为 HH:mm')
  }
  const endMinutes = parseMinuteOfDay(endTime)
  if (endMinutes < 0) {
    throw new Error('结束时间格式不正确，应为 HH:mm')
  }

  const endDateText = endDateValue === undefined || endDateValue === null || String(endDateValue).trim() === ''
    ? normalizeDateValue(startDateValue)
    : endDateValue
  if (!parseDateParts(endDateText)) {
    throw new Error('结束日期格式不正确，应为 YYYY-MM-DD')
  }

  const startDate = buildLocalDate(startDateValue, startMinutes)
  const endDate = buildLocalDate(endDateText, endMinutes)
  if (!startDate || !endDate) {
    throw new Error('日期不合法')
  }
  if (endDate.getTime() <= startDate.getTime()) {
    throw new Error('结束时间必须晚于开始时间')
  }

  const durationMinutes = Math.round((endDate.getTime() - startDate.getTime()) / 60000)
  return {
    startDate: normalizeDateValue(startDateValue),
    endDate: normalizeDateValue(endDateText),
    startTimestamp: startDate.getTime(),
    endTimestamp: endDate.getTime(),
    durationMinutes,
    durationHours: Math.round((durationMinutes / 60) * 100) / 100
  }
}

/**
 * 从数据库行（date/end_date/start_time/end_time）还原时间窗
 * 存量异常数据不抛错：时间戳回落 0，分钟时长回落 null
 */
const getDemandWindow = (row = {}) => {
  const dateValue = normalizeDateValue(row.date)
  const endDateValue = normalizeDateValue(row.end_date) || dateValue
  try {
    return computeDemandWindow(dateValue, row.start_time, endDateValue, row.end_time)
  } catch (error) {
    return { startDate: dateValue, endDate: endDateValue, startTimestamp: 0, endTimestamp: 0, durationMinutes: null, durationHours: null }
  }
}

module.exports = {
  normalizeDateValue,
  parseMinuteOfDay,
  formatMinuteTime,
  getDemandTimestamp,
  computeDemandWindow,
  getDemandWindow
}
