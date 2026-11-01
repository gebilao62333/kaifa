import { request } from '../common/common'
import { validateParams } from '../common/common'

const gamesService = {
  async getOfflineServices() {
    return request('/api/games/offline-services', 'GET')
  },

  async getCategories() {
    return request('/api/games/categories', 'GET')
  },

  async getCompanions(params = {}) {
    const { gameId, serviceType, page = 1, pageSize = 20, sort = 'default' } = params
    const data = { page, pageSize }
    if (gameId) data.gameId = gameId
    if (serviceType) data.serviceType = serviceType
    if (sort) data.sort = sort
    return request('/api/games/companions', 'GET', data)
  },

  async getPool(params = {}) {
    const { gameId, page = 1, pageSize = 20 } = params
    const data = { page, pageSize }
    if (gameId) data.gameId = gameId
    return request('/api/games/pool', 'GET', data)
  },

  async getMyServices() {
    return request('/api/games/my-services', 'GET')
  },

  async toggleServiceStatus(serviceId) {
    validateParams({ serviceId }, {
      serviceId: { required: true, label: '服务ID', type: 'number' }
    })
    return request('/api/games/toggle-service', 'POST', { serviceId })
  },

  async grabOrder(orderId) {
    validateParams({ orderId }, {
      orderId: { required: true, label: '订单ID', type: 'number' }
    })
    return request('/api/games/grab', 'POST', { orderId })
  },

  async startService(orderId) {
    validateParams({ orderId }, {
      orderId: { required: true, label: '订单ID', type: 'number' }
    })
    return request('/api/games/start', 'POST', { orderId })
  },

  async completeService(orderId) {
    validateParams({ orderId }, {
      orderId: { required: true, label: '订单ID', type: 'number' }
    })
    return request('/api/games/complete', 'POST', { orderId })
  },

  async cancelOrder(orderId, reason = '') {
    validateParams({ orderId }, {
      orderId: { required: true, label: '订单ID', type: 'number' }
    })
    return request('/api/games/cancel', 'POST', { orderId, reason })
  },

  async getOrders(params = {}) {
    const { status, page = 1, pageSize = 20, type = 'all' } = params
    const data = { page, pageSize, type }
    if (status !== undefined) data.status = status
    return request('/api/games/orders', 'GET', data)
  },

  async applyCompanion(params) {
    validateParams(params, {
      gameId: { required: true, label: '游戏ID', type: 'number' },
      serviceType: { required: true, label: '服务类型', type: 'string' },
      price: { required: true, label: '价格', type: 'number' },
      tags: { required: false, label: '标签', type: 'string' },
      description: { required: false, label: '简介', type: 'string' }
    })
    return request('/api/games/apply', 'POST', params)
  },

  async getApplyStatus(serviceType) {
    // 指定业务类型（online/offline）时只查该类型档案：两类业务独立审核、独立状态
    const params = (serviceType === 'online' || serviceType === 'offline') ? { serviceType } : {}
    return request('/api/games/apply/status', 'GET', params)
  },

  // 放弃被拒（不通过）的服务档案，后端仅允许 status=0 删除
  async abandonService(serviceId) {
    validateParams({ serviceId }, {
      serviceId: { required: true, label: '服务ID', type: 'number' }
    })
    return request('/api/games/abandon-service', 'POST', { serviceId })
  },

  async getCompanionDetail(companionId) {
    validateParams({ companionId }, {
      companionId: { required: true, label: '搭子ID', type: 'number' }
    })
    return request(`/api/games/companions/${companionId}`, 'GET')
  },

  async evaluateOrder(orderId, rating, comment = '') {
    validateParams({ orderId, rating }, {
      orderId: { required: true, label: '订单ID', type: 'number' },
      rating: { required: true, label: '评分', type: 'number' }
    })
    return request('/api/games/evaluate', 'POST', { orderId, rating, comment })
  },

  async appealOrder(orderId, reason = '') {
    validateParams({ orderId }, {
      orderId: { required: true, label: '订单ID', type: 'number' }
    })
    return request('/api/games/appeal', 'POST', { orderId, reason })
  },

  // 订单统计
  async getStatistics() {
    return request('/api/games/statistics', 'GET')
  }
}

export default gamesService