/**
 * 放宽 xn_demand.duration 类型（INT → DECIMAL(4,1)）
 *
 * 背景：发布需求的时间轮盘改为 30 分钟一档，服务时长会出现 1.5 小时这类小数，
 * 原 INT（整小时）会把 1.5 截断成 1，导致「我的需求」里时长与所选时段不一致。
 *
 * 幂等：列已是 DECIMAL(4,1)（或更高精度）则跳过。
 * INT → DECIMAL(4,1) 属于放宽变更，不会丢失数据，可接入启动自动迁移。
 *
 * 手动运行：
 *   node src/migrations/20261030000002_widen_demand_duration_decimal.js
 *
 * 等价裸 SQL：
 *   ALTER TABLE xn_demand
 *     MODIFY COLUMN duration DECIMAL(4,1) DEFAULT 0 COMMENT '服务时长(小时，0.5 小时粒度)';
 * 验证：
 *   SELECT DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE FROM INFORMATION_SCHEMA.COLUMNS
 *     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'xn_demand' AND COLUMN_NAME = 'duration';
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_demand';
const COLUMN = 'duration';
const TARGET_PRECISION = 4;
const TARGET_SCALE = 1;

const columnInfo = async () => {
  const [rows] = await sequelize.query(
    'SELECT DATA_TYPE, NUMERIC_PRECISION AS p, NUMERIC_SCALE AS s FROM INFORMATION_SCHEMA.COLUMNS ' +
    'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    { replacements: [TABLE, COLUMN] }
  );
  return rows[0] || null;
};

const up = async () => {
  const info = await columnInfo();
  if (!info) {
    console.log(TABLE + '.' + COLUMN + ' 不存在，跳过');
    return;
  }
  const type = String(info.DATA_TYPE || '').toLowerCase();
  if (type === 'decimal' && Number(info.p) >= TARGET_PRECISION && Number(info.s) >= TARGET_SCALE) {
    console.log(TABLE + '.' + COLUMN + ' 已是 DECIMAL(' + info.p + ',' + info.s + ')，跳过');
    return;
  }
  await sequelize.query(
    "ALTER TABLE `" + TABLE + "` MODIFY `" + COLUMN + "` DECIMAL(" + TARGET_PRECISION + ',' + TARGET_SCALE + ") DEFAULT 0 COMMENT '服务时长(小时，0.5 小时粒度)'"
  );
  console.log(TABLE + '.' + COLUMN + ' → DECIMAL(' + TARGET_PRECISION + ',' + TARGET_SCALE + ')（原 ' + type + '）');
};

module.exports = { up };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('迁移失败:', error && error.message ? error.message : error);
      process.exit(1);
    });
}
