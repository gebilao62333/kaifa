import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { router, toast, userStore, configService } = vi.hoisted(() => ({
  router: {
    back: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    currentRoute: { value: { query: {} } }
  },
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  userStore: {
    token: null,
    login: vi.fn(),
    loginMobile: vi.fn(),
    loginThird: vi.fn(),
    sendSms: vi.fn(),
    register: vi.fn(),
    resetPassword: vi.fn()
  },
  configService: { getLoginConfig: vi.fn() }
}))

vi.mock('@/common/route', () => ({
  useRouter: () => router,
  canResolve: () => true
}))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/store/user-info', () => ({ useUserStore: () => userStore }))
vi.mock('@/common/platform', () => ({ isApp: false }))
vi.mock('@/services/configService', () => ({ default: configService }))

import Login from '@/pages/Login.vue'

const mountPage = async () => {
  const wrapper = mount(Login)
  await flushPromises()
  return wrapper
}

describe('Login 第三方登录开关（管理后台可关闭）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userStore.token = null
  })

  it('两个渠道都开启时展示「其他登录方式」和微信/QQ 按钮', async () => {
    configService.getLoginConfig.mockResolvedValue({
      code: 200,
      data: { wechatLoginEnabled: true, qqLoginEnabled: true }
    })
    const wrapper = await mountPage()

    expect(wrapper.find('.third-login').exists()).toBe(true)
    expect(wrapper.text()).toContain('其他登录方式')
    expect(wrapper.findAll('.third-btn')).toHaveLength(2)
    expect(wrapper.text()).toContain('微信登录')
    expect(wrapper.text()).toContain('QQ 登录')
    wrapper.unmount()
  })

  it('后台关闭微信登录后只保留 QQ 登录', async () => {
    configService.getLoginConfig.mockResolvedValue({
      code: 200,
      data: { wechatLoginEnabled: false, qqLoginEnabled: true }
    })
    const wrapper = await mountPage()

    expect(wrapper.find('.third-login').exists()).toBe(true)
    expect(wrapper.findAll('.third-btn')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('微信登录')
    expect(wrapper.text()).toContain('QQ 登录')
    wrapper.unmount()
  })

  it('两个渠道都关闭时整块「其他登录方式」隐藏', async () => {
    configService.getLoginConfig.mockResolvedValue({
      code: 200,
      data: { wechatLoginEnabled: false, qqLoginEnabled: false }
    })
    const wrapper = await mountPage()

    expect(wrapper.find('.third-login').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('其他登录方式')
    wrapper.unmount()
  })

  it('配置接口失败时保持默认展示（后端仍会拒绝已关闭渠道）', async () => {
    configService.getLoginConfig.mockRejectedValue(new Error('network'))
    const wrapper = await mountPage()

    expect(wrapper.find('.third-login').exists()).toBe(true)
    expect(wrapper.findAll('.third-btn')).toHaveLength(2)
    wrapper.unmount()
  })
})
