import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { convertToCoins } from '@/utils/currency'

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

// 「其他金额」固定追加在档位列表末尾，按文案定位才不会受档位数量影响
const customItem = (wrapper) =>
  wrapper.findAll('.amount-item').find((item) => item.text().includes('其他金额'))

describe('Recharge 充值档位与支付方式', () => {
  beforeEach(() => {
    pay.getWalletBalance.mockReset().mockResolvedValue({ data: { balance: 500 } })
    pay.getPaymentSettings.mockReset().mockResolvedValue({
      data: { alipayEnabled: true, wechatPayEnabled: true }
    })
    toast.success.mockReset()
    toast.error.mockReset()
    router.push.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('优先使用服务端套餐，不再用内置兜底档位', async () => {
    pay.getPackages.mockReset().mockResolvedValue({
      data: [{ id: 9, coins: 500, price: 50, tag: '超值', bonus: 20 }]
    })
    const wrapper = await mountPage()

    const items = wrapper.findAll('.amount-item')
    // 1 个服务端套餐 + 1 个「其他金额」
    expect(items).toHaveLength(2)
    expect(items[0].text()).toContain('500 金币')
    expect(items[0].text()).toContain('¥50')
    expect(items[0].text()).toContain('赠 20 金币')
    expect(items[1].text()).toContain('其他金额')
  })

  it('套餐接口失败时回退内置档位，且档位保持 1 元 = 10 金币', async () => {
    pay.getPackages.mockReset().mockRejectedValue(new Error('network down'))
    const wrapper = await mountPage()

    const items = wrapper.findAll('.amount-item')
    expect(items.length).toBeGreaterThan(1)

    // 逐档校验换算比例：防止后续改档位时把金币/元比例改错（资损源头）
    items.forEach((item) => {
      const text = item.text()
      if (text.includes('其他金额')) return
      const coins = Number(text.match(/(\d+)\s*金币/)[1])
      const price = Number(text.match(/¥\s*([\d.]+)/)[1])
      expect(coins).toBe(convertToCoins(price))
    })
  })

  it('自定义金额小于 0.01 元时拦截并提示', async () => {
    pay.getPackages.mockReset().mockResolvedValue({ data: [] })
    const wrapper = await mountPage()

    await customItem(wrapper).trigger('click')
    await wrapper.find('.custom-input').setValue('0.001')
    await wrapper.find('.recharge-btn').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('请输入有效的充值金额')
    expect(router.push).not.toHaveBeenCalled()
  })

  it('自定义金额按两位小数归一后带 packageId=0 跳转支付网关', async () => {
    pay.getPackages.mockReset().mockResolvedValue({ data: [] })
    const wrapper = await mountPage()

    await customItem(wrapper).trigger('click')
    await wrapper.find('.custom-input').setValue('12.345')
    await flushPromises()
    await wrapper.find('.recharge-btn').trigger('click')
    await flushPromises()

    expect(router.push).toHaveBeenCalledTimes(1)
    const url = router.push.mock.calls[0][0]
    expect(url).toContain('/payment-gateway?')
    expect(decodeURIComponent(url)).toContain('amount=12.35')
    expect(decodeURIComponent(url)).toContain('packageId=0')
    expect(decodeURIComponent(url)).toContain('method=wechat')
  })

  it('选择卡密充值只跳转卡密页，不创建支付单', async () => {
    pay.getPackages.mockReset().mockResolvedValue({ data: [] })
    const wrapper = await mountPage()

    const cardItem = wrapper.findAll('.payment-item').find((m) => m.text().includes('卡密'))
    await cardItem.trigger('click')
    await wrapper.find('.recharge-btn').trigger('click')
    await flushPromises()

    expect(router.push).toHaveBeenCalledWith('/card-recharge')
    expect(router.push).toHaveBeenCalledTimes(1)
  })
})
