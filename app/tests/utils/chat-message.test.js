import { describe, it, expect } from 'vitest'
import { applyRevokedState, isRevokedMessage, isChatMessageExpired, formatMessagePreview, REVOKED_PLACEHOLDER } from '@/utils/chatMessage'

describe('chatMessage 撤回态映射', () => {
  it('识别服务端 isRevoked 标记', () => {
    expect(isRevokedMessage({ isRevoked: true })).toBe(true)
    expect(isRevokedMessage({ isRevoked: 1 })).toBe(true)
    expect(isRevokedMessage({ isRevoked: false })).toBe(false)
    expect(isRevokedMessage({})).toBe(false)
    expect(isRevokedMessage(null)).toBe(false)
    expect(isRevokedMessage(undefined)).toBe(false)
  })

  it('撤回态覆盖原文，刷新后不复活原文', () => {
    const base = { id: 12, isOwn: true, type: 'text', content: '不能泄露的原文', status: 'read', duration: 0 }
    const out = applyRevokedState(base)

    expect(out.content).toBe(REVOKED_PLACEHOLDER)
    expect(out.content).not.toContain('不能泄露')
    expect(out.type).toBe('system')
    expect(out.status).toBe('recalled')
    // 其余字段保留，气泡位置/时间仍可正确渲染
    expect(out.id).toBe(12)
    expect(out.isOwn).toBe(true)
  })

  it('即使服务端仍带回原文也强制覆盖', () => {
    const out = applyRevokedState({ id: 1, content: '残留原文', type: 'image' })
    expect(out.content).toBe(REVOKED_PLACEHOLDER)
    expect(out.type).toBe('system')
  })

  it('空值安全', () => {
    expect(applyRevokedState(null)).toBeNull()
    expect(applyRevokedState(undefined)).toBeUndefined()
  })
})

describe('时间自动撤回的到期判定', () => {
  const now = 1700000000000 // 毫秒

  it('未到期 / 关闭（0）都不算到期', () => {
    expect(isChatMessageExpired(0, now)).toBe(false)
    expect(isChatMessageExpired(now / 1000 + 30, now)).toBe(false)
  })

  it('到点与已过期都算到期', () => {
    expect(isChatMessageExpired(now / 1000, now)).toBe(true)
    expect(isChatMessageExpired(now / 1000 - 1, now)).toBe(true)
  })

  it('脏值安全（null / undefined / 非数字）', () => {
    expect(isChatMessageExpired(null, now)).toBe(false)
    expect(isChatMessageExpired(undefined, now)).toBe(false)
    expect(isChatMessageExpired('abc', now)).toBe(false)
  })
})

describe('会话列表最后一条消息预览', () => {
  it('礼物消息转成可读文案，不暴露原始 JSON', () => {
    const gift = JSON.stringify({ kind: 'gift', giftId: 2, name: '玫瑰花', icon: 'http://localhost:3000/gift2.png', count: 1, giftType: 0, animation: '' })
    expect(formatMessagePreview(gift)).toBe('[礼物] 玫瑰花')
    expect(formatMessagePreview(gift)).not.toContain('giftId')
  })

  it('礼物数量大于 1 时带数量', () => {
    const gift = JSON.stringify({ kind: 'gift', name: '玫瑰花', count: 3 })
    expect(formatMessagePreview(gift)).toBe('[礼物] 玫瑰花 x3')
  })

  it('红包消息优先展示祝福语', () => {
    const packet = JSON.stringify({ kind: 'redpacket', packetNo: 'P1', amount: 10, count: 1, message: '新年快乐' })
    expect(formatMessagePreview(packet)).toBe('[红包] 新年快乐')
    expect(formatMessagePreview(JSON.stringify({ kind: 'redpacket' }))).toBe('[红包] 恭喜发财，大吉大利')
  })

  it('普通文本、空值与非法 JSON 原样返回', () => {
    expect(formatMessagePreview('你好')).toBe('你好')
    expect(formatMessagePreview('')).toBe('')
    expect(formatMessagePreview(null)).toBe('')
    expect(formatMessagePreview(undefined)).toBe('')
    expect(formatMessagePreview('{bad json')).toBe('{bad json')
    expect(formatMessagePreview(JSON.stringify({ foo: 'bar' }))).toBe('{"foo":"bar"}')
  })

  it('媒体消息 URL 转成占位文案，不暴露文件路径', () => {
    expect(formatMessagePreview('/uploads/videos/1793032813262-3n80wtvkk.mp4')).toBe('[视频]')
    expect(formatMessagePreview('/uploads/images/1793029480500-maa5v2b6l.png')).toBe('[图片]')
    expect(formatMessagePreview('/uploads/audios/1793030000000-abcdefg.mp3')).toBe('[语音]')
    expect(formatMessagePreview('https://bucket-123.cos.ap-guangzhou.myqcloud.com/videos/x.mp4')).toBe('[视频]')
    expect(formatMessagePreview('https://bucket-123.cos.ap-guangzhou.myqcloud.com/images/x.jpg')).toBe('[图片]')
  })

  it('用户聊天里的普通链接不误判成媒体消息', () => {
    expect(formatMessagePreview('https://www.youtube.com/videos/abc')).toBe('https://www.youtube.com/videos/abc')
    expect(formatMessagePreview('看看这个 https://example.com/images/pic.jpg 怎么样')).toBe('看看这个 https://example.com/images/pic.jpg 怎么样')
  })
})
