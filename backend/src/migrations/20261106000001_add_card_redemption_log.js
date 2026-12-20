/**
 * 新增 xn_card_redemption_log 卡密核销流水表（B-18）
 *
 * 背景：卡密核销只把 xn_card.status 置 1 并写 use_user_id/use_time，
 * 没有「谁 / 何时 / 哪张卡 / 入账多少金币」的独立流水，对账与风控只能反查卡行。
 * 本表在核销事务内与卡状态更新、余额入账同事务写入，任一失败整体回滚。
 *
 * 幂等：
 *   - CREATE TABLE IF NOT EXISTS，重复执行安全；
 *   - UNIQUE KEY uk_card_redemption_card (card_id) 保证一张卡只能落一条核销流水，
 *     并发重复核销会在唯一键冲突处回滚，不会重复入账。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_card_redemption_log';

const up = async () => {
  console.log('开始执行迁移：创建 ' + TABLE);
  await sequelize.query(
    'CREATE TABLE IF NOT EXISTS ' + TABLE + ' (' +
    'id BIGINT NOT NULL AUTO_INCREMENT, ' +
    'card_id BIGINT NOT NULL COMMENT \'xn_card.id\', ' +
    'card_no VARCHAR(50) NOT NULL DEFAULT \'\' COMMENT \'卡号（密钥充值可为空）\', ' +
    'user_id BIGINT NOT NULL COMMENT \'核销用户ID\', ' +
    'coin_amount INT NOT NULL DEFAULT 0 COMMENT \'本次入账金币\', ' +
    'face_value DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT \'卡面金额\', ' +
    'redeem_type VARCHAR(16) NOT NULL DEFAULT \'card\' COMMENT \'核销方式：card=卡号密码，key=充值密钥\', ' +
    'create_time INT(10) NOT NULL DEFAULT 0, ' +
    'PRIMARY KEY (id), ' +
    'UNIQUE KEY uk_card_redemption_card (card_id), ' +
    'KEY idx_card_redemption_user_time (user_id, create_time)' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=\'卡密核销流水（谁/何时/哪张卡/多少金币）\''
  );
  console.log('已执行 CREATE TABLE IF NOT EXISTS ' + TABLE);
};

const down = async () => {
  await sequelize.query('DROP TABLE IF EXISTS ' + TABLE);
  console.log('已删除 ' + TABLE);
};

module.exports = { up, down };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('迁移失败:', error);
      process.exit(1);
    });
}
