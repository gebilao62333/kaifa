import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { games, toast, router } = vi.hoisted(() => ({
  games: { getPool: vi.fn(), grabOrder: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() }
}))

vi.mock('@/services/gamesService', () => ({ default: games }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/paidan', meta: {} })
}))

import Paidan from '@/pages/Paidan.vue'

const pool = {
  data: {
    list: [
      { orderId: 501, orderNo: 'PD501', userNickName: '小王', nickName: '小王', gameName: '王者荣耀', price: 30, num: 2, totalPrice: 60, createTime: 1700000000 },
      { orderId: 502, orderNo: 'PD502', nickName: '小李', gameName: '和平精英', price: 20, num: 1, totalPrice: 20, createTime: 1700000100 }
    ]
  }
}

const mountPage = async () => {
  const wrapper = mount(Paidan)
  await flushPromises()
  return wrapper
}

describe('Paidan 抢单', () => {
  beforeEach(() => {
    games.getPool.mockReset().mockResolvedValue(pool)
    games.grabOrder.mockReset().mockResolvedValue({ data: {} })
    toast.success.mockReset()
    toast.error.mockReset()
    router.push.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('渲染派单池列表', async () => {
    const wrapper = await mountPage()

    expect(games.getPool).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('.order-card')).toHaveLength(2)
    expect(wrapper.text()).toContain('王者荣耀')
  })

  it('抢单成功后提示并移除该订单卡片', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('.apply-btn')[0].trigger('click')
    await flushPromises()

    expect(games.grabOrder).toHaveBeenCalledWith(501)
    expect(toast.success).toHaveBeenCalledWith('抢单成功，可在「我的订单」查看')
    // 抢到后该单 status 变 closed，列表只保留 active
    expect(wrapper.findAll('.order-card')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('王者荣耀')
  })

  it('抢单失败透传服务端文案，卡片保留可重试', async () => {
    games.grabOrder.mockRejectedValue(new Error('手慢了，订单已被抢走'))
    const wrapper = await mountPage()

    await wrapper.findAll('.apply-btn')[0].trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('手慢了，订单已被抢走')
    // 失败不改变本地状态：两张卡片都在，按钮可用
    expect(wrapper.findAll('.order-card')).toHaveLength(2)
    expect(wrapper.findAll('.apply-btn')[0].attributes('disabled')).toBeUndefined()
  })

  it('抢单失败且无 message 时回落默认文案', async () => {
    games.grabOrder.mockRejectedValue({})
    const wrapper = await mountPage()

    await wrapper.findAll('.apply-btn')[0].trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('抢单失败')
  })

  it('请求未返回时重复点击只发一次抢单请求', async () => {
    let resolveGrab
    games.grabOrder.mockReturnValue(new Promise((resolve) => { resolveGrab = resolve }))
    const wrapper = await mountPage()

    const firstCard = wrapper.findAll('.apply-btn')[0]
    firstCard.trigger('click')
    await flushPromises()
    firstCard.trigger('click')
    await flushPromises()

    expect(games.grabOrder).toHaveBeenCalledTimes(1)

    resolveGrab({ data: {} })
    await flushPromises()
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('详情弹层内抢单成功会收起弹层', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.order-card').trigger('click')
    await flushPromises()
    expect(wrapper.find('.order-detail-modal').exists()).toBe(true)

    await wrapper.find('.order-detail-modal .action-btn').trigger('click')
    await flushPromises()

    expect(games.grabOrder).toHaveBeenCalledWith(501)
    expect(wrapper.find('.order-detail-modal').exists()).toBe(false)
  })
})
