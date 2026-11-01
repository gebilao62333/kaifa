import { describe, it, expect } from 'vitest'
import {
  MAX_RECORD_SECONDS,
  formatClockDuration,
  formatVideoDuration,
  resolveDeadlineDelay
} from '@/utils/mediaTime'

describe('formatClockDuration 录音计时', () => {
  it('按 mm:ss 补零', () => {
    expect(formatClockDuration(0)).toBe('00:00')
    expect(formatClockDuration(5)).toBe('00:05')
    expect(formatClockDuration(59)).toBe('00:59')
    expect(formatClockDuration(60)).toBe('01:00')
    expect(formatClockDuration(65)).toBe('01:05')
  })

  it('非法值与负数回落 00:00', () => {
    expect(formatClockDuration(undefined)).toBe('00:00')
    expect(formatClockDuration(null)).toBe('00:00')
    expect(formatClockDuration('abc')).toBe('00:00')
    expect(formatClockDuration(-3)).toBe('00:00')
  })

  it('录音上限为 60 秒', () => {
    expect(MAX_RECORD_SECONDS).toBe(60)
  })
})

describe('formatVideoDuration 视频时长', () => {
  it('秒数转 mm:ss', () => {
    expect(formatVideoDuration(5)).toBe('00:05')
    expect(formatVideoDuration(75)).toBe('01:15')
    expect(formatVideoDuration('90')).toBe('01:30')
  })

  it('已经是 mm:ss 字符串时原样返回', () => {
    expect(formatVideoDuration('01:15')).toBe('01:15')
    expect(formatVideoDuration('0:09')).toBe('0:09')
  })

  it('0、空值、非法值不展示（返回空串）', () => {
    expect(formatVideoDuration(0)).toBe('')
    expect(formatVideoDuration('0')).toBe('')
    expect(formatVideoDuration(null)).toBe('')
    expect(formatVideoDuration(undefined)).toBe('')
    expect(formatVideoDuration('')).toBe('')
    expect(formatVideoDuration('abc')).toBe('')
  })

  it('小数秒按四舍五入取整', () => {
    expect(formatVideoDuration(7.4)).toBe('00:07')
    expect(formatVideoDuration(7.6)).toBe('00:08')
  })
})

describe('resolveDeadlineDelay 阅后即焚/自动撤回的到期延时', () => {
  const now = new Date('2026-10-28T10:00:00').getTime()

  it('无期限（0/空/非法）返回 null，调用方不排定时器', () => {
    expect(resolveDeadlineDelay(0, now)).toBeNull()
    expect(resolveDeadlineDelay(null, now)).toBeNull()
    expect(resolveDeadlineDelay(undefined, now)).toBeNull()
    expect(resolveDeadlineDelay('', now)).toBeNull()
    expect(resolveDeadlineDelay('abc', now)).toBeNull()
    expect(resolveDeadlineDelay(-100, now)).toBeNull()
  })

  it('服务端秒级时间戳换算成毫秒延时', () => {
    const deadline = Math.floor(now / 1000) + 30
    expect(resolveDeadlineDelay(deadline, now)).toBe(30000)
  })

  it('已到期返回非正数，调用方应立即执行', () => {
    const past = Math.floor(now / 1000) - 10
    expect(resolveDeadlineDelay(past, now)).toBeLessThanOrEqual(0)
    // 恰好等于当前秒也视为到期
    expect(resolveDeadlineDelay(Math.floor(now / 1000), now)).toBe(0)
  })

  it('字符串形式的秒级时间戳同样可用', () => {
    const deadline = String(Math.floor(now / 1000) + 5)
    expect(resolveDeadlineDelay(deadline, now)).toBe(5000)
  })
})
