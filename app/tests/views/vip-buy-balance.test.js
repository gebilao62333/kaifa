import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { vip, toast, router, userStore } = vi.hoisted(() => ({
  vip: {
    getVipPackages: vi.fn(),
    getUserVipInfo: vi.fn(),
    createVipOrder: vi.fn(),
    completeVipOrder: vi.fn(),
    getVipOrders: vi.fn(),
    getVipOrderStatus: vi.fn()
  },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), show: vi.fn() },
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn() },
  userStore: { isLogin: true, vipLevel: 0, balance: 0, fetchUserInfo: vi.fn() }
}))

vi.mock('@/services/vipService', () => ({ default: vip, ...vip }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({ useRouter: () => router }))
vi.mock('@/store/user-info', () => ({ useUserStore: () => userStore }))

import VipCenter from '@/pages/VipCenter.vue'
import { confirmState, settleConfirm } from '@/composables/useConfirm'

// 服务端只下发一个高价套餐，便于用余额做二分（够 / 不够）
const packagePayload = {
  data: [{ id: 7, name: '测试年卡', price: 2680, duration: 365 }]
}

const mountPage = async () => {
  const wrapper = mount(VipCenter)
  await flushPromises()
  return wrapper
}

describe('VipCenter 开通 VIP 的余额校验', () => {
  beforeEach(() => {
    vip.getVipPackages.mockReset().mockResolvedValue(packagePayload)
    vip.getUserVipInfo.mockReset().mockResolvedValue({ data: { isVip: false, expireTime: null } })
    vip.createVipOrder.mockReset().mockResolvedValue({ data: { orderNo: 'VIP0007', packageName: '测试年卡' } })
    vip.completeVipOrder.mockReset().mockResolvedValue({ data: { status: 1 } })
    vip.getVipOrders.mockReset().mockResolvedValue({ data: { list: [], total: 0 } })
    userStore.balance = 0
    userStore.fetchUserInfo.mockReset().mockResolvedValue({ success: true })
    toast.success.mockReset()
    toast.error.mockReset()
    router.push.mockReset()
    router.back.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('进入页面就用服务端数据刷新余额，避免用旧快照做预判', async () => {
    await mountPage()

    expect(userStore.fetchUserInfo).toHaveBeenCalled()
  })

  it('余额不足时直接引导充值，不创建待支付订单', async () => {
    userStore.balance = 100
    const wrapper = await mountPage()

    await wrapper.find('.pkg-buy-btn').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('金币不足，请先充值')
    expect(router.push).toHaveBeenCalledWith('/recharge')
    // 关键：不落 status=0 的垃圾订单
    expect(vip.createVipOrder).not.toHaveBeenCalled()
    expect(vip.completeVipOrder).not.toHaveBeenCalled()
  })

  it('余额充足时创建订单并完成开通', async () => {
    userStore.balance = 5000
    const wrapper = await mountPage()

    await wrapper.find('.pkg-buy-btn').trigger('click')
    await flushPromises()

    // 扣费前先走站内确认，确认前不创建订单
    expect(confirmState.visible).toBe(true)
    expect(vip.createVipOrder).not.toHaveBeenCalled()
    settleConfirm(true)
    await flushPromises()

    expect(vip.createVipOrder).toHaveBeenCalledWith(7)
    expect(vip.completeVipOrder).toHaveBeenCalledWith('VIP0007')
    expect(toast.success).toHaveBeenCalled()
    expect(router.back).toHaveBeenCalled()
  })

  it('本地预判漏掉时（余额已过期），服务端返回余额不足仍走充值引导', async () => {
    userStore.balance = 5000
    // 服务端文案形如「余额不足...」，页面对该关键词做了充值引导分支
    vip.completeVipOrder.mockRejectedValue(new Error('金币余额不足，请先充值'))
    const wrapper = await mountPage()

    await wrapper.find('.pkg-buy-btn').trigger('click')
    await flushPromises()
    expect(confirmState.visible).toBe(true)
    settleConfirm(true)
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('金币不足，请先充值')
    expect(router.push).toHaveBeenCalledWith('/recharge')
  })
})
