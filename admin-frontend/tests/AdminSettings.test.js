import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { svc, toast } = vi.hoisted(() => ({
  svc: { getSystemSettings: vi.fn(), updateSystemSettings: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/services/adminService', () => ({ default: svc }))
vi.mock('../src/composables/useToast', () => ({ useToast: () => toast }))

import AdminSettings from '../src/views/admin/AdminSettings.vue'

const baseSettings = {
  siteName: 'eu搭子', siteDescription: 'x', contactPhone: '1', contactEmail: 'a@b.c',
  userInitBalance: 0, withdrawMinAmount: 50, withdrawFeeRate: 0.02,
  registerEnabled: true, giftEnabled: true, voiceChatEnabled: false, videoChatEnabled: false,
  shareEnabled: true, shareRewardEnabled: false, shareRewardAmount: 0,
  wechatLoginEnabled: true, qqLoginEnabled: true,
  order_commission_rate: 0.7, reserve_commission_rate: 1, gift_commission_rate: 0.7,
  call_commission_rate: 0.7, media_income_rate: 0.7
}

const findSwitch = (wrapper, label) =>
  wrapper.findAll('.switch-item').find((w) => w.text().includes(label))

describe('AdminSettings 登录方式开关（第三方登录）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    svc.getSystemSettings.mockResolvedValue({ code: 200, data: { ...baseSettings } })
    svc.updateSystemSettings.mockResolvedValue({ code: 200 })
  })

  it('渲染微信登录 / QQ 登录开关，默认开启', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    const wx = findSwitch(wrapper, '微信登录')
    const qq = findSwitch(wrapper, 'QQ 登录')
    expect(wx).toBeTruthy()
    expect(qq).toBeTruthy()
    expect(wx.find('.switch-toggle').classes()).toContain('active')
    expect(qq.find('.switch-toggle').classes()).toContain('active')
    wrapper.unmount()
  })

  it('关闭微信登录后保存：请求体 wechatLoginEnabled=false，QQ 保持 true', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    await findSwitch(wrapper, '微信登录').find('.switch-toggle').trigger('click')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(svc.updateSystemSettings).toHaveBeenCalledTimes(1)
    const payload = svc.updateSystemSettings.mock.calls[0][0]
    expect(payload.wechatLoginEnabled).toBe(false)
    expect(payload.qqLoginEnabled).toBe(true)
    expect(payload.order_commission_rate).toBeCloseTo(0.7)
    expect(payload.gift_commission_rate).toBeCloseTo(0.7)
    expect(toast.success).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('后端返回关闭状态时开关不显示 active', async () => {
    svc.getSystemSettings.mockResolvedValue({
      code: 200,
      data: { ...baseSettings, wechatLoginEnabled: false, qqLoginEnabled: false }
    })
    const wrapper = mount(AdminSettings)
    await flushPromises()

    expect(findSwitch(wrapper, '微信登录').find('.switch-toggle').classes()).not.toContain('active')
    expect(findSwitch(wrapper, 'QQ 登录').find('.switch-toggle').classes()).not.toContain('active')
    wrapper.unmount()
  })
})

describe('AdminSettings 实名认证开关', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    svc.getSystemSettings.mockResolvedValue({ code: 200, data: { ...baseSettings } })
    svc.updateSystemSettings.mockResolvedValue({ code: 200 })
  })

  it('渲染实名认证 / 自动通过开关，默认开启认证、不自动通过', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    expect(findSwitch(wrapper, '开启实名认证').find('.switch-toggle').classes()).toContain('active')
    expect(findSwitch(wrapper, '自动通过认证').find('.switch-toggle').classes()).not.toContain('active')
    wrapper.unmount()
  })

  it('关闭实名认证并开启自动通过后保存：请求体同步', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    await findSwitch(wrapper, '开启实名认证').find('.switch-toggle').trigger('click')
    await findSwitch(wrapper, '自动通过认证').find('.switch-toggle').trigger('click')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    const payload = svc.updateSystemSettings.mock.calls[0][0]
    expect(payload.realNameEnabled).toBe(false)
    expect(payload.realNameAutoApprove).toBe(true)
    wrapper.unmount()
  })
})

describe('AdminSettings 分账设置', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    svc.getSystemSettings.mockResolvedValue({ code: 200, data: { ...baseSettings } })
    svc.updateSystemSettings.mockResolvedValue({ code: 200 })
  })

  const findCommissionInputs = (wrapper) => {
    const card = wrapper.findAll('.settings-card').find((c) => c.text().includes('分账设置'))
    return card.findAll('input')
  }

  it('渲染订单 / 预约 / 礼物 / 通话 / 付费内容五项分成，默认 70/100/70/70/70', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    const inputs = findCommissionInputs(wrapper)
    expect(inputs).toHaveLength(5)
    expect(inputs[0].element.value).toBe('70')
    expect(inputs[1].element.value).toBe('100')
    expect(inputs[2].element.value).toBe('70')
    expect(inputs[3].element.value).toBe('70')
    expect(inputs[4].element.value).toBe('70')
    wrapper.unmount()
  })

  it('修改礼物分成后保存：gift_commission_rate 按小数写入', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    const inputs = findCommissionInputs(wrapper)
    await inputs[2].setValue(50)
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    const payload = svc.updateSystemSettings.mock.calls[0][0]
    expect(payload.gift_commission_rate).toBeCloseTo(0.5)
    expect(payload.call_commission_rate).toBeCloseTo(0.7)
    expect(payload.media_income_rate).toBeCloseTo(0.7)
    expect(payload.order_commission_rate).toBeCloseTo(0.7)
    expect(payload.reserve_commission_rate).toBeCloseTo(1)
    wrapper.unmount()
  })
})

describe('AdminSettings 支付方式开关', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    svc.getSystemSettings.mockResolvedValue({ code: 200, data: { ...baseSettings } })
    svc.updateSystemSettings.mockResolvedValue({ code: 200 })
  })

  it('渲染支付宝 / 微信支付开关，默认开启', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    const alipay = findSwitch(wrapper, '支付宝支付')
    const wechat = findSwitch(wrapper, '微信支付')
    expect(alipay).toBeTruthy()
    expect(wechat).toBeTruthy()
    expect(alipay.find('.switch-toggle').classes()).toContain('active')
    expect(wechat.find('.switch-toggle').classes()).toContain('active')
    wrapper.unmount()
  })

  it('关闭微信支付后保存：请求体 wechatPayEnabled=false，支付宝保持 true', async () => {
    const wrapper = mount(AdminSettings)
    await flushPromises()

    await findSwitch(wrapper, '微信支付').find('.switch-toggle').trigger('click')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    const payload = svc.updateSystemSettings.mock.calls[0][0]
    expect(payload.wechatPayEnabled).toBe(false)
    expect(payload.alipayEnabled).toBe(true)
    wrapper.unmount()
  })
})
