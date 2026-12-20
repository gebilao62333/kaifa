/**
 * 陪玩订单增加拒单原因 reject_reason（§8.8-③）
 *
 * 背景：搭子拒单时 reason 只进入通知文案，xn_game_order 无对应列，
 * 事后无法查询「为什么被拒」。本迁移补可空列，存量行保持 NULL。
 *
 * 幂等：先查 INFORMATION_SCHEMA，列已存在则跳过。
 */
const sequelize = require('../config/mysql');

const up = async () => {
  const [columns] = await sequelize.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'xn_game_order' AND COLUMN_NAME = 'reject_reason'`
  );

  if (columns.length > 0) {
    console.log('[迁移] xn_game_order.reject_reason 已存在，跳过');
    return;
  }

  await sequelize.query(
    `ALTER TABLE xn_game_order ADD COLUMN reject_reason VARCHAR(255) NULL COMMENT '搭子拒单原因' AFTER appeal_reason`
  );
  console.log('[迁移] xn_game_order.reject_reason 新增完成');
};

module.exports = { up };
