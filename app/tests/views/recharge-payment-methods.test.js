import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { pay, toast, router } = vi.hoisted(() => ({
  pay: {
    getPackages: vi.fn(),
    getWalletBalance: vi.fn(),
    getPaymentSettings: vi.fn()
  },
  toast: { success: vi.fn(), error: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() }
}))

vi.mock('@/services/payService', () => ({ default: pay }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/recharge', meta: {} })
}))

import Recharge from '@/pages/Recharge.vue'

const mountPage = async () => {
  const wrapper = mount(Recharge)
  await flushPromises()
  return wrapper
}

const methodNames = (wrapper) =>
  wrapper.findAll('.payment-item').map((item) => item.find('.pay-name').text())

describe('Recharge 支付方式开关联动', () => {
  beforeEach(() => {
    pay.getPackages.mockReset().mockResolvedValue({ data: [] })
    pay.getWalletBalance.mockReset().mockResolvedValue({ data: { balance: 100 } })
    toast.error.mockReset()
    router.push.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('后台关闭支付宝后只展示微信与卡密', async () => {
    pay.getPaymentSettings.mockResolvedValue({
      data: { alipayEnabled: false, wechatPayEnabled: true }
    })
    const wrapper = await mountPage()

    expect(methodNames(wrapper)).toEqual(['微信支付', '卡密充值'])
  })

  it('两个渠道都关闭时只剩卡密，且默认方式回退为卡密', async () => {
    pay.getPaymentSettings.mockResolvedValue({
      data: { alipayEnabled: false, wechatPayEnabled: false }
    })
    const wrapper = await mountPage()

    expect(methodNames(wrapper)).toEqual(['卡密充值'])

    await wrapper.find('.recharge-btn').trigger('click')
    await flushPromises()

    // 默认 payMethod 是 wechat，被关闭后必须回退 card，否则会跳到一个不可用的支付方式
    expect(router.push).toHaveBeenCalledWith('/card-recharge')
  })

  it('当前选中渠道被关闭时回退到剩余的第一个可用渠道', async () => {
    pay.getPaymentSettings.mockResolvedValue({
      data: { alipayEnabled: true, wechatPayEnabled: false }
    })
    const wrapper = await mountPage()

    await wrapper.find('.recharge-btn').trigger('click')
    await flushPromises()

    const url = decodeURIComponent(router.push.mock.calls[0][0])
    expect(url).toContain('/payment-gateway?')
    expect(url).toContain('method=alipay')
  })

  it('开关接口失败时保持全部渠道可用，避免设置异常导致无法充值', async () => {
    pay.getPaymentSettings.mockRejectedValue(new Error('设置表不可用'))
    const wrapper = await mountPage()

    expect(methodNames(wrapper)).toEqual(['支付宝', '微信支付', '卡密充值'])
  })

  it('卡密入口始终存在且文案指向卡密充值页', async () => {
    pay.getPaymentSettings.mockResolvedValue({
      data: { alipayEnabled: false, wechatPayEnabled: false }
    })
    const wrapper = await mountPage()

    const card = wrapper.findAll('.payment-item')[0]
    expect(card.text()).toContain('卡密充值')
    expect(card.text()).toContain('前往卡密充值页')
  })
})
