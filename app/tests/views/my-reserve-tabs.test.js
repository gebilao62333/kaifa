import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { reserve, toast, router } = vi.hoisted(() => ({
  reserve: { getReserveList: vi.fn(), getSlots: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
  router: { back: vi.fn(), push: vi.fn() }
}))

vi.mock('@/services/reserveService', () => ({ default: reserve }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({ useRouter: () => router }))
vi.mock('@/store/user-info', () => ({ useUserStore: () => ({ userId: 0 }) }))

import MyReserve from '@/pages/MyReserve.vue'

const mountOptions = { global: { stubs: { SafeImage: true, picker: true } } }

describe('MyReserve 状态 Tab', () => {
  beforeEach(() => {
    reserve.getReserveList.mockReset().mockResolvedValue({ data: { list: [] } })
    reserve.getSlots.mockReset()
    toast.success.mockReset()
    toast.error.mockReset()
  })

  it('补齐「已拒绝(2)」Tab，切换后按 status=2 查询', async () => {
    const wrapper = mount(MyReserve, mountOptions)
    await flushPromises()

    const labels = wrapper.findAll('.tab-item').map(t => t.text())
    expect(labels).toEqual(['待确认', '已确认', '已拒绝', '已完成', '已取消'])

    const rejectedTab = wrapper.findAll('.tab-item').find(t => t.text() === '已拒绝')
    await rejectedTab.trigger('click')
    await flushPromises()

    expect(reserve.getReserveList).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 2,
      role: 'user',
      page: 1,
      pageSize: 50
    }))
  })

  it('切换「我收到的」视角时回到待确认 Tab，不会停在不可见状态', async () => {
    const wrapper = mount(MyReserve, mountOptions)
    await flushPromises()

    const rejectedTab = wrapper.findAll('.tab-item').find(t => t.text() === '已拒绝')
    await rejectedTab.trigger('click')
    await flushPromises()

    await wrapper.findAll('.role-btn')[1].trigger('click')
    await flushPromises()

    expect(wrapper.find('.tab-item.active').text()).toBe('待确认')
    expect(reserve.getReserveList).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 0,
      role: 'companion'
    }))
  })

  it('首载在途时切换「我收到的」，迟到的旧响应不覆盖新视角', async () => {
    let resolveFirst
    reserve.getReserveList
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
      .mockResolvedValue({ data: { list: [{ reserveId: 2, companionName: '新视角', status: 0 }] } })

    const wrapper = mount(MyReserve, mountOptions)
    // 首载（role=user）请求未返回时就点「我收到的」
    await wrapper.findAll('.role-btn')[1].trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('新视角')

    // 旧的首载响应迟到，不得覆盖「我收到的」列表
    resolveFirst({ data: { list: [{ reserveId: 1, companionName: '旧数据', status: 0 }] } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('旧数据')
    expect(wrapper.text()).toContain('新视角')
  })
})
