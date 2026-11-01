import { mount } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { router, routeState, chatState } = vi.hoisted(() => ({
  router: { push: vi.fn() },
  routeState: { path: '/home' },
  chatState: { getTotalUnread: 0 }
}))

vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => routeState
}))
vi.mock('@/store/chat', () => ({
  useChatStore: () => chatState
}))

import BottomNav from '@/components/BottomNav.vue'

describe('BottomNav 统一 SVG 图标', () => {
  beforeEach(() => {
    router.push.mockClear()
    routeState.path = '/home'
    chatState.getTotalUnread = 0
  })

  it('渲染 4 个导航项，图标全部为 SVG，不再使用 emoji 文本', () => {
    const wrapper = mount(BottomNav)

    const items = wrapper.findAll('.nav-item')
    expect(items).toHaveLength(4)
    expect(items.map((i) => i.find('.nav-text').text())).toEqual(['首页', '广场', '消息', '我的'])

    const icons = wrapper.findAll('.nav-icon')
    expect(icons).toHaveLength(4)
    icons.forEach((icon) => {
      // .nav-icon 即 NavIcon 组件的 svg 根元素
      expect(icon.element.tagName.toLowerCase()).toBe('svg')
      expect(icon.find('path, circle, polygon, polyline').exists()).toBe(true)
      expect(icon.text()).toBe('')
    })
  })

  it('当前路由项使用填充图标并高亮，其余项为描边图标', () => {
    routeState.path = '/home'
    const wrapper = mount(BottomNav)

    const active = wrapper.find('.nav-item.active')
    expect(active.find('.nav-text').text()).toBe('首页')
    expect(active.find('.nav-icon path[fill="currentColor"]').exists()).toBe(true)

    const square = wrapper.findAll('.nav-item')[1]
    expect(square.classes()).not.toContain('active')
    expect(square.find('.nav-icon[fill="none"]').exists()).toBe(true)
  })

  it('切到 /mine 后「我的」图标变为填充态', () => {
    routeState.path = '/mine'
    const wrapper = mount(BottomNav)

    const mine = wrapper.findAll('.nav-item')[3]
    expect(mine.classes()).toContain('active')
    expect(mine.find('.nav-icon path[fill="currentColor"]').exists()).toBe(true)
    expect(mine.find('.nav-icon circle[fill="currentColor"]').exists()).toBe(true)
  })

  it('未读消息数驱动 badge 显隐与 99+ 截断', () => {
    chatState.getTotalUnread = 5
    expect(mount(BottomNav).find('.badge').text()).toBe('5')

    chatState.getTotalUnread = 120
    expect(mount(BottomNav).find('.badge').text()).toBe('99+')

    chatState.getTotalUnread = 0
    expect(mount(BottomNav).find('.badge').exists()).toBe(false)
  })

  it('点击导航项跳转对应路由', async () => {
    const wrapper = mount(BottomNav)
    const items = wrapper.findAll('.nav-item')

    await items[0].trigger('click')
    expect(router.push).toHaveBeenCalledWith('/home')
    await items[2].trigger('click')
    expect(router.push).toHaveBeenCalledWith('/preferred')
  })

  it('导航具备可访问语义：landmark、aria-current 与可聚焦', () => {
    routeState.path = '/preferred'
    const wrapper = mount(BottomNav)

    expect(wrapper.find('[role="navigation"]').exists()).toBe(true)
    const items = wrapper.findAll('.nav-item')
    expect(items[2].attributes('aria-current')).toBe('page')
    expect(items[0].attributes('aria-current')).toBeUndefined()
    items.forEach((item) => expect(item.attributes('tabindex')).toBe('0'))
  })

  it('键盘 Enter 可触发导航', async () => {
    const wrapper = mount(BottomNav)

    await wrapper.findAll('.nav-item')[3].trigger('keydown', { key: 'Enter' })
    expect(router.push).toHaveBeenCalledWith('/mine')
  })
})
