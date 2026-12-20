import { request } from '../common/common'
import { validateParams } from '../common/common'

const adminService = {
  // 登录失败（401）不做强制跳转，直接把后端错误信息抛给登录页展示
  async login(username, password) {
    validateParams({ username, password }, {
      username: { required: true, label: '用户名', type: 'string' },
      password: { required: true, label: '密码', type: 'string' }
    })
    return request('/api/admin/login', 'POST', { username, password }, {}, undefined, { skipAuthRedirect: true })
  },

  // 审计 H-5：服务端登出——把本次会话的后台令牌写进吊销名单。
  // 与登录一样 skipAuthRedirect：登出接口自己返回 401/503，不该再触发整页跳转。
  async logout(refreshToken = '') {
    return request('/api/admin/logout', 'POST', refreshToken ? { refreshToken } : {}, {}, 5000, { skipAuthRedirect: true })
  },

  // 退出登录 = 先请服务端吊销（这一行同步阶段就已用本地令牌拼好请求头）→ 立刻清本地态。
  // 不 await 网络结果，避免吊销服务抖动时管理员卡在「退出中」；promise 交给调用方按需提示。
  signOut() {
    const refreshToken = localStorage.getItem('admin_refresh_token') || ''
    const logoutRequest = this.logout(refreshToken).catch(() => null)

    localStorage.removeItem('admin_token')
    localStorage.removeItem('admin_refresh_token')
    localStorage.removeItem('admin_user')

    return logoutRequest
  },

  // A-3：当前管理员实时主体（含 id / role_id / permissions）。
  // adminAuth 每次请求回读库，管理端用它在挂载时刷新 localStorage.admin_user 快照。
  async getCurrentAdmin() {
    return request('/api/admin-manage/current', 'GET')
  },

  async getStatistics() {
    return request('/api/admin/statistics', 'GET')
  },

  async getUsers(params = {}) {
    const { page = 1, pageSize = 20, keyword, nickname, status } = params
    const data = { page, pageSize }
    if (keyword) data.nickname = keyword
    if (nickname) data.nickname = nickname
    if (status !== undefined) data.status = status
    return request('/api/admin/users', 'GET', data)
  },

  async getUserDetail(userId) {
    return request('/api/admin/users/' + userId, 'GET')
  },

  // 《未完成事项清单》B-2：后台实名审核（列表 / 详情 / 通过或拒绝）
  async getRealNameList(params = {}) {
    const { page = 1, pageSize = 20, status, keyword } = params
    const data = { page, pageSize }
    if (status !== undefined && status !== null && status !== '') data.status = status
    if (keyword) data.keyword = keyword
    return request('/api/admin/real-names', 'GET', data)
  },

  async getRealNameDetail(userId) {
    return request('/api/admin/real-names/' + userId, 'GET')
  },

  async reviewRealName(userId, action) {
    validateParams({ userId, action }, {
      userId: { required: true, label: '用户ID', type: 'number' },
      action: { required: true, label: '审核动作', type: 'string' }
    })
    return request('/api/admin/real-names/' + userId + '/review', 'PUT', { action })
  },

  // 《未完成事项清单》B-3/B-4：公告管理（写操作后服务端会 socket 全服广播）
  async getNoticeList(params = {}) {
    const { page = 1, pageSize = 20, status, keyword } = params
    const data = { page, pageSize }
    if (status !== undefined && status !== null && status !== '') data.status = status
    if (keyword) data.keyword = keyword
    return request('/api/admin/notices', 'GET', data)
  },

  async getNoticeDetail(id) {
    return request('/api/admin/notices/' + id, 'GET')
  },

  async createNotice(payload) {
    validateParams(payload, {
      title: { required: true, label: '标题', type: 'string' },
      content: { required: true, label: '内容', type: 'string' }
    })
    return request('/api/admin/notices', 'POST', payload)
  },

  async updateNotice(id, payload) {
    return request('/api/admin/notices/' + id, 'PUT', payload)
  },

  async deleteNotice(id) {
    return request('/api/admin/notices/' + id, 'DELETE')
  },

  async createUser(userData) {
    return request('/api/admin/users', 'POST', userData)
  },

  async updateUser(userId, userData) {
    return request('/api/admin/users/' + userId, 'PUT', userData)
  },

  async updateUserStatus(userId, status) {
    return request('/api/admin/users/' + userId + '/status', 'PUT', { status })
  },

  async deleteUser(userId) {
    return request('/api/admin/users/' + userId, 'DELETE')
  },

  async getOrders(params = {}) {
    const { page = 1, pageSize = 20, orderNo, userId, status } = params
    const data = { page, pageSize }
    if (orderNo) data.orderNo = orderNo
    if (userId) data.userId = userId
    if (status !== undefined) data.status = status
    return request('/api/admin/orders', 'GET', data)
  },

  async getOrderDetail(orderId) {
    return request('/api/admin/orders/' + orderId, 'GET')
  },

  async createOrder(orderData) {
    return request('/api/admin/orders', 'POST', orderData)
  },

  async updateOrderStatus(orderId, status) {
    return request('/api/admin/orders/' + orderId + '/status', 'PUT', { status })
  },

  async deleteOrder(orderId) {
    return request('/api/admin/orders/' + orderId, 'DELETE')
  },

  async getWithdraws(params = {}) {
    const { page = 1, pageSize = 20, userId, status } = params
    const data = { page, pageSize }
    if (userId) data.userId = userId
    if (status !== undefined) data.status = status
    return request('/api/admin/withdraws', 'GET', data)
  },

  async getWithdrawDetail(withdrawId) {
    return request('/api/admin/withdraws/' + withdrawId, 'GET')
  },

  async approveWithdraw(withdrawId) {
    return request('/api/admin/withdraws/' + withdrawId + '/approve', 'POST')
  },

  // forceRefund：账本上线前的旧口径单没有 withdraw_apply 流水，服务端默认阻断自动退款以免多退。
  // 管理员核对确认当初确实扣过款时，必须显式传 true 放行，且该动作会写进退款流水备注。
  async rejectWithdraw(withdrawId, reason = '', forceRefund = false) {
    const body = { reason }
    if (forceRefund) body.forceRefund = true
    return request('/api/admin/withdraws/' + withdrawId + '/reject', 'POST', body)
  },

  async reviewWithdraw(withdrawId, status, reason = '') {
    validateParams({ withdrawId, status }, {
      withdrawId: { required: true, label: '提现ID', type: 'number' },
      status: { required: true, label: '审核状态', type: 'number' }
    })
    // 兼容性支持，内部使用新API
    if (status === 1) {
      return this.approveWithdraw(withdrawId)
    } else {
      return this.rejectWithdraw(withdrawId, reason)
    }
  },

  async deleteWithdraw(withdrawId) {
    return request('/api/admin/withdraws/' + withdrawId, 'DELETE')
  },

  async getPosts(params = {}) {
    const { page = 1, pageSize = 20, keyword } = params
    const data = { page, pageSize }
    if (keyword) data.keyword = keyword
    return request('/api/admin/posts', 'GET', data)
  },

  async getPostDetail(postId) {
    return request('/api/admin/posts/' + postId, 'GET')
  },

  async deletePost(postId) {
    return request('/api/admin/posts/' + postId, 'DELETE')
  },

  async getReports(params = {}) {
    const { page = 1, pageSize = 20, status } = params
    const data = { page, pageSize }
    if (status !== undefined) data.status = status
    return request('/api/admin/reports', 'GET', data)
  },

  async getReportDetail(reportId) {
    return request('/api/admin/reports/' + reportId, 'GET')
  },

  async handleReport(reportId, action, handleNote = '') {
    return request('/api/admin/reports/' + reportId + '/handle', 'POST', { action, handleNote })
  },

  async deleteReport(reportId) {
    return request('/api/admin/reports/' + reportId, 'DELETE')
  },

  async getVipPackages(params = {}) {
    const { page = 1, pageSize = 50 } = params
    return request('/api/admin/vip-packages', 'GET', { page, pageSize })
  },

  async getVipPackageDetail(packageId) {
    return request('/api/admin/vip-packages/' + packageId, 'GET')
  },

  async createVipPackage(packageData) {
    return request('/api/admin/vip-packages', 'POST', packageData)
  },

  async updateVipPackage(packageId, packageData) {
    return request('/api/admin/vip-packages/' + packageId, 'PUT', packageData)
  },

  async updateVipPackageStatus(packageId, status) {
    return request('/api/admin/vip-packages/' + packageId + '/status', 'PUT', { status })
  },

  async deleteVipPackage(packageId) {
    return request('/api/admin/vip-packages/' + packageId, 'DELETE')
  },

  async getRechargePackages(params = {}) {
    const { page = 1, pageSize = 50 } = params
    return request('/api/admin/recharge-packages', 'GET', { page, pageSize })
  },

  async getRechargePackageDetail(packageId) {
    return request('/api/admin/recharge-packages/' + packageId, 'GET')
  },

  async createRechargePackage(packageData) {
    return request('/api/admin/recharge-packages', 'POST', packageData)
  },

  async updateRechargePackage(packageId, packageData) {
    return request('/api/admin/recharge-packages/' + packageId, 'PUT', packageData)
  },

  async updateRechargePackageStatus(packageId, status) {
    return request('/api/admin/recharge-packages/' + packageId + '/status', 'PUT', { status })
  },

  async deleteRechargePackage(packageId) {
    return request('/api/admin/recharge-packages/' + packageId, 'DELETE')
  },

  async getGifts(params = {}) {
    const { page = 1, pageSize = 20, keyword, status } = params
    const data = { page, pageSize }
    if (keyword) data.keyword = keyword
    if (status !== undefined) data.status = status
    return request('/api/admin/gifts', 'GET', data)
  },

  async getGiftDetail(giftId) {
    return request('/api/admin/gifts/' + giftId, 'GET')
  },

  async createGift(giftData) {
    return request('/api/admin/gifts', 'POST', giftData)
  },

  async updateGift(giftId, giftData) {
    return request('/api/admin/gifts/' + giftId, 'PUT', giftData)
  },

  async deleteGift(giftId) {
    return request('/api/admin/gifts/' + giftId, 'DELETE')
  },

  async getGiftLogs(params = {}) {
    const { page = 1, pageSize = 20, userId } = params
    const data = { page, pageSize }
    if (userId) data.userId = userId
    return request('/api/admin/gift-logs', 'GET', data)
  },

  async getGiftLogDetail(logId) {
    return request('/api/admin/gift-logs/' + logId, 'GET')
  },

  async getRedPackets(params = {}) {
    const { page = 1, pageSize = 20, senderId, status, packetNo } = params
    const data = { page, pageSize }
    if (senderId) data.senderId = senderId
    if (status !== undefined && status !== '') data.status = status
    if (packetNo) data.packetNo = packetNo
    return request('/api/admin/red-packets', 'GET', data)
  },

  async getRedPacketDetail(packetId) {
    return request('/api/admin/red-packets/' + packetId, 'GET')
  },

  async deleteRedPacket(packetId, force = false) {
    return request('/api/admin/red-packets/' + packetId, 'DELETE', force ? { force: true } : {})
  },

  async getRechargeRecords(params = {}) {
    const { page = 1, pageSize = 20, userId, status } = params
    const data = { page, pageSize }
    if (userId) data.userId = userId
    if (status !== undefined) data.status = status
    return request('/api/admin/recharge-records', 'GET', data)
  },

  async getRechargeRecordDetail(recordId) {
    return request('/api/admin/recharge-records/' + recordId, 'GET')
  },

  async deleteRechargeRecord(recordId) {
    return request('/api/admin/recharge-records/' + recordId, 'DELETE')
  },

  async getGames(params = {}) {
    const { page = 1, pageSize = 20, keyword, serviceType } = params
    const data = { page, pageSize }
    if (keyword) data.keyword = keyword
    if (serviceType) data.serviceType = serviceType
    return request('/api/admin/games', 'GET', data)
  },

  async getGameDetail(gameId) {
    return request('/api/admin/games/' + gameId, 'GET')
  },

  async createGame(gameData) {
    return request('/api/admin/games', 'POST', gameData)
  },

  async updateGame(gameId, gameData) {
    return request('/api/admin/games/' + gameId, 'PUT', gameData)
  },

  async updateGameStatus(gameId, status) {
    return request('/api/admin/games/' + gameId + '/status', 'PUT', { status })
  },

  async deleteGame(gameId) {
    return request('/api/admin/games/' + gameId, 'DELETE')
  },

  async getCompanionApplications(params = {}) {
    const { page = 1, pageSize = 20, status } = params
    const data = { page, pageSize }
    if (status !== undefined) data.status = status
    return request('/api/admin/companion-applications', 'GET', data)
  },

  async getCompanionApplicationDetail(applicationId) {
    return request('/api/admin/companion-applications/' + applicationId, 'GET')
  },

  async approveCompanionApplication(applicationId) {
    return request('/api/admin/companion-applications/' + applicationId + '/approve', 'PUT')
  },

  async getCompanionGlobalStatus() {
    return request('/api/admin/companion-applications/global-status', 'GET')
  },

  async setCompanionGlobalStatus(paused) {
    return request('/api/admin/companion-applications/global-status', 'PUT', { paused: !!paused })
  },

  async getAdminOperationLogs(params = {}) {
    const { page = 1, pageSize = 20 } = params
    return request('/api/admin/operation-logs', 'GET', { page, pageSize })
  },

  async rejectCompanionApplication(applicationId, reason = '') {
    return request('/api/admin/companion-applications/' + applicationId + '/reject', 'PUT', { reason })
  },

  async pauseCompanionApplication(applicationId) {
    return request('/api/admin/companion-applications/' + applicationId + '/pause', 'PUT')
  },

  async resumeCompanionApplication(applicationId) {
    return request('/api/admin/companion-applications/' + applicationId + '/resume', 'PUT')
  },

  async deleteCompanionApplication(applicationId) {
    return request('/api/admin/companion-applications/' + applicationId, 'DELETE')
  },

  async getVirtualUsers(params = {}) {
    const { page = 1, pageSize = 20 } = params
    return request('/api/admin/virtual-users', 'GET', { page, pageSize })
  },

  async getVirtualUserDetail(virtualUserId) {
    return request('/api/admin/virtual-users/' + virtualUserId, 'GET')
  },

  async createVirtualUser(userData) {
    return request('/api/admin/virtual-users', 'POST', userData)
  },

  async updateVirtualUser(virtualUserId, userData) {
    return request('/api/admin/virtual-users/' + virtualUserId, 'PUT', userData)
  },

  async toggleVirtualUserStatus(virtualUserId, status) {
    return request('/api/admin/virtual-users/' + virtualUserId + '/status', 'PUT', { status })
  },

  async deleteVirtualUser(virtualUserId) {
    return request('/api/admin/virtual-users/' + virtualUserId, 'DELETE')
  },

  async getVirtualUserChatHistory(virtualUserId, params = {}) {
    const { page = 1, pageSize = 20, userId } = params
    return request('/api/admin/virtual-users/' + virtualUserId + '/chat-history', 'GET', { page, pageSize, userId })
  },

  async getSystemSettings() {
    return request('/api/admin/settings', 'GET')
  },

  async updateSystemSettings(settings) {
    return request('/api/admin/settings', 'PUT', settings)
  },

  // ==================== Banner 管理 ====================

  async getBanners(params = {}) {
    const { page = 1, pageSize = 20 } = params
    return request('/api/admin/banners', 'GET', { page, pageSize })
  },

  async createBanner(bannerData) {
    return request('/api/admin/banners', 'POST', bannerData)
  },

  async updateBanner(bannerId, bannerData) {
    return request('/api/admin/banners/' + bannerId, 'PUT', bannerData)
  },

  async deleteBanner(bannerId) {
    return request('/api/admin/banners/' + bannerId, 'DELETE')
  },

  // ==================== 开屏弹窗管理 ====================

  async getSplashes(params = {}) {
    const { page = 1, pageSize = 50 } = params
    return request('/api/admin/splashes', 'GET', { page, pageSize })
  },

  async createSplash(data) {
    return request('/api/admin/splashes', 'POST', data)
  },

  async updateSplash(id, data) {
    return request('/api/admin/splashes/' + id, 'PUT', data)
  },

  async deleteSplash(id) {
    return request('/api/admin/splashes/' + id, 'DELETE')
  },

  // ==================== 卡密管理 ====================

  async getCards(params = {}) {
    const { page = 1, pageSize = 20 } = params
    return request('/api/admin/cards', 'GET', { page, pageSize })
  },

  async createCard(cardData) {
    return request('/api/admin/cards', 'POST', cardData)
  },

  async deleteCard(cardId) {
    return request('/api/admin/cards/' + cardId, 'DELETE')
  },

  async getDashboardStats() {
    return request('/api/admin/dashboard', 'GET')
  },

  async getDashboardTrend(days = 7) {
    return request('/api/admin/dashboard/trend', 'GET', { days })
  },

  async getFinanceStats() {
    return request('/api/admin/finance/stats', 'GET')
  }
}

export default adminService
