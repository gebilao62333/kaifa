/**
 * 聊天时间轴：时间分隔条与日期标签的纯逻辑。
 *
 * 抽出来的原因：这两段逻辑原先埋在 ChatRoom.vue 内联在 computed 里，
 * 无法单独验证；而「跨零点显示今天」这类边界错误只有靠测试才能守住。
 */
import { toMs } from '../common/time'

// 相邻两条消息间隔超过 5 分钟才补时间，避免密集消息刷屏
export const TIME_DIVIDER_GAP_MS = 5 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000

const startOfDay = (ms) => {
  const date = new Date(ms)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/**
 * 是否需要为当前消息显示时间标签。
 * prev 为空表示第一条消息，永远显示；任一时间戳缺失时也显示（宁可多显示一次）。
 */
export const shouldShowTimeDivider = (prev, current, gapMs = TIME_DIVIDER_GAP_MS) => {
  if (!current) return false
  if (!prev) return true
  const currentMs = toMs(current.createTime)
  const prevMs = toMs(prev.createTime)
  if (!currentMs || !prevMs) return true
  return currentMs - prevMs > gapMs
}

/**
 * 会话首条消息对应的日期标签：今天 / 昨天 / N天前 / M月D日。
 *
 * 按「自然日」而非「24 小时」计算：昨晚 23:50 的消息在今天 00:10 查看时，
 * 差值不足一天，但正确结果应是「昨天」而不是「今天」。
 */
export const formatDateDivider = (value, now = Date.now()) => {
  const ms = toMs(value)
  const nowMs = Number(now) || Date.now()
  if (!ms) return '今天'

  const days = Math.floor((startOfDay(nowMs) - startOfDay(ms)) / DAY_MS)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 7) return `${days}天前`

  const date = new Date(ms)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}
