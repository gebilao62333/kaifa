import { describe, it, expect } from 'vitest'
import {
  ORDER_STATUS_TEXT,
  ORDER_STATUS_CLASS,
  UNKNOWN_ORDER_STATUS_TEXT,
  normalizeOrderStatus,
  getOrderStatusText,
  getOrderStatusClass,
  isOrderStatus
} from '@/utils/orderStatus'

describe('订单状态口径', () => {
  it('0~5 与后端 xn_game_order.status 数字状态机一致', () => {
    expect(ORDER_STATUS_TEXT).toEqual({
      0: '待接单',
      1: '已接单',
      2: '进行中',
      3: '已完成',
      4: '已取消',
      5: '申诉中'
    })
    expect(ORDER_STATUS_CLASS[0]).toBe('pending')
    expect(ORDER_STATUS_CLASS[5]).toBe('appeal')
  })

  it.each([
    [0, '待接单', 'pending'],
    [1, '已接单', 'waiting'],
    [2, '进行中', 'ongoing'],
    [3, '已完成', 'finished'],
    [4, '已取消', 'cancelled'],
    [5, '申诉中', 'appeal']
  ])('状态 %i 的文案与样式类', (status, text, cls) => {
    expect(getOrderStatusText(status)).toBe(text)
    expect(getOrderStatusClass(status)).toBe(cls)
  })

  it('兼容后端返回的数字字符串', () => {
    expect(getOrderStatusText('3')).toBe('已完成')
    expect(getOrderStatusClass('5')).toBe('appeal')
  })

  it('缺失与越界状态回落未知文案、无样式类', () => {
    for (const value of [null, undefined, '', 6, -1, 99, 'abc', NaN, 1.5]) {
      expect(getOrderStatusText(value)).toBe(UNKNOWN_ORDER_STATUS_TEXT)
      expect(getOrderStatusClass(value)).toBe('')
      expect(normalizeOrderStatus(value)).toBeNull()
    }
  })

  it('0 是合法状态而不是「缺失」', () => {
    // 数字 0 容易被写成 falsy 判断，这里显式固定
    expect(normalizeOrderStatus(0)).toBe(0)
    expect(getOrderStatusText(0)).toBe('待接单')
  })

  it('isOrderStatus 支持数字与字符串混用', () => {
    expect(isOrderStatus(3, 3)).toBe(true)
    expect(isOrderStatus('3', 3)).toBe(true)
    expect(isOrderStatus(3, 4)).toBe(false)
    expect(isOrderStatus(null, 3)).toBe(false)
  })
})
