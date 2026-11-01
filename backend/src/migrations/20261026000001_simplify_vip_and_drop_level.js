/**
 * 用户体系二元化：普通用户 / VIP，移除全部等级字段
 *
 * 删除两套等级体系的历史列：
 *   - xn_user: vip_lv（VIP 多级）、lv / exp（成长等级）、score（展示积分残留）、
 *     last_check_in_time / level_backfill_time（签到与经验回填配套）
 *   - xn_vip_package.level / xn_vip_order.level（套餐与订单的 VIP 等级）
 *
 * VIP 身份仅由 xn_user.vip + vip_expire_time 表达；套餐保留价格/时长差异，不再有等级含义。
 * 幂等可重复执行：逐列查 INFORMATION_SCHEMA，存在才 DROP。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const DROPS = [
  { table: 'xn_user', column: 'vip_lv' },
  { table: 'xn_user', column: 'lv' },
  { table: 'xn_user', column: 'exp' },
  { table: 'xn_user', column: 'score' },
  { table: 'xn_user', column: 'last_check_in_time' },
  { table: 'xn_user', column: 'level_backfill_time' },
  { table: 'xn_vip_package', column: 'level' },
  { table: 'xn_vip_order', column: 'level' }
];

const columnExists = async (table, column) => {
  const [rows] = await sequelize.query(
    "SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS " +
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    { replacements: [table, column] }
  );
  return rows.length > 0;
};

const up = async () => {
  for (const { table, column } of DROPS) {
    if (!(await columnExists(table, column))) {
      console.log(table + '.' + column + ' 不存在，跳过');
      continue;
    }
    await sequelize.query('ALTER TABLE `' + table + '` DROP COLUMN `' + column + '`');
    console.log(table + '.' + column + ' 已删除');
  }
};

module.exports = { up };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('迁移失败:', error);
      process.exit(1);
    });
}
