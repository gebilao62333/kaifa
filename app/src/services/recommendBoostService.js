import { request } from '../common/common'

// 推荐热门（上热门）：按场景购买 1~12 小时置顶展示，确认后扣金币
const recommendBoostService = {
  // 购买页数据：4 场景 × 12 档价格、当前金币余额、进行中的记录
  async getOptions() {
    return request('/api/games/recommend-boost/options', 'GET')
  },

  // 确认上热门：服务端按配置单价计价并扣金币
  async create({ scene, hours }) {
    return request('/api/games/recommend-boost', 'POST', { scene, hours })
  }
}

export default recommendBoostService
