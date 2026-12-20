import { request, newIdempotencyKey } from '../common/common'

export const giftService = {
  async getGiftList() {
    return request('/api/gift/list', 'GET')
  },

  // 审计 B-22：送礼是资金写，带 Idempotency-Key 防重复扣款；
  // 调用方可传入稳定的 key（同一逻辑提交的重试沿用），缺省按每次调用生成
  async sendGift(receiverId, giftId, count, idempotencyKey) {
    return request('/api/gift/send', 'POST', { receiverId, giftId, count }, {
      'Idempotency-Key': idempotencyKey || newIdempotencyKey()
    })
  },

  async getGiftBag() {
    return request('/api/gift/bag', 'GET')
  },

  // 审计 B-22：发红包同上——idempotencyKey 由面板按「一次提交会话」传入
  async sendRedPacket(amount, count = 1, type = 0, receiverId = 0, message = '', idempotencyKey) {
    return request('/api/gift/redpacket/send', 'POST', { totalAmount: amount, totalNum: count, type, receiverId, message }, {
      'Idempotency-Key': idempotencyKey || newIdempotencyKey()
    })
  },

  async receiveRedPacket(packetNo) {
    return request('/api/gift/redpacket/receive', 'POST', { packetNo })
  },

  async getRedPacketHistory(type = 'all') {
    return request('/api/gift/redpacket/history', 'GET', { type })
  },

  async withdraw(params) {
    return request('/api/gift/withdraw', 'POST', params)
  }
}

export default giftService
