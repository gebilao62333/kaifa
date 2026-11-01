const { DataTypes } = require('sequelize');
const sequelize = require('../../config/mysql');

// 管理端操作日志：全局暂停开关等强操作留痕，后台「操作日志」弹窗的数据源。
const AdminOperationLog = sequelize.define('xn_admin_operation_log', {
  id: {
    type: DataTypes.INTEGER.UNSIGNED,
    primaryKey: true,
    autoIncrement: true
  },
  admin_id: {
    // 0 = 应急固定令牌（ADMIN_TOKEN），此时 name 记为 admin
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  admin_name: {
    type: DataTypes.STRING(64),
    defaultValue: ''
  },
  action: {
    // 动作键，如 companion_global_pause / companion_global_resume
    type: DataTypes.STRING(64),
    allowNull: false
  },
  target: {
    // 业务对象，如 companion
    type: DataTypes.STRING(64),
    defaultValue: ''
  },
  detail: {
    // 人可读变更摘要（含影响条数）
    type: DataTypes.STRING(500),
    defaultValue: ''
  },
  ip: {
    type: DataTypes.STRING(45),
    defaultValue: ''
  },
  create_time: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  }
}, {
  tableName: 'xn_admin_operation_log',
  timestamps: false,
  indexes: [
    { fields: ['action', 'create_time'] },
    { fields: ['admin_id', 'create_time'] }
  ]
});

module.exports = AdminOperationLog;
