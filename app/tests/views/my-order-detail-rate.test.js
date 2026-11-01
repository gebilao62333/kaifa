import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { orders, toast, router } = vi.hoisted(() => ({
  orders: {
    getOrders: vi.fn(),
    getOrderDetail: vi.fn(),
    evaluateOrder: vi.fn()
  },
  toast: { success: vi.fn(), error: vi.fn() },
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn() }
}))

vi.mock('@/services/orderService', () => ({ default: orders }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/my-order', meta: {} })
}))

import MyOrder from '@/pages/MyOrder.vue'

// status 3 = 已完成且未评价：列表里会同时出现「评价」和「申诉」
const finishedOrder = {
  orderId: 1001,
  orderNo: '202610280001',
  gameName: '王者荣耀',
  targetNickName: '搭子小李',
  targetAvatar: 'https://cdn.example.com/a.png',
  num: 2,
  totalPrice: 60,
  price: 30,
  status: 3,
  rated: false,
  createTime: 1700000000
}

const detailPayload = {
  ...finishedOrder,
  orderNo: '202610280001',
  user: { nickname: '下单用户' },
  targetUser: { nickname: '搭子小李' }
}

const mountPage = async () => {
  const wrapper = mount(MyOrder)
  await flushPromises()
  return wrapper
}

describe('MyOrder 详情与评价弹层', () => {
  beforeEach(() => {
    orders.getOrders.mockReset().mockResolvedValue({ data: { list: [finishedOrder], total: 1 } })
    orders.getOrderDetail.mockReset().mockResolvedValue({ data: detailPayload })
    orders.evaluateOrder.mockReset().mockResolvedValue({ data: {} })
    toast.success.mockReset()
    toast.error.mockReset()
  })

  it('点击订单卡片打开详情弹层并回填服务端详情', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.order-card').trigger('click')
    await flushPromises()

    expect(orders.getOrderDetail).toHaveBeenCalledWith(1001)
    const modal = wrapper.find('.detail-modal')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('202610280001')
    expect(modal.text()).toContain('搭子小李')
  })

  it('未选星时评价弹层的提交按钮不可用', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('.action-btn').find((btn) => btn.text() === '评价').trigger('click')
    await flushPromises()

    expect(wrapper.find('.rate-modal').exists()).toBe(true)
    expect(wrapper.find('.rate-modal .btn-submit').attributes('disabled')).toBeDefined()
  })

  it('选满 5 星并填写内容后提交，调用评价接口并关闭弹层', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('.action-btn').find((btn) => btn.text() === '评价').trigger('click')
    await flushPromises()

    const stars = wrapper.findAll('.star')
    expect(stars).toHaveLength(5)
    await stars[4].trigger('click')

    await wrapper.find('.comment-input').setValue('服务很专业')
    await wrapper.find('.rate-modal .btn-submit').trigger('click')
    await flushPromises()

    expect(orders.evaluateOrder).toHaveBeenCalledWith(1001, 5, '服务很专业')
    expect(wrapper.find('.rate-modal').exists()).toBe(false)
    expect(toast.success).toHaveBeenCalled()
  })

  it('评价接口失败时保留弹层并透传服务端文案', async () => {
    orders.evaluateOrder.mockRejectedValue(new Error('该订单已评价'))
    const wrapper = await mountPage()

    await wrapper.findAll('.action-btn').find((btn) => btn.text() === '评价').trigger('click')
    await flushPromises()
    await wrapper.findAll('.star')[4].trigger('click')
    await wrapper.find('.rate-modal .btn-submit').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('该订单已评价')
    // 失败不关弹层，用户可直接重试
    expect(wrapper.find('.rate-modal').exists()).toBe(true)
  })
})
