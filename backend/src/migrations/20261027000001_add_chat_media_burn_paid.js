/**
 * 图片/视频消息三项能力的服务端字段与表：
 *   1) 普通发送：补 file_size / media_meta（原图元数据：宽高、格式、是否原图），
 *      让气泡能展示真实体积与分辨率，也便于后续按体积做配额。
 *   2) 阅后即焚：xn_chat_log.burn_after_read 标记；复用既有 read_at/destroy_at/destroyed_at
 *      三列承载「已查看 + 已销毁」，不新增语义重复的列。
 *   3) 付费查看：xn_chat_log.pay_price 记录发送方自定义价格；新建 xn_media_unlock
 *      作为交易记录（唯一键 message_id+user_id 兜底防重复扣款），并承载收益结算。
 *
 * 幂等：列/索引/表已存在则跳过（INFORMATION_SCHEMA 判存在，与仓库既有迁移一致）。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_chat_log';
const UNLOCK_TABLE = 'xn_media_unlock';

const getColumns = async (table = TABLE) => {
  const [rows] = await sequelize.query(
    'SELECT COLUMN_NAME AS col FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    { replacements: [table] }
  );
  return new Set(rows.map((r) => r.col));
};

const getIndexes = async (table = TABLE) => {
  const [rows] = await sequelize.query(
    'SELECT DISTINCT INDEX_NAME AS idx FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    { replacements: [table] }
  );
  return new Set(rows.map((r) => r.idx));
};

const tableExists = async (table) => {
  const [rows] = await sequelize.query(
    'SELECT TABLE_NAME AS t FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    { replacements: [table] }
  );
  return rows.length > 0;
};

const COLUMNS = [
  ['burn_after_read', "TINYINT(1) NOT NULL DEFAULT 0 COMMENT '阅后即焚：1=接收方仅可查看1次'"],
  ['pay_price', "DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '付费查看价格（金币），0=免费'"],
  ['file_size', "INT(10) NOT NULL DEFAULT 0 COMMENT '媒体文件体积（字节）'"],
  ['media_meta', "VARCHAR(255) NOT NULL DEFAULT '' COMMENT '媒体元数据JSON：宽/高/格式/是否原图'"]
];

const up = async () => {
  console.log('开始执行迁移：为 ' + TABLE + ' 补充媒体发送/阅后即焚/付费查看字段');
  const cols = await getColumns();
  for (const [name, def] of COLUMNS) {
    if (!cols.has(name)) {
      await sequelize.query('ALTER TABLE ' + TABLE + ' ADD COLUMN ' + name + ' ' + def);
      console.log('已新增字段 ' + name);
    } else {
      console.log('字段 ' + name + ' 已存在，跳过');
    }
  }

  const idx = await getIndexes();
  if (!idx.has('idx_chat_log_burn')) {
    await sequelize.query('ALTER TABLE ' + TABLE + ' ADD INDEX idx_chat_log_burn (burn_after_read, destroyed_at)');
    console.log('已新增索引 idx_chat_log_burn');
  } else {
    console.log('索引 idx_chat_log_burn 已存在，跳过');
  }

  if (await tableExists(UNLOCK_TABLE)) {
    console.log('表 ' + UNLOCK_TABLE + ' 已存在，跳过建表');
    return;
  }

  // 付费查看交易记录：唯一键 (message_id, user_id) 是防重复扣款的数据库兜底
  await sequelize.query(`
    CREATE TABLE ${UNLOCK_TABLE} (
      id INT NOT NULL AUTO_INCREMENT,
      order_no VARCHAR(64) NOT NULL DEFAULT '' COMMENT '订单号（DK开头，与既有订单号规则一致）',
      message_id BIGINT NOT NULL DEFAULT 0 COMMENT '被解锁的聊天消息ID',
      user_id INT NOT NULL DEFAULT 0 COMMENT '付款方（接收消息的人）',
      author_id INT NOT NULL DEFAULT 0 COMMENT '收款方（发消息的人）',
      media_type TINYINT(1) NOT NULL DEFAULT 2 COMMENT '媒体类型：2=图片 3=视频',
      price DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '支付金额（金币）',
      income DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '发送方实际到手收益（扣除平台分成后）',
      status TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1=已支付解锁 2=已退款/作废',
      create_time INT(10) NOT NULL DEFAULT 0 COMMENT '下单时间（秒）',
      pay_time INT(10) NOT NULL DEFAULT 0 COMMENT '支付完成时间（秒）',
      PRIMARY KEY (id),
      UNIQUE KEY uk_media_unlock_message_user (message_id, user_id),
      KEY idx_media_unlock_user (user_id, create_time),
      KEY idx_media_unlock_author (author_id, create_time),
      KEY idx_media_unlock_order (order_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='图片/视频付费查看交易记录'
  `);
  console.log('已新增表 ' + UNLOCK_TABLE);
};

const down = async () => {
  if (await tableExists(UNLOCK_TABLE)) {
    await sequelize.query('DROP TABLE ' + UNLOCK_TABLE);
    console.log('已删除表 ' + UNLOCK_TABLE);
  }
  const idx = await getIndexes();
  if (idx.has('idx_chat_log_burn')) await sequelize.query('ALTER TABLE ' + TABLE + ' DROP INDEX idx_chat_log_burn');
  const cols = await getColumns();
  for (const [name] of COLUMNS) {
    if (cols.has(name)) await sequelize.query('ALTER TABLE ' + TABLE + ' DROP COLUMN ' + name);
  }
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
