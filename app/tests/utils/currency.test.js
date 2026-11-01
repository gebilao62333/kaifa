import { describe, it, expect } from 'vitest'
import {
  CURRENCY_UNIT,
  MIN_WITHDRAW_AMOUNT,
  WITHDRAW_FEE_RATE,
  EXCHANGE_RATE,
  convertToFiat,
  convertToCoins,
  calculateWithdrawFee,
  calculateNetWithdraw,
  calculateNetWithdrawFiat,
  formatCurrency,
  validateGoldCoins
} from '@/utils/currency'

// 与 backend/src/utils/currency.js 同一口径：1 元 = 10 金币、费率 5%、起提 100 金币
describe('前端货币口径与后端常量一致', () => {
  it('常量取后端同一组值', () => {
    expect(CURRENCY_UNIT).toBe('金币')
    expect(EXCHANGE_RATE).toBe(10)
    expect(WITHDRAW_FEE_RATE).toBe(0.05)
    expect(MIN_WITHDRAW_AMOUNT).toBe(100)
  })

  it('金币与元按 10:1 双向换算', () => {
    expect(convertToFiat(1000)).toBe(100)
    expect(convertToCoins(100)).toBe(1000)
    expect(convertToFiat(0)).toBe(0)
    expect(convertToFiat(undefined)).toBe(0)
  })

  it('提现手续费按 5% 计算，到账金额为扣费后余额', () => {
    expect(calculateWithdrawFee(1000)).toBe(50)
    expect(calculateNetWithdraw(1000)).toBe(950)
    // 前端展示的是元：1000 金币 → 手续费 ¥5.00、到账 ¥95.00
    expect(calculateNetWithdrawFiat(1000)).toBe(95)
  })

  it('起提额边界：99 金币拦截、100 金币放行', () => {
    expect(validateGoldCoins(99).valid).toBe(false)
    expect(validateGoldCoins(99).message).toContain('100')
    expect(validateGoldCoins(100).valid).toBe(true)
    expect(validateGoldCoins('abc').valid).toBe(false)
    expect(validateGoldCoins(0).valid).toBe(false)
  })

  it('金额格式化固定两位小数并带单位', () => {
    expect(formatCurrency(12.5)).toBe('12.50 金币')
    expect(formatCurrency(12.5, false)).toBe('12.50')
    expect(formatCurrency(null)).toBe('0.00 金币')
  })
})
