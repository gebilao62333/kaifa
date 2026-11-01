import { describe, it, expect, vi, beforeAll } from 'vitest'

// App 端 + 已配置绝对域名时，后端返回的 /uploads/... 才需要补前缀
vi.mock('@/common/platform', () => ({ isApp: true, isH5: false }))

let resolveMediaUrl
let normalizeMediaUrls

beforeAll(async () => {
  vi.stubEnv('VITE_API_ORIGIN', 'https://cdn.example.com')
  const mod = await import('@/utils/mediaUrl')
  resolveMediaUrl = mod.resolveMediaUrl
  normalizeMediaUrls = mod.normalizeMediaUrls
})

describe('utils/mediaUrl - App 端媒体路径归一', () => {
  it('相对 /uploads 路径补成绝对域名', () => {
    expect(resolveMediaUrl('/uploads/images/a.png')).toBe('https://cdn.example.com/uploads/images/a.png')
  })

  it('已是绝对地址 / data / blob / file 时原样返回', () => {
    expect(resolveMediaUrl('https://cdn.myqcloud.com/images/a.png')).toBe('https://cdn.myqcloud.com/images/a.png')
    expect(resolveMediaUrl('data:image/png;base64,xxx')).toBe('data:image/png;base64,xxx')
    expect(resolveMediaUrl('file:///storage/a.png')).toBe('file:///storage/a.png')
  })

  it('非 /uploads 开头的普通字符串不动，空值安全', () => {
    expect(resolveMediaUrl('你好')).toBe('你好')
    expect(resolveMediaUrl(null)).toBe('')
    expect(resolveMediaUrl(undefined)).toBe('')
  })

  it('接口响应里嵌套的媒体字段被原地归一', () => {
    const payload = {
      code: 200,
      data: {
        avatar: '/uploads/images/a.png',
        list: [{ cover: '/uploads/images/b.png', title: '不动' }],
        cos: 'https://cdn.myqcloud.com/images/c.png'
      }
    }
    const result = normalizeMediaUrls(payload)
    expect(result.data.avatar).toBe('https://cdn.example.com/uploads/images/a.png')
    expect(result.data.list[0].cover).toBe('https://cdn.example.com/uploads/images/b.png')
    expect(result.data.list[0].title).toBe('不动')
    expect(result.data.cos).toBe('https://cdn.myqcloud.com/images/c.png')
  })

  it('循环引用不会死递归', () => {
    const node = { url: '/uploads/images/a.png' }
    node.self = node
    const result = normalizeMediaUrls(node)
    expect(result.url).toBe('https://cdn.example.com/uploads/images/a.png')
    expect(result.self).toBe(result)
  })
})
