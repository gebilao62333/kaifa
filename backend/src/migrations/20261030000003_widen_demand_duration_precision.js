/**
 * 放宽 xn_demand.duration 精度（DECIMAL(4,1) → DECIMAL(5,2)）
 *
 * 背景：需求时间由服务端按 date + 起止时间精确到分钟计算，
 * 会出现 1.75（09:15-11:00）、1.92（09:05-11:00）这类两位小数的小时时长，
 * DECIMAL(4,1) 只能存 0.1 小时粒度，会把分钟级时长再次取整。
 *
 * 幂等：列已是 DECIMAL(5,2)（或更高精度）则跳过。
 * DECIMAL(4,1) → DECIMAL(5,2) 属于放宽变更，不会丢失数据，可接入启动自动迁移。
 *
 * 手动运行：
 *   node src/migrations/20261030000003_widen_demand_duration_precision.js
 *
 * 等价裸 SQL：
 *   ALTER TABLE xn_demand
 *     MODIFY COLUMN duration DECIMAL(5,2) DEFAULT 0 COMMENT '服务时长(小时，按分钟精确计算)';
 * 验证：
 *   SELECT DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE FROM INFORMATION_SCHEMA.COLUMNS
 *     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'xn_demand' AND COLUMN_NAME = 'duration';
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_demand';
const COLUMN = 'duration';
const TARGET_PRECISION = 5;
const TARGET_SCALE = 2;
const COMMENT = '服务时长(小时，按分钟精确计算)';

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
    "ALTER TABLE `" + TABLE + "` MODIFY `" + COLUMN + "` DECIMAL(" + TARGET_PRECISION + ',' + TARGET_SCALE + ") DEFAULT 0 COMMENT '" + COMMENT + "'"
  );
  console.log(TABLE + '.' + COLUMN + ' → DECIMAL(' + TARGET_PRECISION + ',' + TARGET_SCALE + ')（原 ' + type + '(' + info.p + ',' + info.s + ')）');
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
