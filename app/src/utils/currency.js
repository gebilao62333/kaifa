/**
 * 前端货币口径（金币），与 backend/src/utils/currency.js 保持一致。
 *
 * 为什么单独立这个文件：提现/充值页此前把 0.05（费率）、10（兑换率）、100（起提额）
 * 直接写死在计算里，后端改口径时前端会静默算错，而金额算错的代价是资损。
 * 这里只搬纯函数与常量，不做网络/状态相关的事。
 */

export const CURRENCY_UNIT = '金币'
export const MIN_WITHDRAW_AMOUNT = 100
export const WITHDRAW_FEE_RATE = 0.05
export const EXCHANGE_RATE = 10

const toNumber = (value) => {
  const num = parseFloat(value)
  return Number.isFinite(num) ? num : 0
}

/** 金币 → 元（1 元 = 10 金币） */
export const convertToFiat = (coins) => toNumber(coins) / EXCHANGE_RATE

/** 元 → 金币 */
export const convertToCoins = (fiatAmount) => toNumber(fiatAmount) * EXCHANGE_RATE

/** 提现手续费（金币） */
export const calculateWithdrawFee = (coins) => toNumber(coins) * WITHDRAW_FEE_RATE

/** 提现到账金币（扣除手续费后） */
export const calculateNetWithdraw = (coins) => toNumber(coins) - calculateWithdrawFee(coins)

/** 提现到账金额（元），前端展示口径 */
export const calculateNetWithdrawFiat = (coins) => convertToFiat(calculateNetWithdraw(coins))

export const formatCurrency = (amount, showUnit = true) => {
  const formatted = toNumber(amount).toFixed(2)
  return showUnit ? `${formatted} ${CURRENCY_UNIT}` : formatted
}

export const validateGoldCoins = (amount) => {
  const num = parseFloat(amount)
  if (!Number.isFinite(num)) return { valid: false, message: '金额必须是数字' }
  if (num <= 0) return { valid: false, message: '金额必须大于0' }
  if (num < MIN_WITHDRAW_AMOUNT) {
    return { valid: false, message: `最低金额为 ${MIN_WITHDRAW_AMOUNT} ${CURRENCY_UNIT}` }
  }
  return { valid: true, message: '' }
}
