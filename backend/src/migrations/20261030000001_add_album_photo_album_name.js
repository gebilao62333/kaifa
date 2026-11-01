/**
 * 为 xn_album_photo 补充 album_name（相册名/分组名）。
 *
 * 背景：相册上传支持按「相册名」分组命名，前端上传弹窗新增相册名输入，
 * 照片按 album_name 筛选/分组展示。空串表示未分组（默认相册）。
 *
 * 幂等：列已存在则跳过（INFORMATION_SCHEMA 判存在，与仓库既有迁移一致）。
 *
 * 手动运行：
 *   node src/migrations/20261030000001_add_album_photo_album_name.js
 *
 * 等价裸 SQL：
 *   ALTER TABLE xn_album_photo
 *     ADD COLUMN album_name VARCHAR(50) NOT NULL DEFAULT '' COMMENT '相册名/分组名，空串=未分组' AFTER description;
 * 验证：
 *   SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
 *     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'xn_album_photo' AND COLUMN_NAME = 'album_name';
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_album_photo';
const COLUMN = 'album_name';

const tableExists = async () => {
  const [rows] = await sequelize.query(
    'SELECT TABLE_NAME AS t FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    { replacements: [TABLE] }
  );
  return rows.length > 0;
};

const columnExists = async () => {
  const [rows] = await sequelize.query(
    'SELECT COLUMN_NAME AS col FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    { replacements: [TABLE, COLUMN] }
  );
  return rows.length > 0;
};

const up = async () => {
  console.log('开始执行迁移：为 ' + TABLE + ' 补充 ' + COLUMN + ' 字段');
  if (!(await tableExists())) {
    throw new Error('表 ' + TABLE + ' 不存在，请先初始化库表（sql/01_init_schema.sql）后再跑本迁移');
  }
  if (await columnExists()) {
    console.log('字段 ' + COLUMN + ' 已存在，跳过');
    return;
  }
  await sequelize.query(
    "ALTER TABLE " + TABLE + " ADD COLUMN " + COLUMN + " VARCHAR(50) NOT NULL DEFAULT '' COMMENT '相册名/分组名，空串=未分组' AFTER description"
  );
  console.log('已新增字段 ' + TABLE + '.' + COLUMN);
};

const down = async () => {
  if (!(await tableExists())) {
    console.log('表 ' + TABLE + ' 不存在，跳过');
    return;
  }
  if (!(await columnExists())) {
    console.log('字段 ' + COLUMN + ' 不存在，跳过');
    return;
  }
  await sequelize.query('ALTER TABLE ' + TABLE + ' DROP COLUMN ' + COLUMN);
  console.log('已删除字段 ' + TABLE + '.' + COLUMN);
};

module.exports = { up, down };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('迁移失败:', error && error.message ? error.message : error);
      process.exit(1);
    });
}
