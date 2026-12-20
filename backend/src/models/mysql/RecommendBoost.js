const { DataTypes } = require('sequelize');
const sequelize = require('../../config/mysql');

/**
 * 推荐热门（上热门）购买记录
 *
 * 一条记录 = 一次生效期：用户在某个推荐场景（首页/交友/线下/线上）购买的
 * 1~12 小时置顶展示。有效期内的用户会被 gamesService 合并到对应场景推荐位最前。
 *
 * 资金口径：金币从 xn_user.money 条件扣减（money >= 总价），与记录写入同事务；
 * order_no 唯一，便于对账与排查重复扣款。
 */
const RecommendBoost = sequelize.define('xn_recommend_boost', {
  id: {
    type: DataTypes.INTEGER.UNSIGNED,
    primaryKey: true,
    autoIncrement: true
  },
  user_id: {
    type: DataTypes.BIGINT,
    allowNull: false
  },
  // recommend=首页推荐 friend=交友推荐 offline=线下推荐 online=线上推荐
  scene: {
    type: DataTypes.STRING(16),
    allowNull: false
  },
  hours: {
    type: DataTypes.TINYINT,
    allowNull: false,
    defaultValue: 1
  },
  // 本次扣减金币总额（每小时单价 × 小时数）
  coins: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 0
  },
  order_no: {
    type: DataTypes.STRING(32),
    allowNull: false,
    unique: true
  },
  start_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  expire_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  status: {
    type: DataTypes.TINYINT(1),
    defaultValue: 1
  },
  create_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  }
}, {
  tableName: 'xn_recommend_boost',
  timestamps: false,
  indexes: [
    { name: 'uk_recommend_boost_order_no', unique: true, fields: ['order_no'] },
    { name: 'idx_recommend_boost_scene_expire', fields: ['scene', 'expire_time'] },
    { name: 'idx_recommend_boost_user_time', fields: ['user_id', 'create_time'] }
  ]
});

module.exports = RecommendBoost;
