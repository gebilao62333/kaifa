import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { wallet, toast, router, auth } = vi.hoisted(() => ({
  wallet: {
    getOverview: vi.fn(),
    getIncomeBreakdown: vi.fn(),
    getExpenseOverview: vi.fn()
  },
  toast: { success: vi.fn(), error: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  auth: { isLoggedIn: vi.fn() }
}))

vi.mock('@/services/walletService', () => ({ default: wallet }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/common', () => ({ isLoggedIn: auth.isLoggedIn }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/wallet', meta: {} })
}))

import Wallet from '@/pages/Wallet.vue'

const overview = {
  totalAssets: 1250,
  balance: 1250,
  grossIncome: 2000,
  todayIncome: 100,
  todayExpense: 30,
  totalWithdraw: 500
}

const mountPage = async () => {
  const wrapper = mount(Wallet)
  await flushPromises()
  return wrapper
}

describe('Wallet 资产口径与收支概览', () => {
  beforeEach(() => {
    wallet.getOverview.mockReset().mockResolvedValue({ data: overview })
    wallet.getIncomeBreakdown.mockReset().mockResolvedValue({
      data: { list: [{ name: '服务收入', amount: '2000.00', percent: 100, bgColor: '#eee' }] }
    })
    wallet.getExpenseOverview.mockReset().mockResolvedValue({
      data: { totalExpense: 130, todayExpense: 30 }
    })
    toast.error.mockReset()
    router.push.mockReset()
    router.replace.mockReset()
    auth.isLoggedIn.mockReset().mockReturnValue(true)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('总资产按金币展示并换算人民币（1 元 = 10 金币）', async () => {
    const wrapper = await mountPage()

    expect(wrapper.find('.balance-num').text()).toBe('1250.00')
    expect(wrapper.find('.balance-hint').text()).toBe('≈ ¥125.00')
  })

  it('今日概览四项分别取今日收入/支出、累计提现与累计收入', async () => {
    const wrapper = await mountPage()

    const text = wrapper.text()
    expect(text).toContain('+100.00')
    expect(text).toContain('-30.00')
    expect(text).toContain('500.00')
    expect(text).toContain('+2000.00')
  })

  it('点资产卡打开收入构成弹层，展示合计与来源明细', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.balance-card').trigger('click')
    await flushPromises()

    const sheet = wrapper.find('.breakdown-sheet')
    expect(sheet.exists()).toBe(true)
    expect(sheet.text()).toContain('收入来源构成')
    expect(sheet.text()).toContain('服务收入')
    expect(sheet.text()).toContain('2000.00')

    await wrapper.find('.breakdown-close').trigger('click')
    await flushPromises()
    expect(wrapper.find('.breakdown-sheet').exists()).toBe(false)
  })

  it('快捷入口：充值/提现分别跳对应页面', async () => {
    const wrapper = await mountPage()

    const actions = wrapper.findAll('.action-btn')
    await actions[0].trigger('click')
    await actions[1].trigger('click')

    expect(router.push).toHaveBeenNthCalledWith(1, '/recharge')
    expect(router.push).toHaveBeenNthCalledWith(2, '/withdraw')
  })

  it('未登录时提示并跳登录页，不拉取钱包数据', async () => {
    auth.isLoggedIn.mockReturnValue(false)
    await mountPage()

    expect(toast.error).toHaveBeenCalledWith('请先登录')
    expect(router.replace).toHaveBeenCalledWith('/login')
    expect(wallet.getOverview).not.toHaveBeenCalled()
  })
})
