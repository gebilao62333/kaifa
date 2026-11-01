import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { pay, userStore, router } = vi.hoisted(() => ({
  pay: { redeemCardByKey: vi.fn() },
  userStore: { fetchUserInfo: vi.fn() },
  router: { back: vi.fn(), push: vi.fn() }
}))

vi.mock('@/services/payService', () => ({ default: pay }))
vi.mock('@/store/user-info', () => ({ useUserStore: () => userStore }))
vi.mock('@/common/route', () => ({ useRouter: () => router }))

import CardRecharge from '@/pages/CardRecharge.vue'

describe('CardRecharge 25 位密钥充值', () => {
  beforeEach(() => {
    pay.redeemCardByKey.mockReset()
    userStore.fetchUserInfo.mockReset().mockResolvedValue({ success: true })
  })

  it('只保留 25 位密钥输入，不再展示卡号+密码模式', async () => {
    pay.redeemCardByKey.mockResolvedValue(500)
    const wrapper = mount(CardRecharge)

    expect(wrapper.find('.mode-switch').exists()).toBe(false)
    expect(wrapper.find('.credential-input').exists()).toBe(false)

    const input = wrapper.find('.key-input')
    input.element.value = '1234567890123456789012345'
    await input.trigger('input')
    await flushPromises()

    await wrapper.find('.submit-btn').trigger('click')
    await flushPromises()

    expect(pay.redeemCardByKey).toHaveBeenCalledWith('1234567890123456789012345')
    expect(wrapper.find('.result-content').text()).toContain('500')
  })

  it('25 位密钥兼容字母与数字，并统一转为大写提交', async () => {
    pay.redeemCardByKey.mockResolvedValue(100)
    const wrapper = mount(CardRecharge)

    const input = wrapper.find('.key-input')
    input.element.value = 'seedkey100000000000000000'
    await input.trigger('input')
    await flushPromises()

    expect(input.element.value).toBe('SEEDK-EY100-00000-00000-00000')

    await wrapper.find('.submit-btn').trigger('click')
    await flushPromises()

    expect(pay.redeemCardByKey).toHaveBeenCalledWith('SEEDKEY100000000000000000')
  })
})
