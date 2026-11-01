/**
 * 订单状态口径：与后端 xn_game_order.status 数字状态机一一对应。
 * 0 待接单 / 1 已接单 / 2 进行中 / 3 已完成 / 4 已取消 / 5 申诉中
 *
 * 抽出来的原因：状态文案与样式类在页面里各写一份，新增状态时容易只改一边；
 * 抽成纯函数后可以单独验证越界值、字符串状态与缺失值。
 */

export const ORDER_STATUS_TEXT = {
  0: '待接单',
  1: '已接单',
  2: '进行中',
  3: '已完成',
  4: '已取消',
  5: '申诉中'
}

export const ORDER_STATUS_CLASS = {
  0: 'pending',
  1: 'waiting',
  2: 'ongoing',
  3: 'finished',
  4: 'cancelled',
  5: 'appeal'
}

export const UNKNOWN_ORDER_STATUS_TEXT = '未知状态'

/** 把后端可能返回的数字/数字字符串归一为 0~5 的整数，无法识别时返回 null */
export const normalizeOrderStatus = (status) => {
  if (status === null || status === undefined || status === '') return null
  const num = Number(status)
  if (!Number.isInteger(num)) return null
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_TEXT, num) ? num : null
}

export const getOrderStatusText = (status) => {
  const key = normalizeOrderStatus(status)
  return key === null ? UNKNOWN_ORDER_STATUS_TEXT : ORDER_STATUS_TEXT[key]
}

export const getOrderStatusClass = (status) => {
  const key = normalizeOrderStatus(status)
  return key === null ? '' : ORDER_STATUS_CLASS[key]
}

/** 是否是某个特定状态（用于按钮显示条件，避免页面里再写 === 3 这类魔法数字） */
export const isOrderStatus = (status, target) => normalizeOrderStatus(status) === normalizeOrderStatus(target)
