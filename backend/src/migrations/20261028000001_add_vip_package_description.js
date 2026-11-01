/**
 * 补齐 xn_vip_package.description（套餐描述/权益说明）。
 *
 * 背景：管理端 employees/admin.js 的 getVipPackageList / getVipPackageDetail / createVipPackage /
 * updateVipPackage 都在读写 description，但 VipPackage 模型从未定义该字段，且库表也没有对应列，
 * 于是「创建时被 Sequelize 静默丢弃 + 读取恒为 ''」——管理端填的套餐描述永远存不进去。
 *
 * 幂等：列已存在则跳过（INFORMATION_SCHEMA 判存在，与仓库既有迁移一致）。
 *
 * 手动运行（本机/CI 连不到目标库时，用部署机的 node 跑）：
 *   DB_HOST=<host> DB_PORT=<port> DB_NAME=<db> DB_USER=<user> DB_PASSWORD=<pw> \
 *     node src/migrations/20261028000001_add_vip_package_description.js
 *   说明：dotenv 只在「该环境变量尚未设置」时把 .env 值载入，因此上面的 shell 变量会优先生效。
 *
 * 等价裸 SQL：
 *   ALTER TABLE xn_vip_package
 *     ADD COLUMN description VARCHAR(255) NOT NULL DEFAULT '' COMMENT '套餐描述/权益说明' AFTER original_price;
 * 验证：
 *   SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
 *     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'xn_vip_package' AND COLUMN_NAME = 'description';
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_vip_package';
const COLUMN = 'description';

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
    "ALTER TABLE " + TABLE + " ADD COLUMN " + COLUMN + " VARCHAR(255) NOT NULL DEFAULT '' COMMENT '套餐描述/权益说明' AFTER original_price"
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
