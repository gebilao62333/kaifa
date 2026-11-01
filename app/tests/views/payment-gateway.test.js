import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { pay, sdk, toast, router, routeState, userStore } = vi.hoisted(() => ({
  pay: {
    getWalletBalance: vi.fn(),
    createWxOrder: vi.fn(),
    getOrderStatus: vi.fn(),
    redeemCard: vi.fn(),
    createAlipayOrder: vi.fn()
  },
  sdk: { invokeWechatJsapi: vi.fn(), invokeAlipay: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  routeState: { query: {} },
  userStore: { fetchUserInfo: vi.fn() }
}))

vi.mock('@/services/payService', () => ({ default: pay }))
vi.mock('@/services/paymentSdk', () => ({ default: sdk }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => routeState
}))
vi.mock('@/store/user-info', () => ({ useUserStore: () => userStore }))

import PaymentGateway from '@/pages/PaymentGateway.vue'

const mountWith = async (query) => {
  routeState.query = query
  const wrapper = mount(PaymentGateway)
  await flushPromises()
  return wrapper
}

describe('PaymentGateway 金额透传与支付结果判定', () => {
  beforeEach(() => {
    Object.values(pay).forEach((fn) => fn.mockReset())
    Object.values(sdk).forEach((fn) => fn.mockReset())
    Object.values(toast).forEach((fn) => fn.mockReset())
    router.push.mockReset()
    router.back.mockReset()
    userStore.fetchUserInfo.mockReset().mockResolvedValue({})
    pay.getWalletBalance.mockResolvedValue({ data: { balance: 500 } })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('充值走微信渠道时金额按元展示，未带套餐时不可支付', async () => {
    const wrapper = await mountWith({ type: 'recharge', method: 'wechat', amount: '12.35' })

    expect(wrapper.find('.amount-value').text()).toBe('¥12.35')
    expect(wrapper.find('.pay-now-btn').attributes('disabled')).toBeDefined()
  })

  it('指定套餐时可直接支付，下单只透传套餐ID', async () => {
    pay.createWxOrder.mockResolvedValue({ data: { codeUrl: 'weixin://wxpay/test', orderNo: 'WX001' } })
    pay.getOrderStatus.mockResolvedValue({ data: { status: 1 } })
    const wrapper = await mountWith({ type: 'recharge', method: 'wechat', packageId: '3', amount: '30' })

    expect(wrapper.find('.pay-now-btn').attributes('disabled')).toBeUndefined()
    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()

    expect(pay.createWxOrder).toHaveBeenCalledWith(3, { tradeType: 'NATIVE' })
  })

  it('自定义金额（packageId=0）把元金额一并传给下单接口', async () => {
    pay.createWxOrder.mockResolvedValue({ data: { codeUrl: 'weixin://wxpay/test', orderNo: 'WX002' } })
    pay.getOrderStatus.mockResolvedValue({ data: { status: 1 } })
    const wrapper = await mountWith({
      type: 'recharge',
      method: 'wechat',
      packageId: '0',
      amount: '12.35'
    })

    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()

    expect(pay.createWxOrder).toHaveBeenCalledWith(0, { tradeType: 'NATIVE', amount: 12.35 })
  })

  it('轮询到服务端已支付后展示成功态并刷新余额与用户资料', async () => {
    pay.createWxOrder.mockResolvedValue({ data: { codeUrl: 'weixin://wxpay/test', orderNo: 'WX003' } })
    pay.getOrderStatus.mockResolvedValue({ data: { status: 1 } })
    const wrapper = await mountWith({
      type: 'recharge',
      method: 'wechat',
      packageId: '3',
      amount: '30'
    })

    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()

    expect(pay.getOrderStatus).toHaveBeenCalledWith('WX003')
    expect(wrapper.find('.done-state').exists()).toBe(true)
    expect(wrapper.find('.done-balance').text()).toContain('500.00')
    expect(userStore.fetchUserInfo).toHaveBeenCalled()
  })

  it('轮询未支付时保持待支付态，「我已完成支付」查不到则提示而不伪造成功', async () => {
    pay.createWxOrder.mockResolvedValue({ data: { codeUrl: 'weixin://wxpay/test', orderNo: 'WX004' } })
    // 轮询始终返回未支付（status 0），点击按钮时同样返回未支付
    pay.getOrderStatus.mockResolvedValue({ data: { status: 0 } })
    const wrapper = await mountWith({
      type: 'recharge',
      method: 'wechat',
      packageId: '3',
      amount: '30'
    })

    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.done-state').exists()).toBe(false)
    expect(wrapper.find('.qr-check-btn').exists()).toBe(true)

    await wrapper.find('.qr-check-btn').trigger('click')
    await flushPromises()

    expect(wrapper.find('.done-state').exists()).toBe(false)
    expect(toast.info).toHaveBeenCalledWith('尚未检测到支付完成，请扫码支付后再试')
  })

  it('卡密方式未填卡号密码时不可提交，填完后兑换并展示余额', async () => {
    pay.redeemCard.mockResolvedValue({ data: {} })
    pay.getWalletBalance.mockResolvedValue({ data: { balance: 900 } })
    const wrapper = await mountWith({ type: 'recharge', method: 'card' })

    expect(wrapper.find('.pay-now-btn').attributes('disabled')).toBeDefined()

    const inputs = wrapper.findAll('.card-input')
    await inputs[0].setValue('KAIFA-0001')
    await inputs[1].setValue('123456')
    expect(wrapper.find('.pay-now-btn').attributes('disabled')).toBeUndefined()

    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()

    expect(pay.redeemCard).toHaveBeenCalledWith('KAIFA-0001', '123456')
    expect(wrapper.find('.done-state').exists()).toBe(true)
    expect(wrapper.find('.done-balance').text()).toContain('900.00')
  })

  it('卡密兑换失败时透传服务端文案且不进入成功态', async () => {
    pay.redeemCard.mockRejectedValue(new Error('卡密已被使用'))
    const wrapper = await mountWith({ type: 'recharge', method: 'card' })

    const inputs = wrapper.findAll('.card-input')
    await inputs[0].setValue('KAIFA-0002')
    await inputs[1].setValue('654321')
    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('卡密已被使用')
    expect(wrapper.find('.done-state').exists()).toBe(false)
  })

  it('订单支付成功后点完成，带 paidOrderId 回订单页触发静默刷新', async () => {
    pay.createWxOrder.mockResolvedValue({ data: { codeUrl: 'weixin://wxpay/test', orderNo: 'WX005' } })
    pay.getOrderStatus.mockResolvedValue({ data: { status: 1 } })
    const wrapper = await mountWith({
      type: 'order',
      method: 'wechat',
      packageId: '3',
      amount: '30',
      orderId: '88'
    })

    await wrapper.find('.pay-now-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.done-state').exists()).toBe(true)

    await wrapper.find('.done-btn').trigger('click')
    await flushPromises()

    expect(router.push).toHaveBeenCalledWith({ path: '/my-order', query: { paidOrderId: '88' } })
  })

  it('未开通的支付方式按钮不可点，也不发起任何下单请求', async () => {
    const wrapper = await mountWith({ type: 'recharge', method: 'coin', amount: '10' })

    expect(wrapper.find('.pay-now-btn').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.pay-now-btn').text()).toBe('暂未开通')
    expect(pay.createWxOrder).not.toHaveBeenCalled()
    expect(pay.redeemCard).not.toHaveBeenCalled()
  })
})
