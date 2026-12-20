import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { ROUTES } from '@/common/routes'

// legacy-redirect.js 是 H5 友好路径 → uni 页面路径的唯一入口改写脚本，
// 新增路由若漏配，站内点击正常但刷新/外链直达会落到 /pages/NotFound。
// 这里直接比对两份真源，避免再次漂移。
const src = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/static/legacy-redirect.js'),
  'utf8'
)
const exact = JSON.parse(src.match(/var exact = (\{.*?\});/)[1])
const dyn = JSON.parse(src.match(/var dyn = (\[.*?\]);/)[1])

const staticRoutes = ROUTES.filter((r) => r.path.indexOf(':') < 0)
const dynamicRoutes = ROUTES.filter((r) => r.path.indexOf(':') >= 0)

describe('static/legacy-redirect - H5 旧路径改写映射', () => {
  it('每条静态路由都有 exact 映射，且页面一致', () => {
    const missing = staticRoutes.filter((r) => !exact[r.path]).map((r) => r.path)
    expect(missing).toEqual([])
    const mismatch = staticRoutes
      .filter((r) => exact[r.path] && exact[r.path] !== r.page)
      .map((r) => `${r.path} → ${exact[r.path]}（应为 ${r.page}）`)
    expect(mismatch).toEqual([])
  })

  it('exact 映射没有指向已删除路由的残留项', () => {
    const stale = Object.keys(exact).filter((p) => !ROUTES.some((r) => r.path === p))
    expect(stale).toEqual([])
  })

  it('每条动态路由都有对应的正则规则', () => {
    const pages = dyn.map((d) => d.page)
    const missing = dynamicRoutes.filter((r) => !pages.includes(r.page)).map((r) => r.path)
    expect(missing).toEqual([])
  })

  // 本次回归：推荐热门、邀请有礼曾因漏配导致刷新 404
  it('推荐热门与邀请有礼可直达', () => {
    expect(exact['/recommend-hot']).toBe('/pages/RecommendHot')
    expect(exact['/invite-reward']).toBe('/pages/InviteReward')
  })
})
