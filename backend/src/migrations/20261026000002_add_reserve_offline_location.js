require('dotenv').config();
const sequelize = require('../config/mysql');

const TABLE = 'xn_reserve';

// P0-3：前端预约弹窗已收集线下服务详细地址（offlineLocation），但 xn_reserve 表没有对应列，
// 控制器解构也遗漏了该字段，导致线下预约的服务地点信息在提交时被静默丢弃。按幂等范式补列。
const COLUMN = { name: 'offline_location', def: "VARCHAR(255) NULL COMMENT '线下服务的详细地址（service_type=offline 时使用）'" };

const getExistingColumns = async () => {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME AS col FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    { replacements: [TABLE] }
  );
  return new Set(rows.map((r) => r.col));
};

const up = async () => {
  console.log(`开始执行迁移：为 ${TABLE} 补充线下服务地址字段`);
  const existing = await getExistingColumns();

  if (existing.has(COLUMN.name)) {
    console.log(`${TABLE}.${COLUMN.name} 已存在，无需变更`);
    return;
  }

  await sequelize.query(`ALTER TABLE ${TABLE} ADD COLUMN ${COLUMN.name} ${COLUMN.def}`);
  console.log(`已为 ${TABLE} 新增字段：${COLUMN.name}`);
};

const down = async () => {
  console.log(`开始回滚迁移：删除 ${TABLE}.${COLUMN.name}`);
  const existing = await getExistingColumns();

  if (!existing.has(COLUMN.name)) {
    console.log(`${TABLE}.${COLUMN.name} 不存在，无需回滚`);
    return;
  }

  await sequelize.query(`ALTER TABLE ${TABLE} DROP COLUMN ${COLUMN.name}`);
  console.log(`已删除 ${TABLE} 字段：${COLUMN.name}`);
};

module.exports = { up, down };

if (require.main === module) {
  const run = async () => {
    try {
      await up();
      console.log('预约线下地址字段迁移完成');
      process.exit(0);
    } catch (error) {
      console.error('迁移失败:', error);
      process.exit(1);
    }
  };
  run();
}
