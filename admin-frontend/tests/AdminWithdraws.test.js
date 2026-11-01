import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { svc, toast, askConfirm, ui } = vi.hoisted(() => ({
  svc: {
    getWithdraws: vi.fn(),
    getWithdrawDetail: vi.fn(),
    approveWithdraw: vi.fn(),
    rejectWithdraw: vi.fn()
  },
  toast: { success: vi.fn(), error: vi.fn() },
  askConfirm: vi.fn(() => Promise.resolve(true)),
  // useAdminApi 内部依赖 @/common/config，测试里直接打桩，只保留页面用到的分页与格式化
  ui: {
    page: { value: 1 },
    pageSize: { value: 20 },
    total: { value: 0 },
    totalPages: { value: 1 },
    filterStatus: { value: '' },
    formatTime: (t) => String(t || '')
  }
}))

vi.mock('../src/services/adminService', () => ({ default: svc }))
vi.mock('../src/composables/useToast', () => ({ useToast: () => toast }))
vi.mock('../src/composables/useConfirm', () => ({ askConfirm }))
vi.mock('../src/composables/useAdminApi', () => ({ useAdminApi: () => ui }))

import AdminWithdraws from '../src/views/admin/AdminWithdraws.vue'

const pendingRow = {
  id: 66,
  userId: 11001,
  username: 'tester',
  amount: 100,
  fee: 5,
  actualPay: 95,
  withdrawType: '支付宝',
  auditStatus: 0,
  createTime: 1790000000
}

const mountPage = async () => {
  const wrapper = mount(AdminWithdraws, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

describe('AdminWithdraws 拒绝提现（T-3 强制退款）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    askConfirm.mockResolvedValue(true)
    svc.getWithdraws.mockResolvedValue({ code: 200, data: { list: [pendingRow], pagination: { total: 1 } } })
    svc.rejectWithdraw.mockResolvedValue({ code: 200 })
  })

  it('默认拒绝不带强制退款标记', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.btn-sm.warn').trigger('click')
    expect(wrapper.find('.reject-modal').exists()).toBe(true)

    await wrapper.find('.reject-modal .btn-danger').trigger('click')
    await flushPromises()

    expect(svc.rejectWithdraw).toHaveBeenCalledWith(66, '', false)
    expect(wrapper.find('.reject-modal').exists()).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('提现申请已拒绝')
  })

  it('勾选强制退款后以 true 提交，并在拒绝原因里透传内容', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.btn-sm.warn').trigger('click')
    await wrapper.find('.reject-modal textarea').setValue('账号信息有误')
    await wrapper.find('.force-refund input').setValue(true)
    await wrapper.find('.reject-modal .btn-danger').trigger('click')
    await flushPromises()

    expect(svc.rejectWithdraw).toHaveBeenCalledWith(66, '账号信息有误', true)
  })

  it('服务端因缺少扣款流水拦截时，保留弹窗并提示勾选强制退款', async () => {
    svc.rejectWithdraw.mockRejectedValue(
      new Error('该提现单没有扣款流水（可能为账本上线前的旧口径单），已阻断自动退款以免多退')
    )
    const wrapper = await mountPage()

    await wrapper.find('.btn-sm.warn').trigger('click')
    await wrapper.find('.reject-modal .btn-danger').trigger('click')
    await flushPromises()

    // 弹窗不关闭，便于管理员就地在勾选后重试
    expect(wrapper.find('.reject-modal').exists()).toBe(true)
    expect(wrapper.find('.force-refund-hint').exists()).toBe(true)
    // 长文案原样展示，不被「操作失败:」前缀淹没
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('没有扣款流水'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('重新打开弹窗会重置强制退款勾选与提示', async () => {
    svc.rejectWithdraw.mockRejectedValue(new Error('该提现单没有扣款流水'))
    const wrapper = await mountPage()

    await wrapper.find('.btn-sm.warn').trigger('click')
    await wrapper.find('.force-refund input').setValue(true)
    await wrapper.find('.reject-modal .btn-danger').trigger('click')
    await flushPromises()
    expect(wrapper.find('.force-refund-hint').exists()).toBe(true)

    // 关闭后重开：勾选与提示都必须回到初始态，避免上一单的状态影响下一单
    await wrapper.find('.reject-modal .close-btn').trigger('click')
    await wrapper.find('.btn-sm.warn').trigger('click')

    expect(wrapper.find('.force-refund input').element.checked).toBe(false)
    expect(wrapper.find('.force-refund-hint').exists()).toBe(false)
  })
})
