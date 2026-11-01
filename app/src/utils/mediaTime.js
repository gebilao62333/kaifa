/**
 * 媒体时长与服务端截止时间的纯逻辑。
 *
 * 这些计算原先散落在 ChatRoom.vue 内：录音计时、视频时长展示、阅后即焚/自动撤回的
 * 定时器延时。它们决定「消息什么时候消失」「时长显示成什么」，抽出来才能验证边界。
 */

// 单条语音上限，超过自动结束录音
export const MAX_RECORD_SECONDS = 60

const pad2 = (n) => String(n).padStart(2, '0')

/**
 * 录音计时展示：秒 → mm:ss（超过 60 秒也照常进位，仅用于显示）
 * 例：0 → '00:00'，5 → '00:05'，65 → '01:05'
 */
export const formatClockDuration = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`
}

/**
 * 视频时长统一成 mm:ss。
 * 本地刚录的视频存的是 '01:05' 这种字符串，历史消息是服务端落的秒数；0/空不展示。
 */
export const formatVideoDuration = (value) => {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'string' && value.includes(':')) return value
  const total = Math.round(Number(value) || 0)
  if (!total) return ''
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`
}

/**
 * 服务端截止时间（秒级）距离现在的毫秒数。
 * - 返回 null：没有期限（0/空/非法），不需要排定时器
 * - 返回 <= 0：已到期，调用方应立即执行
 * - 返回 > 0：setTimeout 的延时
 */
export const resolveDeadlineDelay = (deadlineSec, now = Date.now()) => {
  const sec = Number(deadlineSec)
  if (!Number.isFinite(sec) || sec <= 0) return null
  return sec * 1000 - (Number(now) || Date.now())
}
