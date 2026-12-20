import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { auth, router } = vi.hoisted(() => ({
  auth: { getLikes: vi.fn(), follow: vi.fn() },
  router: { back: vi.fn(), push: vi.fn() }
}))

vi.mock('@/services/authService', () => ({ default: auth }))
vi.mock('@/common/route', () => ({ useRouter: () => router, useRoute: () => ({ query: {}, params: {}, path: '/', meta: {} }) }))

import LikesRecords from '@/pages/LikesRecords.vue'

const rows = (list, extra = {}) => ({ data: { list, total: list.length, page: 1, pageSize: 20, ...extra } })

const mountOptions = { global: { directives: { 'img-fallback': {} } } }

describe('LikesRecords C-11 分页与关注', () => {
  beforeEach(() => {
    auth.getLikes.mockReset()
    auth.follow.mockReset().mockResolvedValue({ data: { code: 200 } })
    router.push.mockReset()
  })

  it('首屏按 page=1/pageSize=20 拉取，并展示服务端总数', async () => {
    auth.getLikes.mockResolvedValue(rows([
      { userId: 300002, nickname: '已关注的人', avatar: 'a', time: 1700000000, isFollowed: true }
    ], { total: 37 }))
    const wrapper = mount(LikesRecords, mountOptions)
    await flushPromises()

    expect(auth.getLikes).toHaveBeenCalledWith({ page: 1, pageSize: 20 })
    expect(wrapper.find('.total').text()).toContain('37')
    expect(wrapper.findAll('.item-tag')[0].text()).toBe('已关注')
  })

  it('点击关注调用服务端并立即置为已关注', async () => {
    auth.getLikes.mockResolvedValue(rows([
      { userId: 300003, nickname: '陌生人', avatar: 'b', time: 1700000001, isFollowed: false }
    ]))
    const wrapper = mount(LikesRecords, mountOptions)
    await flushPromises()

    await wrapper.find('.item-tag.follow').trigger('click')
    await flushPromises()

    expect(auth.follow).toHaveBeenCalledWith(300003)
    expect(wrapper.find('.item-tag').text()).toBe('已关注')
  })

  it('还有下一页时展示「加载更多」，点击追加第二页', async () => {
    auth.getLikes
      .mockResolvedValueOnce(rows([
        { userId: 300004, nickname: '第一页', avatar: 'c', time: 1700000002 }
      ], { total: 2, hasMore: true }))
      .mockResolvedValueOnce(rows([
        { userId: 300005, nickname: '第二页', avatar: 'd', time: 1700000003 }
      ], { total: 2, hasMore: false }))

    const wrapper = mount(LikesRecords, mountOptions)
    await flushPromises()
    expect(wrapper.find('.load-more').exists()).toBe(true)

    await wrapper.find('.load-more').trigger('click')
    await flushPromises()

    expect(auth.getLikes).toHaveBeenLastCalledWith({ page: 2, pageSize: 20 })
    expect(wrapper.findAll('.like-item')).toHaveLength(2)
    expect(wrapper.find('.load-more').exists()).toBe(false)
  })

  it('无更多数据时不渲染「加载更多」', async () => {
    auth.getLikes.mockResolvedValue(rows([
      { userId: 300006, nickname: '唯一', avatar: 'e', time: 1700000004 }
    ], { hasMore: false }))
    const wrapper = mount(LikesRecords, mountOptions)
    await flushPromises()

    expect(wrapper.find('.load-more').exists()).toBe(false)
  })
})
