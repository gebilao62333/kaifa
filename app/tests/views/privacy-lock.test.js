import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/common/platform', () => ({ isApp: false }))

import PrivacyLock from '@/components/PrivacyLock.vue'
import { privacyLock, setPrivacyPassword, enableSafeLock, disableSafeLock } from '@/composables/usePrivacyLock'

describe('PrivacyLock 安全锁覆盖层', () => {
  beforeEach(() => {
    localStorage.clear()
    disableSafeLock()
  })

  afterEach(() => {
    disableSafeLock()
    localStorage.clear()
  })

  it('开启安全锁后覆盖全屏，输入正确密码才解锁', async () => {
    await setPrivacyPassword('abc123')
    enableSafeLock()

    const wrapper = mount(PrivacyLock)
    expect(wrapper.find('.privacy-lock').exists()).toBe(true)
    expect(wrapper.find('.lock-title').text()).toBe('隐私模式已开启')

    await wrapper.find('.lock-input').setValue('wrong1')
    await wrapper.find('.lock-btn').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 20))
    await flushPromises()
    expect(wrapper.find('.lock-error').text()).toContain('密码错误')
    expect(wrapper.find('.privacy-lock').exists()).toBe(true)

    await wrapper.find('.lock-input').setValue('abc123')
    await wrapper.find('.lock-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.privacy-lock').exists()).toBe(false)
    expect(privacyLock.locked).toBe(false)
  })

  it('未开启安全锁时不渲染覆盖层', () => {
    const wrapper = mount(PrivacyLock)
    expect(wrapper.find('.privacy-lock').exists()).toBe(false)
  })
})
