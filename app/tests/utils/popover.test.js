import { describe, it, expect } from 'vitest'
import { clampPopoverPosition } from '@/utils/popover'

const base = { width: 160, height: 240, viewportWidth: 375, viewportHeight: 812 }

describe('clampPopoverPosition 浮层定位钳制', () => {
  it('右上角点击时菜单完整落在视口内', () => {
    const { left, top } = clampPopoverPosition({ ...base, x: 370, y: 800 })
    expect(left).toBe(375 - 160 - 8)
    expect(top).toBe(812 - 240 - 8)
  })

  it('左上角点击时保留最小间距', () => {
    const { left, top } = clampPopoverPosition({ ...base, x: 0, y: 2 })
    expect(left).toBe(8)
    expect(top).toBe(8)
  })

  it('中间位置原样返回', () => {
    const { left, top } = clampPopoverPosition({ ...base, x: 100, y: 300 })
    expect(left).toBe(100)
    expect(top).toBe(300)
  })

  it('视口小于菜单尺寸时退化为贴住 gap，不出现负坐标', () => {
    const { left, top } = clampPopoverPosition({
      width: 300,
      height: 500,
      viewportWidth: 200,
      viewportHeight: 300,
      x: 150,
      y: 250
    })
    expect(left).toBe(8)
    expect(top).toBe(8)
  })

  it('支持自定义 gap', () => {
    const { left } = clampPopoverPosition({ ...base, x: 0, gap: 16 })
    expect(left).toBe(16)
  })
})
