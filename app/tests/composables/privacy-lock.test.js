import { describe, it, expect, beforeEach, vi } from 'vitest'

// 每个用例重新加载模块，避免单例内存状态串场
const load = async () => {
  vi.resetModules()
  return import('@/composables/usePrivacyLock')
}

describe('usePrivacyLock 安全锁', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('未设置密码时不能开启安全锁', async () => {
    const { privacyLock, enableSafeLock } = await load()
    expect(privacyLock.hasPassword).toBe(false)
    expect(enableSafeLock()).toBe(false)
    expect(privacyLock.enabled).toBe(false)
  })

  it('设置密码后可开启，开启即锁定', async () => {
    const { privacyLock, setPrivacyPassword, enableSafeLock } = await load()
    await setPrivacyPassword('abc123')
    expect(privacyLock.hasPassword).toBe(true)
    expect(enableSafeLock()).toBe(true)
    expect(privacyLock.enabled).toBe(true)
    expect(privacyLock.locked).toBe(true)
  })

  it('密码错误不解锁，密码正确才解锁', async () => {
    const { privacyLock, setPrivacyPassword, enableSafeLock, unlockWithPassword } = await load()
    await setPrivacyPassword('abc123')
    enableSafeLock()

    expect(await unlockWithPassword('wrong1')).toBe(false)
    expect(privacyLock.locked).toBe(true)

    expect(await unlockWithPassword('abc123')).toBe(true)
    expect(privacyLock.locked).toBe(false)
    // 只解除本次锁定，不关闭安全锁（刷新后仍会重新锁定）
    expect(privacyLock.enabled).toBe(true)
  })

  it('密码长度与关闭安全锁', async () => {
    const { privacyLock, setPrivacyPassword, enableSafeLock, disableSafeLock } = await load()
    await expect(setPrivacyPassword('123')).rejects.toThrow('6-32')

    await setPrivacyPassword('abc123')
    enableSafeLock()
    disableSafeLock()
    expect(privacyLock.enabled).toBe(false)
    expect(privacyLock.locked).toBe(false)
    // 密码保留，下次开启无需重新设置
    expect(privacyLock.hasPassword).toBe(true)
  })
})
