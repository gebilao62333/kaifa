const { DataTypes } = require('sequelize');
const sequelize = require('../../config/mysql');

/**
 * 钱包资金流水（提现方向的扣款/退款账本）
 *
 * 背景：提现申请直接在 xn_user.money 上做条件扣减，没有任何流水表。
 * 结果是「这笔提现当初到底扣没扣钱」在数据层无法求证，T-3 存量单只能靠
 * create_time + 手续费是否为 0 间接推断，且驳回退款时无法校验。
 *
 * 本表只记录「因提现单而产生的资金变动」：
 *   - withdraw_apply   申请提现时扣减 money（负数方向由 type 表达，amount 存正数）
 *   - withdraw_refund  审核驳回时原路退回 money
 *
 * 幂等：(type, ref_type, ref_id) 唯一索引 —— 同一张提现单的同一种资金动作只能落一条，
 * 重复执行会抛唯一键冲突，所在事务回滚，因此不会出现「扣了钱没账本」或「退了两次」。
 */
const WalletLog = sequelize.define('xn_wallet_log', {
  id: {
    type: DataTypes.INTEGER.UNSIGNED,
    primaryKey: true,
    autoIncrement: true
  },
  user_id: {
    type: DataTypes.INTEGER(10),
    allowNull: false
  },
  // withdraw_apply / withdraw_refund
  type: {
    type: DataTypes.STRING(32),
    allowNull: false
  },
  // 金额恒为正数，方向由 type 表达，避免「正负号 + 单位」双重歧义
  amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false
  },
  // 关联业务对象，当前仅 withdraw
  ref_type: {
    type: DataTypes.STRING(32),
    defaultValue: ''
  },
  ref_id: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  remark: {
    type: DataTypes.STRING(255),
    defaultValue: ''
  },
  create_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  }
}, {
  tableName: 'xn_wallet_log',
  timestamps: false,
  indexes: [
    { name: 'uk_wallet_log_ref', unique: true, fields: ['type', 'ref_type', 'ref_id'] },
    { name: 'idx_wallet_log_user_time', fields: ['user_id', 'create_time'] }
  ]
});

module.exports = WalletLog;
