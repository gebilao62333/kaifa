import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { router, toast, userStore } = vi.hoisted(() => ({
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
  }
}))

vi.mock('@/common/route', () => ({
  useRouter: () => router,
  canResolve: () => true
}))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/store/user-info', () => ({ useUserStore: () => userStore }))
vi.mock('@/common/platform', () => ({ isApp: false }))
// 登录页挂载时会拉取第三方登录开关，测试里固定为全部开启，避免真实网络请求
vi.mock('@/services/configService', () => ({
  default: {
    getLoginConfig: vi.fn(() => Promise.resolve({ code: 200, data: { wechatLoginEnabled: true, qqLoginEnabled: true } }))
  }
}))

import Login from '@/pages/Login.vue'

describe('Login 右上角关闭按钮', () => {
  beforeEach(() => {
    router.back.mockReset()
    router.push.mockReset()
    router.replace.mockReset()
    userStore.token = null
  })

  it('登录页渲染右上角关闭按钮', () => {
    const wrapper = mount(Login)
    const btn = wrapper.find('.login-close')
    expect(btn.exists()).toBe(true)
    expect(btn.find('svg.app-icon').exists()).toBe(true)
    expect(btn.attributes('aria-label')).toBe('关闭登录页')
    wrapper.unmount()
  })

  it('点击关闭按钮调用 router.back（有上一页返回、无栈时由 router 回落首页）', async () => {
    const wrapper = mount(Login)
    await wrapper.find('.login-close').trigger('click')
    await flushPromises()
    expect(router.back).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
