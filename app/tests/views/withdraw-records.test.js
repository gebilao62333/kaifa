import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { wallet, toast, router, auth } = vi.hoisted(() => ({
  wallet: { getWithdrawRecords: vi.fn(), getOverview: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  auth: { isLoggedIn: vi.fn() }
}))

vi.mock('@/services/walletService', () => ({ default: wallet }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/common', () => ({ isLoggedIn: auth.isLoggedIn }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/withdraw-records', meta: {} })
}))

import WithdrawRecords from '@/pages/WithdrawRecords.vue'

// 三种状态混合：数字 1/2/0 是后端 xn_withdraw 的真实口径
const records = [
  { id: 1, type: 1, account: 'zhangsan@example.com', amount: 1000, status: 1, createTime: 1700000000 },
  { id: 2, type: 3, account: '6222021234567890', amount: 500, status: 2, createTime: 1700000100 },
  { id: 3, type: 2, account: 'wx_abc', amount: 300, status: 0, createTime: 1700000200 }
]

const mountPage = async () => {
  const wrapper = mount(WithdrawRecords)
  await flushPromises()
  return wrapper
}

describe('WithdrawRecords 状态与金额口径', () => {
  beforeEach(() => {
    wallet.getWithdrawRecords.mockReset().mockResolvedValue({ data: records })
    wallet.getOverview.mockReset().mockResolvedValue({ data: { balance: 250, totalAssets: 9999 } })
    toast.error.mockReset()
    router.replace.mockReset()
    auth.isLoggedIn.mockReset().mockReturnValue(true)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('数字状态按 1 已到账 / 2 已拒绝 / 0 处理中 展示', async () => {
    const wrapper = await mountPage()

    const statuses = wrapper.findAll('.record-status')
    expect(statuses).toHaveLength(3)
    expect(statuses[0].text()).toBe('已到账')
    expect(statuses[0].classes()).toContain('success')
    expect(statuses[1].text()).toBe('已拒绝')
    expect(statuses[1].classes()).toContain('rejected')
    expect(statuses[2].text()).toBe('处理中')
    expect(statuses[2].classes()).toContain('pending')
  })

  it('兼容字符串状态 approved / rejected 与 is_check 回退字段', async () => {
    wallet.getWithdrawRecords.mockResolvedValue({
      data: [
        { id: 4, type: 1, account: 'a@b.com', amount: 100, status: 'approved' },
        { id: 5, type: 1, account: 'c@d.com', amount: 100, status: 'rejected' },
        { id: 6, type: 1, account: 'e@f.com', amount: 100, is_check: 1 }
      ]
    })
    const wrapper = await mountPage()

    const statuses = wrapper.findAll('.record-status')
    expect(statuses[0].text()).toBe('已到账')
    expect(statuses[1].text()).toBe('已拒绝')
    // 只有 is_check、没有 status 时也要能识别为已通过
    expect(statuses[2].text()).toBe('已到账')
  })

  it('累计提现只累加已到账的单，被拒绝的不计入', async () => {
    const wrapper = await mountPage()

    // 1000 到账 + 500 被拒 + 300 处理中 → 累计应为 1000.00
    expect(wrapper.find('.total').text()).toContain('1000.00')
    expect(wrapper.find('.total').text()).not.toContain('1800.00')
  })

  it('可提现余额取 balance 而不是总资产 totalAssets', async () => {
    const wrapper = await mountPage()

    // balance=250、totalAssets=9999，展示必须是可提现的 250
    expect(wrapper.text()).toContain('可提现余额')
    expect(wrapper.text()).toContain('250.00')
    expect(wrapper.text()).not.toContain('9999.00')
  })

  it('收款账号按类型脱敏：邮箱留首字符、卡号只留后四位', async () => {
    const wrapper = await mountPage()

    const text = wrapper.text()
    expect(text).toContain('z***@example.com')
    expect(text).toContain('尾号7890')
    // 完整卡号不应出现在页面上
    expect(text).not.toContain('6222021234567890')
  })

  it('未登录时提示并跳登录页，不发请求', async () => {
    auth.isLoggedIn.mockReturnValue(false)
    const wrapper = await mountPage()

    expect(toast.error).toHaveBeenCalledWith('请先登录')
    expect(router.replace).toHaveBeenCalledWith('/login')
    expect(wallet.getWithdrawRecords).not.toHaveBeenCalled()
    expect(wrapper.findAll('.record-status')).toHaveLength(0)
  })
})
