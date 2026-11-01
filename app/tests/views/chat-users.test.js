import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const { home, virtual, router } = vi.hoisted(() => ({
  home: { getRecommendCompanions: vi.fn() },
  virtual: { getVirtualUsers: vi.fn() },
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn() }
}))

vi.mock('@/services/homeService', () => ({ default: home }))
vi.mock('@/services/virtualUserService', () => ({ virtualUserService: virtual }))
vi.mock('@/common/route', () => ({ useRouter: () => router }))

import ChatUsers from '@/pages/ChatUsers.vue'

const payload = (list) => ({ code: 200, data: { total: list.length, list } })

describe('ChatUsers 交友列表', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    localStorage.setItem('token', 'test-token')
    home.getRecommendCompanions.mockReset()
    virtual.getVirtualUsers.mockReset()
    virtual.getVirtualUsers.mockResolvedValue(payload([]))
    router.push.mockReset()
  })

  it('默认「推荐」Tab 渲染用户，不再因 online 字段缺失恒空', async () => {
    home.getRecommendCompanions.mockResolvedValue(payload([
      { userId: 300001, nickname: '男搭子', sex: 1, city: '重庆', tags: ['王者'] },
      { userId: 300002, nickname: '女搭子', sex: 2, city: '成都', tags: ['和平'] }
    ]))
    const wrapper = mount(ChatUsers)
    await flushPromises()

    expect(wrapper.findAll('.user-item')).toHaveLength(2)
    expect(wrapper.text()).toContain('男搭子')
    // 固定标签已由「全部」改为「推荐」（口号 Top10 标签在右侧横滑）
    expect(wrapper.find('.tab-item.active').text()).toContain('推荐')
    // online 缺失时按离线展示（黑灰色）
    const status = wrapper.findAll('.status-text')
    expect(status).toHaveLength(2)
    expect(status[0].text()).toBe('离线')
    expect(status[0].classes()).not.toContain('online')
  })

  it('在线显示绿色，离线显示黑灰色', async () => {
    home.getRecommendCompanions.mockResolvedValue(payload([
      { userId: 300001, nickname: '在线搭子', sex: 1, online: 1, tags: [] },
      { userId: 300002, nickname: '离线搭子', sex: 2, online: 0, tags: [] }
    ]))
    const wrapper = mount(ChatUsers)
    await flushPromises()

    const status = wrapper.findAll('.status-text')
    expect(status[0].text()).toBe('在线')
    expect(status[0].classes()).toContain('online')
    expect(status[1].text()).toBe('离线')
    expect(status[1].classes()).not.toContain('online')
  })

  it('口号标签按出现热度生成，点击后按 slogans 过滤用户', async () => {
    home.getRecommendCompanions.mockResolvedValue(payload([
      { userId: 300001, nickname: '王者用户', sex: 1, slogans: ['王者荣耀'] },
      { userId: 300002, nickname: '和平用户', sex: 2, slogans: ['和平精英'] }
    ]))
    const wrapper = mount(ChatUsers)
    await flushPromises()

    // 两个口号热度相同，均进入右侧横滑标签区
    const tabs = wrapper.findAll('.tab-item')
    const targetTab = tabs.find((t) => t.text().includes('王者荣耀'))
    expect(targetTab).toBeTruthy()
    await targetTab.trigger('click')
    await flushPromises()

    const items = wrapper.findAll('.user-item')
    expect(items).toHaveLength(1)
    expect(items[0].text()).toContain('王者用户')
  })

  it('真实搭子与虚拟人合并为同一列表，虚拟人追加在搭子之后', async () => {
    home.getRecommendCompanions.mockResolvedValue(payload([
      { userId: 300001, nickname: '男搭子', sex: 1, tags: [] }
    ]))
    virtual.getVirtualUsers.mockResolvedValue(payload([
      { id: 101, name: '萌妹子', gender: 2, age: 22, region: '北京', online_status: 1 }
    ]))
    const wrapper = mount(ChatUsers)
    await flushPromises()

    const items = wrapper.findAll('.user-item')
    expect(items).toHaveLength(2)
    expect(items[0].text()).toContain('男搭子')
    expect(items[1].text()).toContain('萌妹子')
    // 虚拟人展示年龄标签，与其他卡片同一套样式，无额外身份标记
    expect(items[1].text()).toContain('22岁')
    expect(items[1].text()).toContain('在线')
  })

  it('虚拟人接口失败时仍展示真实搭子', async () => {
    home.getRecommendCompanions.mockResolvedValue(payload([
      { userId: 300001, nickname: '男搭子', sex: 1, tags: [] }
    ]))
    virtual.getVirtualUsers.mockRejectedValue(new Error('virtual down'))
    const wrapper = mount(ChatUsers)
    await flushPromises()

    expect(wrapper.findAll('.user-item')).toHaveLength(1)
    expect(wrapper.text()).toContain('男搭子')
  })
})
