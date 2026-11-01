import { request } from '../common/common'

// 登录页公众配置：第三方登录开关由管理后台「系统设置」控制
const configService = {
  async getLoginConfig() {
    return request('/api/config/login', 'GET', {}, {}, 5000, { silentAbort: true })
  },

  // 业务申请暂停开关：管理后台「搭子申请 → 暂停业务申请」控制
  async getCompanionApplyConfig() {
    return request('/api/config/companion-apply', 'GET', {}, {}, 5000, { silentAbort: true })
  },

  // 邀请有礼功能开关：管理后台控制「分享」与「二维码」入口是否展示
  // 返回 { shareEnabled: boolean, qrEnabled: boolean }；缺省按开启处理
  async getInviteConfig() {
    return request('/api/config/invite', 'GET', {}, {}, 5000, { silentAbort: true })
  }
}

export default configService
