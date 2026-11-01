import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import HomeQuickNav from '@/components/HomeQuickNav.vue'

describe('HomeQuickNav 统一 SVG 图标', () => {
  it('渲染 4 个快捷入口，图标全部为 SVG，不再使用 emoji 文本', () => {
    const wrapper = mount(HomeQuickNav)

    const items = wrapper.findAll('.nav-item')
    expect(items).toHaveLength(4)
    expect(items.map((i) => i.find('.nav-text').text())).toEqual([
      '线下搭子', '线上搭子', '派单大厅', '需求发布'
    ])

    const icons = wrapper.findAll('.nav-icon')
    expect(icons).toHaveLength(4)
    icons.forEach((icon) => {
      expect(icon.find('svg').exists()).toBe(true)
      expect(icon.text()).toBe('')
    })
  })

  it('图标为白色描边风格（与渐变底块搭配）', () => {
    const wrapper = mount(HomeQuickNav)
    wrapper.findAll('.nav-icon svg').forEach((svg) => {
      expect(svg.attributes('stroke')).toBe('currentColor')
      expect(svg.attributes('fill')).toBe('none')
      expect(svg.attributes('stroke-width')).toBe('2')
    })
  })

  it('点击各项触发对应 navigate 事件', async () => {
    const wrapper = mount(HomeQuickNav)
    const items = wrapper.findAll('.nav-item')

    await items[0].trigger('click')
    await items[1].trigger('click')
    await items[2].trigger('click')
    await items[3].trigger('click')

    expect(wrapper.emitted('navigate')).toEqual([
      ['companion-list?type=offline'],
      ['companion-list?type=online'],
      ['paidan'],
      ['publish-demand']
    ])
  })
})
