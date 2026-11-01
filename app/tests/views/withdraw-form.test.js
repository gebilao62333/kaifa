import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { wallet, pay, toast, router, auth } = vi.hoisted(() => ({
  wallet: { withdraw: vi.fn() },
  pay: { getWalletBalance: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  auth: { isLoggedIn: vi.fn() }
}))

vi.mock('@/services/walletService', () => ({ default: wallet }))
vi.mock('@/services/payService', () => ({ default: pay }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/common', () => ({ isLoggedIn: auth.isLoggedIn }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/withdraw', meta: {} })
}))
vi.mock('@/utils/filePicker', () => ({ openFilePicker: vi.fn() }))
vi.mock('@/services/mediaPicker', () => ({ chooseImages: vi.fn() }))
vi.mock('@/services/uploadService', () => ({ uploadFile: vi.fn() }))

import Withdraw from '@/pages/Withdraw.vue'

const mountPage = async (balance = 500) => {
  pay.getWalletBalance.mockResolvedValue({ data: { balance } })
  const wrapper = mount(Withdraw)
  await flushPromises()
  return wrapper
}

const setAmount = async (wrapper, amount) => {
  await wrapper.find('.amount-input').setValue(String(amount))
}

describe('Withdraw 提现表单校验与提交', () => {
  beforeEach(() => {
    wallet.withdraw.mockReset().mockResolvedValue({ data: {} })
    pay.getWalletBalance.mockReset()
    toast.success.mockReset()
    toast.error.mockReset()
    router.push.mockReset()
    router.replace.mockReset()
    auth.isLoggedIn.mockReset().mockReturnValue(true)
    // 失败分支页面会 console.error，测试里不打印噪音
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('未登录时回登录页且不拉余额', async () => {
    auth.isLoggedIn.mockReturnValue(false)
    const wrapper = await mountPage()

    expect(toast.error).toHaveBeenCalledWith('请先登录')
    expect(router.replace).toHaveBeenCalledWith('/login')
    expect(pay.getWalletBalance).not.toHaveBeenCalled()
    expect(wrapper.find('.withdraw-btn').attributes('disabled')).toBeDefined()
  })

  it('低于起提额时按钮禁用并提示最低金额', async () => {
    const wrapper = await mountPage(500)
    await wrapper.find('.receiver-input').setValue('张三')
    await setAmount(wrapper, 99)

    expect(wrapper.find('.withdraw-btn').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.withdraw-btn').text()).toContain('最低提现 100 金币')
  })

  it('超过可提现余额时按钮禁用并提示超出', async () => {
    const wrapper = await mountPage(500)
    await wrapper.find('.receiver-input').setValue('张三')
    await setAmount(wrapper, 600)

    expect(wrapper.find('.withdraw-btn').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.withdraw-btn').text()).toContain('超出可提现余额')
  })

  it('手续费与到账金额按 5% + 10:1 口径展示', async () => {
    const wrapper = await mountPage(5000)
    await setAmount(wrapper, 1000)

    const text = wrapper.text()
    // 1000 金币 · 5% = 50 金币（≈¥5.00），到账 950 金币 = ¥95.00
    expect(text).toContain('50.00 金币 ≈ ¥5.00')
    expect(text).toContain('¥ 95.00')
  })

  it('支付宝方式补齐姓名与账号后提交完整收款信息', async () => {
    const wrapper = await mountPage(5000)
    await setAmount(wrapper, 1000)
    await wrapper.find('.receiver-input').setValue('张三')
    // 支付宝是默认方式，账号输入框是该方式下的第二个 receiver-input
    const inputs = wrapper.findAll('.receiver-input')
    await inputs[1].setValue('zhangsan@example.com')

    expect(wrapper.find('.withdraw-btn').attributes('disabled')).toBeUndefined()
    await wrapper.find('.withdraw-btn').trigger('click')
    await flushPromises()

    expect(wallet.withdraw).toHaveBeenCalledWith({
      amount: 1000,
      type: 1,
      account: 'zhangsan@example.com',
      name: '张三',
      image: '',
      bank: ''
    })
    expect(toast.success).toHaveBeenCalledWith('提现申请已提交')
  })

  it('提交失败时透传服务端文案且按钮恢复可用', async () => {
    wallet.withdraw.mockRejectedValue(new Error('可提现余额不足'))
    const wrapper = await mountPage(5000)
    await setAmount(wrapper, 1000)
    await wrapper.find('.receiver-input').setValue('张三')
    await wrapper.findAll('.receiver-input')[1].setValue('zhangsan@example.com')

    await wrapper.find('.withdraw-btn').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('可提现余额不足')
    expect(wrapper.find('.withdraw-btn').attributes('disabled')).toBeUndefined()
  })
})
