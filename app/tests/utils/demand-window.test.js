import { describe, it, expect } from 'vitest'
import { getDemandWindowEndMs, getDemandRemainingMs } from '@/common/time'

// 本地时区构造时间，避免测试依赖运行机器的时区
const local = (y, m, d, h = 0, min = 0, s = 0, ms = 0) => new Date(y, m - 1, d, h, min, s, ms).getTime()

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000

describe('demand time window 有效期窗口', () => {
  it('单天：从当前时刻到当天 23:59:59.999（中午 12:00 剩余 11h59m59.999s）', () => {
    const now = local(2026, 10, 30, 12, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-10-30'], now)).toBe(11 * HOUR + 59 * MINUTE + 59999)
  })

  it('单天：23:00 选择当天，仅剩 59m59.999s', () => {
    const now = local(2026, 10, 30, 23, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-10-30'], now)).toBe(59 * MINUTE + 59999)
  })

  it('单天：23:59:59.999 边界，剩余为 0 而不是负数', () => {
    const now = local(2026, 10, 30, 23, 59, 59, 999)
    expect(getDemandRemainingMs(['2026-10-30'], now)).toBe(0)
  })

  it('多天：00:30 选择 3 天，跨到最后一个日期 23:59:59.999', () => {
    const now = local(2026, 10, 30, 0, 30, 0, 0)
    // 10-30 00:30 → 11-02 00:30 共 3 天，再加当天剩余 23h29m59.999s
    expect(getDemandRemainingMs(['2026-10-30', '2026-11-01', '2026-11-02'], now)).toBe(3 * 24 * HOUR + 23 * HOUR + 29 * MINUTE + 59999)
  })

  it('多天：与日期顺序无关，始终以最晚一天为准', () => {
    const now = local(2026, 11, 1, 0, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-11-05', '2026-11-01'], now)).toBe(4 * 24 * HOUR + 23 * HOUR + 59 * MINUTE + 59999)
    expect(getDemandRemainingMs(['2026-11-01', '2026-11-05'], now)).toBe(4 * 24 * HOUR + 23 * HOUR + 59 * MINUTE + 59999)
  })

  it('跨年：2026-12-31 23:00 跨到 2027-01-01 23:59:59.999', () => {
    const now = local(2026, 12, 31, 23, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-12-31', '2027-01-01'], now)).toBe(24 * HOUR + 59 * MINUTE + 59999)
  })

  it('跨月：闰年 2 月 28 日到 3 月 1 日', () => {
    const now = local(2028, 2, 28, 10, 0, 0, 0)
    expect(getDemandRemainingMs(['2028-02-28', '2028-03-01'], now)).toBe(2 * 24 * HOUR + 13 * HOUR + 59 * MINUTE + 59999)
  })

  it('重复日期不重复累计，等价于单天', () => {
    const now = local(2026, 10, 30, 12, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-10-30', '2026-10-30'], now)).toBe(getDemandRemainingMs(['2026-10-30'], now))
  })

  it('已过期返回 0，不出现负数', () => {
    const now = local(2026, 11, 2, 0, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-11-01'], now)).toBe(0)
    // 最后一个日期已过去一整天
    expect(getDemandRemainingMs(['2026-11-01', '2026-11-02'], local(2026, 11, 3, 0, 0, 0, 0))).toBe(0)
  })

  it('空值/非法输入统一返回 0', () => {
    expect(getDemandRemainingMs([], local(2026, 10, 30, 12))).toBe(0)
    expect(getDemandRemainingMs(null, local(2026, 10, 30, 12))).toBe(0)
    expect(getDemandRemainingMs(['', null, 'abc'], local(2026, 10, 30, 12))).toBe(0)
    // 不存在的日期（2 月 30 日、13 月）不能被 Date 自动进位后当成有效值
    expect(getDemandRemainingMs(['2026-02-30'], local(2026, 10, 30, 12))).toBe(0)
    expect(getDemandRemainingMs(['2026-13-01'], local(2026, 10, 30, 12))).toBe(0)
    expect(getDemandWindowEndMs(['2026-02-30'])).toBe(0)
  })

  it('非法日期与合法日期混合时，只取合法日期中的最后一天', () => {
    const now = local(2026, 10, 30, 12, 0, 0, 0)
    expect(getDemandRemainingMs(['2026-02-30', '2026-10-30'], now)).toBe(getDemandRemainingMs(['2026-10-30'], now))
  })

  it('窗口结束时刻等于最后一天的 23:59:59.999', () => {
    expect(getDemandWindowEndMs(['2026-10-30'])).toBe(local(2026, 10, 30, 23, 59, 59, 999))
    expect(getDemandWindowEndMs(['2026-10-30', '2026-11-02'])).toBe(local(2026, 11, 2, 23, 59, 59, 999))
  })

  it('返回值为毫秒整数，且保留毫秒精度（999ms）', () => {
    const now = local(2026, 10, 30, 12, 0, 0, 0)
    const remaining = getDemandRemainingMs(['2026-10-30'], now)
    expect(Number.isInteger(remaining)).toBe(true)
    expect(remaining % 1000).toBe(999)
  })

  it('nowMs 非法时回落到系统当前时间，未来日期仍为正数', () => {
    expect(getDemandRemainingMs(['2099-12-31'], 0) > 0).toBe(true)
    expect(getDemandRemainingMs(['2099-12-31'], NaN) > 0).toBe(true)
  })
})
