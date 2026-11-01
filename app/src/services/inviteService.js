import { request } from '../common/common'

// 邀请有礼：时效邀请码（后端 Redis 存储，7 天过期）
// GET  /api/user/invite/code          → { code, expiresAt, ttl }
// POST /api/user/invite/code/refresh  → { code, expiresAt, ttl }
const inviteService = {
  // 获取当前有效邀请码；不存在时后端自动生成
  async getInviteCode() {
    return request('/api/user/invite/code', 'GET', {}, {}, 8000, { silentAbort: true })
  },

  // 手动刷新：旧码立即失效，返回新码
  async refreshInviteCode() {
    return request('/api/user/invite/code/refresh', 'POST', {}, {}, 8000, { silentAbort: true })
  }
}

export default inviteService
