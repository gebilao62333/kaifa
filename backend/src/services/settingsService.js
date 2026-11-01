const { SystemSettings } = require('../models');

/**
 * 读取系统设置中的分账比例（0~1）。
 * 约定：value 存的是「服务者分成比例」，如 0.7 表示搭子得 70%、平台留 30%。
 * 缺失 / 非法 / 设置表不可用时回退 fallback。
 *
 * 现有键：
 *  - order_commission_rate  搭子订单分成（默认 0.7）
 *  - reserve_commission_rate 预约完成结算分成（默认 1，即全额给搭子）
 *
 * transaction 可选：结算类调用传入自己的事务，让「读比例」和「写金额」处于同一快照。
 */
const getCommissionRate = async (key, fallback, transaction) => {
  try {
    const row = await SystemSettings.findOne({ where: { key }, transaction });
    const rate = row ? Number(row.value) : NaN;
    if (Number.isFinite(rate) && rate >= 0 && rate <= 1) {
      return rate;
    }
  } catch (e) {
    // 设置表不可用时使用默认比例
  }
  return fallback;
};

/**
 * 读取系统设置中的布尔开关。
 * 约定：value 存 'true'/'false' 字符串；缺失或设置表不可用时返回 fallback。
 * 用于「功能开关」类配置（如第三方登录开关），不能因为设置表异常把功能误关。
 */
const getBooleanSetting = async (key, fallback = false) => {
  try {
    const row = await SystemSettings.findOne({ where: { key } });
    if (!row) return fallback;
    return String(row.value) === 'true';
  } catch (e) {
    return fallback;
  }
};

module.exports = { getCommissionRate, getBooleanSetting };
