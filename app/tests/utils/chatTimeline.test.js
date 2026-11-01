import { describe, it, expect } from 'vitest'
import {
  TIME_DIVIDER_GAP_MS,
  shouldShowTimeDivider,
  formatDateDivider
} from '@/utils/chatTimeline'

const at = (dateStr) => new Date(dateStr).getTime()
const msg = (createTime) => ({ createTime })

describe('shouldShowTimeDivider 时间分隔条', () => {
  it('首条消息永远显示时间', () => {
    expect(shouldShowTimeDivider(undefined, msg(at('2026-10-28T10:00:00')))).toBe(true)
    expect(shouldShowTimeDivider(null, msg(at('2026-10-28T10:00:00')))).toBe(true)
  })

  it('没有当前消息时不显示', () => {
    expect(shouldShowTimeDivider(msg(at('2026-10-28T10:00:00')), undefined)).toBe(false)
  })

  it('间隔不足 5 分钟不补时间', () => {
    const prev = msg(at('2026-10-28T10:00:00'))
    const current = msg(at('2026-10-28T10:04:59'))
    expect(shouldShowTimeDivider(prev, current)).toBe(false)
  })

  it('正好 5 分钟不显示，超过 1 秒才显示（严格大于）', () => {
    const prev = msg(at('2026-10-28T10:00:00'))
    expect(shouldShowTimeDivider(prev, msg(at('2026-10-28T10:05:00')))).toBe(false)
    expect(shouldShowTimeDivider(prev, msg(at('2026-10-28T10:05:01')))).toBe(true)
    expect(TIME_DIVIDER_GAP_MS).toBe(5 * 60 * 1000)
  })

  it('兼容秒级时间戳（后端 createTime 为秒）', () => {
    const prev = msg(Math.floor(at('2026-10-28T10:00:00') / 1000))
    const current = msg(Math.floor(at('2026-10-28T10:10:00') / 1000))
    expect(shouldShowTimeDivider(prev, current)).toBe(true)
  })

  it('时间戳缺失时宁可显示，避免两条消息黏在一起', () => {
    expect(shouldShowTimeDivider(msg(0), msg(at('2026-10-28T10:00:00')))).toBe(true)
    expect(shouldShowTimeDivider(msg(at('2026-10-28T10:00:00')), msg(undefined))).toBe(true)
  })
})

describe('formatDateDivider 日期标签', () => {
  const now = at('2026-10-28T10:00:00')

  it('当天显示今天', () => {
    expect(formatDateDivider(at('2026-10-28T08:00:00'), now)).toBe('今天')
  })

  it('跨零点按自然日算昨天（不按 24 小时差）', () => {
    // 昨晚 23:50 与今天 00:10 只差 20 分钟，但已跨自然日
    expect(formatDateDivider(at('2026-10-27T23:50:00'), at('2026-10-28T00:10:00'))).toBe('昨天')
  })

  it('昨天显示昨天，2~6 天前显示 N天前', () => {
    expect(formatDateDivider(at('2026-10-27T10:00:00'), now)).toBe('昨天')
    expect(formatDateDivider(at('2026-10-26T10:00:00'), now)).toBe('2天前')
    expect(formatDateDivider(at('2026-10-23T10:00:00'), now)).toBe('5天前')
  })

  it('满 7 天切换为月日', () => {
    expect(formatDateDivider(at('2026-10-22T10:00:00'), now)).toBe('6天前')
    expect(formatDateDivider(at('2026-10-21T10:00:00'), now)).toBe('10月21日')
    expect(formatDateDivider(at('2026-09-03T10:00:00'), now)).toBe('9月3日')
  })

  it('空值或非法时间戳回落今天', () => {
    expect(formatDateDivider(0, now)).toBe('今天')
    expect(formatDateDivider(null, now)).toBe('今天')
    expect(formatDateDivider('', now)).toBe('今天')
  })

  it('兼容秒级时间戳', () => {
    const seconds = Math.floor(at('2026-10-27T10:00:00') / 1000)
    expect(formatDateDivider(seconds, now)).toBe('昨天')
  })
})
