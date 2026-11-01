/**
 * 需求表增加跨天单结束日期 end_date
 * 是否幂等：先查 INFORMATION_SCHEMA，列已存在则跳过；回填存量 end_date = date
 */
const sequelize = require('../config/mysql');

const up = async () => {
  const [columns] = await sequelize.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'xn_demand' AND COLUMN_NAME = 'end_date'`
  );

  if (columns.length > 0) {
    console.log('[迁移] xn_demand.end_date 已存在，跳过');
    return;
  }

  await sequelize.query(
    `ALTER TABLE xn_demand ADD COLUMN end_date DATE NULL COMMENT '预约结束日期（跨天单，null 视为与 date 同日）' AFTER date`
  );
  // 存量需求均为当天单，结束日期与开始日期一致
  await sequelize.query('UPDATE xn_demand SET end_date = date WHERE end_date IS NULL');
  console.log('[迁移] xn_demand.end_date 新增完成，存量数据已回填');
};

module.exports = { up };
