/**
 * 新增 xn_wallet_log 钱包资金流水表（提现扣款 / 退款账本）
 *
 * 背景：xn_withdraw 只记录提现单本身，申请时的 money 扣减没有任何流水表；
 * 于是「这笔单当初扣没扣钱」无法在数据层求证 —— T-3 存量单只能靠
 * create_time 与手续费是否为 0 间接推断，驳回退款也无从校验。
 *
 * 本表补齐提现方向的资金变动留痕：
 *   - withdraw_apply   申请提现时扣减 money
 *   - withdraw_refund  审核驳回时原路退回 money
 *
 * 幂等：CREATE TABLE IF NOT EXISTS；重复执行安全。
 * 唯一键 uk_wallet_log_ref(type, ref_type, ref_id) 保证同一张提现单的同一种资金动作只落一条，
 * 写入与扣款同事务，冲突即回滚，因此不会出现「扣了钱却没有账本」。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_wallet_log';

const up = async () => {
  console.log('开始执行迁移：创建 ' + TABLE);
  await sequelize.query(
    'CREATE TABLE IF NOT EXISTS ' + TABLE + ' (' +
    'id INT UNSIGNED NOT NULL AUTO_INCREMENT, ' +
    'user_id INT(10) NOT NULL COMMENT \'用户ID\', ' +
    'type VARCHAR(32) NOT NULL COMMENT \'资金动作：withdraw_apply/withdraw_refund\', ' +
    'amount DECIMAL(10,2) NOT NULL COMMENT \'金额（金币，恒为正，方向由 type 表达）\', ' +
    'ref_type VARCHAR(32) NOT NULL DEFAULT \'\' COMMENT \'关联业务对象，如 withdraw\', ' +
    'ref_id INT(10) NOT NULL DEFAULT 0 COMMENT \'关联业务主键，如 xn_withdraw.id\', ' +
    'remark VARCHAR(255) NOT NULL DEFAULT \'\' COMMENT \'备注\', ' +
    'create_time INT(10) NOT NULL DEFAULT 0, ' +
    'PRIMARY KEY (id), ' +
    'UNIQUE KEY uk_wallet_log_ref (type, ref_type, ref_id), ' +
    'KEY idx_wallet_log_user_time (user_id, create_time)' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=\'钱包资金流水（提现扣款/退款账本）\''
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
