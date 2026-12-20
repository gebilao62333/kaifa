import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { virtual, router, userStore } = vi.hoisted(() => ({
  virtual: {
    getVirtualUser: vi.fn(),
    getChatHistory: vi.fn(),
    chat: vi.fn(),
    clearContext: vi.fn()
  },
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn() },
  userStore: { avatar: '' }
}))

vi.mock('@/services/virtualUserService', () => ({ virtualUserService: virtual, default: virtual }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ params: { id: '999' }, query: {} })
}))
vi.mock('@/store/user-info', () => ({ useUserStore: () => userStore }))

import AIChat from '@/pages/AIChat.vue'

const mountPage = async () => {
  const wrapper = mount(AIChat)
  await flushPromises()
  return wrapper
}

describe('AIChat 虚拟用户加载失败的兜底', () => {
  beforeEach(() => {
    virtual.getVirtualUser.mockReset()
    virtual.getChatHistory.mockReset().mockResolvedValue({ data: { list: [] } })
    router.back.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('虚拟用户不存在时展示页面级错误态，不再渲染可发送的会话界面', async () => {
    virtual.getVirtualUser.mockRejectedValue(Object.assign(new Error('请求的资源不存在'), { status: 404 }))

    const wrapper = await mountPage()

    expect(wrapper.text()).toContain('无法打开该对话')
    expect(wrapper.text()).toContain('该虚拟用户不存在或已下线')
    // 未成功加载资料前不应请求聊天记录，也不应保留输入区
    expect(virtual.getChatHistory).not.toHaveBeenCalled()
    expect(wrapper.find('input').exists()).toBe(false)
    wrapper.unmount()
  })

  it('网络异常时给出可重试提示，重试成功后恢复会话界面', async () => {
    virtual.getVirtualUser.mockRejectedValueOnce(new Error('Network Error'))

    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('加载失败，请检查网络后重试')

    virtual.getVirtualUser.mockResolvedValue({ data: { id: 999, name: '小搭', online_status: 1 } })
    await wrapper.find('.retry-btn').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('小搭')
    expect(wrapper.text()).not.toContain('无法打开该对话')
    expect(virtual.getChatHistory).toHaveBeenCalled()
    wrapper.unmount()
  })
})
