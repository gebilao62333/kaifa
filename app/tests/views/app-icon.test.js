import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import AppIcon from '@/components/AppIcon.vue'

describe('AppIcon 统一图标组件', () => {
  it('按 name 渲染对应 SVG 内容', () => {
    const wrapper = mount(AppIcon, { props: { name: 'heart' } })
    const svg = wrapper.find('svg.app-icon')
    expect(svg.exists()).toBe(true)
    expect(svg.find('path').exists()).toBe(true)
    expect(svg.attributes('stroke')).toBe('currentColor')
    expect(svg.attributes('viewBox')).toBe('0 0 24 24')
  })

  it('填充变体携带 fill="currentColor"', () => {
    const wrapper = mount(AppIcon, { props: { name: 'heart-filled' } })
    expect(wrapper.find('svg path[fill="currentColor"]').exists()).toBe(true)
  })

  it('支持自定义 size 与 stroke-width', () => {
    const wrapper = mount(AppIcon, { props: { name: 'star', size: 28, strokeWidth: 1.5 } })
    const svg = wrapper.find('svg')
    expect(svg.attributes('width')).toBe('28')
    expect(svg.attributes('stroke-width')).toBe('1.5')
  })

  it('未注册的 name 渲染为空 svg，不抛错', () => {
    const wrapper = mount(AppIcon, { props: { name: '💰' } })
    const svg = wrapper.find('svg.app-icon')
    expect(svg.exists()).toBe(true)
    expect(svg.find('path').exists()).toBe(false)
  })

  it('注册表覆盖本批替换所需全部图标名', () => {
    const required = [
      'x', 'check', 'check-circle', 'x-circle', 'alert', 'help-circle', 'status-dot',
      'heart', 'heart-filled', 'star', 'star-filled', 'sparkles', 'party',
      'coins', 'banknote', 'credit-card', 'gem', 'crown', 'receipt',
      'trending-up', 'trending-down', 'bar-chart', 'landmark', 'red-packet', 'gift', 'ticket',
      'camera', 'image', 'video', 'mic', 'volume-2', 'volume-1', 'volume-x',
      'phone', 'phone-off', 'monitor', 'headphones', 'smartphone', 'signal', 'globe',
      'map-pin', 'pin', 'calendar', 'refresh', 'search',
      'user', 'users', 'mars', 'venus', 'eye', 'eye-off', 'smile', 'hand', 'ghost', 'bot', 'glasses',
      'lock', 'settings', 'target', 'file-text', 'edit', 'trash', 'share', 'megaphone',
      'clipboard', 'tag', 'id-card', 'flame', 'bulb', 'book', 'bell', 'rocket', 'trophy', 'medal',
      'zap', 'moon', 'message', 'car', 'palette', 'sprout', 'runner',
      'gamepad', 'sword', 'swords', 'dice', 'mahjong', 'chess', 'crosshair', 'egg', 'wolf', 'theater'
    ]
    required.forEach((name) => {
      const wrapper = mount(AppIcon, { props: { name } })
      expect(wrapper.find('svg').element.innerHTML.trim(), `图标 ${name} 未注册`).not.toBe('')
    })
  })
})
