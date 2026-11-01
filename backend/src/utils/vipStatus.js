// VIP 二元身份判定（全站唯一口径）：vip 开关打开且未过期即为有效 VIP。
// 等级体系移除后不再存在 vip_lv 多级概念，所有 VIP 门禁统一走这里。

const { getTimestamp } = require('./helper');

const isVipActive = (user) => {
  if (!user) return false;
  return Number(user.vip) === 1 && Number(user.vip_expire_time) > getTimestamp();
};

// VIP 门禁：非有效 VIP 抛 VIP_REQUIRED，由控制层经 utils/vipGate.js 转成 422。
// 延迟 require models，避免 utils 与 models 之间产生循环依赖。
const requireVip = async (userId) => {
  const { User } = require('../models');
  const user = await User.findByPk(userId, { attributes: ['id', 'vip', 'vip_expire_time'] });
  if (!user) {
    throw new Error('用户不存在');
  }
  if (!isVipActive(user)) {
    const err = new Error('开通 VIP 后可使用该权益');
    err.code = 'VIP_REQUIRED';
    throw err;
  }
  return user;
};

module.exports = { isVipActive, requireVip };
