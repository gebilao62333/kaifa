import { request } from '../common/common'
import { validateParams } from '../common/common'

const reserveService = {
  // 后端契约：{ companionId, gameId, date, time }
  async createReserve(params) {
    validateParams(params, {
      companionId: { required: true, label: '搭子ID', type: 'number' },
      date: { required: true, label: '预约日期', type: 'string' },
      time: { required: true, label: '预约时间', type: 'string' },
      gameId: { required: false, label: '游戏ID', type: 'number' }
    })
    return request('/api/reserve/create', 'POST', params)
  },

  async confirmReserve(reserveId) {
    validateParams({ reserveId }, {
      reserveId: { required: true, label: '预约ID', type: 'number' }
    })
    return request('/api/reserve/confirm', 'POST', { reserveId })
  },

  async rejectReserve(reserveId, reason = '') {
    validateParams({ reserveId }, {
      reserveId: { required: true, label: '预约ID', type: 'number' }
    })
    return request('/api/reserve/reject', 'POST', { reserveId, reason })
  },

  async cancelReserve(reserveId) {
    validateParams({ reserveId }, {
      reserveId: { required: true, label: '预约ID', type: 'number' }
    })
    return request('/api/reserve/cancel', 'POST', { reserveId })
  },

  async completeReserve(reserveId) {
    validateParams({ reserveId }, {
      reserveId: { required: true, label: '预约ID', type: 'number' }
    })
    return request('/api/reserve/complete', 'POST', { reserveId })
  },

  async getReserveList(params = {}) {
    const { status, role, page = 1, pageSize = 20 } = params
    const data = { page, pageSize }
    if (status !== undefined) data.status = status
    // C-2：user=我发起的（默认），companion=我收到的；后端按 role 切换 where
    if (role) data.role = role
    return request('/api/reserve/list', 'GET', data)
  },

  async getReserveDetail(reserveId) {
    validateParams({ reserveId }, {
      reserveId: { required: true, label: '预约ID', type: 'number' }
    })
    return request(`/api/reserve/detail?reserveId=${reserveId}`, 'GET')
  }
}

export default reserveService
