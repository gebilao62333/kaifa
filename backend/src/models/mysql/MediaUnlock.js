const { DataTypes } = require('sequelize');
const sequelize = require('../../config/mysql');

/**
 * 图片/视频「付费查看」的交易记录。
 *
 * 唯一键 (message_id, user_id) 是防重复扣款的数据库兜底：
 * 并发点击解锁时，事务内的插入会撞唯一键，由业务层转成「已解锁」而不是二次扣费。
 * 该表同时是发送方的收益结算凭据（income = 扣平台分成后的到手金额）。
 */
const MediaUnlock = sequelize.define('xn_media_unlock', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  order_no: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: ''
  },
  message_id: {
    type: DataTypes.BIGINT,
    allowNull: false,
    defaultValue: 0
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: '付款方（接收消息的人）'
  },
  author_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: '收款方（发消息的人）'
  },
  media_type: {
    type: DataTypes.TINYINT(1),
    defaultValue: 2,
    comment: '2=图片 3=视频'
  },
  price: {
    type: DataTypes.DECIMAL(10, 2),
    defaultValue: 0,
    comment: '支付金额（金币）'
  },
  income: {
    type: DataTypes.DECIMAL(10, 2),
    defaultValue: 0,
    comment: '发送方实际到手收益'
  },
  status: {
    type: DataTypes.TINYINT(1),
    defaultValue: 1,
    comment: '1=已支付解锁 2=已作废'
  },
  create_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  pay_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  }
}, {
  tableName: 'xn_media_unlock',
  timestamps: false,
  indexes: [
    { fields: ['message_id', 'user_id'], unique: true },
    { fields: ['user_id', 'create_time'] },
    { fields: ['author_id', 'create_time'] },
    { fields: ['order_no'] }
  ]
});

module.exports = MediaUnlock;
