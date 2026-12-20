const { DataTypes } = require('sequelize');
const sequelize = require('../../config/mysql');

/**
 * 卡密核销流水（B-18）
 *
 * 每次核销在「卡状态 0→1 + 用户余额入账」的同一事务内写一条。
 * 唯一键 card_id 保证一张卡只能核销一次；重复核销会因唯一键冲突回滚整个事务。
 * 对账口径：按 user_id + create_time 汇总，与 xn_card.status/use_time 双向核对。
 */
const CardRedemptionLog = sequelize.define('xn_card_redemption_log', {
  id: {
    type: DataTypes.BIGINT,
    primaryKey: true,
    autoIncrement: true
  },
  card_id: {
    type: DataTypes.BIGINT,
    allowNull: false
  },
  card_no: {
    type: DataTypes.STRING(50),
    allowNull: false,
    defaultValue: ''
  },
  user_id: {
    type: DataTypes.BIGINT,
    allowNull: false
  },
  coin_amount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  face_value: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 0
  },
  // card=卡号+密码；key=25 位充值密钥
  redeem_type: {
    type: DataTypes.STRING(16),
    allowNull: false,
    defaultValue: 'card'
  },
  create_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  }
}, {
  tableName: 'xn_card_redemption_log',
  timestamps: false,
  indexes: [
    { name: 'uk_card_redemption_card', unique: true, fields: ['card_id'] },
    { name: 'idx_card_redemption_user_time', fields: ['user_id', 'create_time'] }
  ]
});

module.exports = CardRedemptionLog;
