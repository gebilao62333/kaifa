/**
 * 放宽 xn_post.private_password 列宽（VARCHAR(32) → VARCHAR(255)）
 *
 * 背景：私密帖密码入库前用 bcrypt.hash(password, 10) 哈希，bcrypt 哈希固定 60 字符
 * （$2b$10$ + 22 位 salt + 31 位密文），原 VARCHAR(32) 无法容纳，导致发布私密帖时报
 * 「Data too long for column 'private_password'」。
 *
 * 与 user.password（VARCHAR(255)）保持一致，仅做列宽放宽，幂等可重复执行。
 * xn_post 是核心业务表，但 ALTER MODIFY VARCHAR 扩长不触发表重建（InnoDB 在线 DDL），
 * 故接入启动自动迁移。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_post';
const COLUMN = 'private_password';
const TARGET_LEN = 255;

const columnInfo = async () => {
  const [rows] = await sequelize.query(
    "SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH AS len FROM INFORMATION_SCHEMA.COLUMNS " +
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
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
  if (Number(info.len) >= TARGET_LEN) {
    console.log(TABLE + '.' + COLUMN + ' 已是 VARCHAR(' + info.len + ')，跳过');
    return;
  }
  await sequelize.query(
    'ALTER TABLE `' + TABLE + '` MODIFY `' + COLUMN + '` VARCHAR(' + TARGET_LEN + ') NULL'
  );
  console.log(TABLE + '.' + COLUMN + ' → VARCHAR(' + TARGET_LEN + ')');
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
