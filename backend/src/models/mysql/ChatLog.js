const { DataTypes } = require('sequelize');
const sequelize = require('../../config/mysql');

const ChatLog = sequelize.define('xn_chat_log', {
  id: {
    type: DataTypes.BIGINT,
    primaryKey: true,
    autoIncrement: true
  },
  fromid: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  toid: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  type: {
    type: DataTypes.TINYINT(1),
    defaultValue: 0
  },
  vod_url: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  sec: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  time: {
    type: DataTypes.INTEGER(10),
    allowNull: false
  },
  isread: {
    type: DataTypes.TINYINT(1),
    defaultValue: 0
  },
  is_del: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  is_revoked: {
    type: DataTypes.TINYINT(1),
    defaultValue: 0
  },
  // 时间自动撤回：到期的绝对时间戳（秒），0 = 不自动撤回。
  // 撤回事实以服务端为准（读侧按它兜底 + 清理器落库），不依赖客户端定时器。
  expire_at: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  // 已读自动销毁：read_at=首次被读时间；destroy_at=销毁时间（read_at + 发送方期限）；
  // destroyed_at=实际落库销毁时间（审计用）。三列 0 表示未发生。
  read_at: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  destroy_at: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  destroyed_at: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  // 阅后即焚：1=接收方仅可查看 1 次，查看完成即销毁（content/媒体清空 + 回收存储）。
  // 与普通「已读自动销毁」的区别：后者按发送方设置的秒数倒计时，前者点开即焚且不可重复查看。
  burn_after_read: {
    type: DataTypes.TINYINT(1),
    defaultValue: 0
  },
  // 付费查看：发送方自定义的价格（金币），0=免费。接收方付费解锁后才下发内容与媒体地址。
  pay_price: {
    type: DataTypes.DECIMAL(10, 2),
    defaultValue: 0
  },
  // 媒体文件体积（字节），气泡可展示「原图 2.4MB」之类的信息
  file_size: {
    type: DataTypes.INTEGER(10),
    defaultValue: 0
  },
  // 媒体元数据 JSON：{ w, h, ext, original }，original=1 表示原图/原视频上传未压缩
  media_meta: {
    type: DataTypes.STRING(255),
    defaultValue: ''
  }
}, {
  tableName: 'xn_chat_log',
  timestamps: false,
  indexes: [
    { fields: ['fromid', 'toid'] },
    { fields: ['time'] },
    { fields: ['toid', 'isread'] },
    { fields: ['is_revoked'] },
    { fields: ['is_revoked', 'expire_at'] },
    { fields: ['is_del', 'destroy_at'] },
    { fields: ['burn_after_read', 'destroyed_at'] }
  ]
});

module.exports = ChatLog;
