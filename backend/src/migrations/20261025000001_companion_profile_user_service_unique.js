const sequelize = require('../config/mysql');

/**
 * 支持同一用户分别开通「线上搭子 / 线下陪伴」两类业务：
 * xn_companion_profile 唯一键由 user_id 单列改为 (user_id, service_type) 复合唯一。
 *
 * 幂等：
 * - 表不存在直接跳过；
 * - service_type 为 NULL/空串的历史行先归一为 'online'（MySQL 唯一索引中 NULL 互不相等，必须先收敛）；
 * - 复合键存在重复时保留 id 最小的一条（user_id 原本唯一，理论上不会产生重复，仅兜底）；
 * - 已存在 uk_user_service_type 则跳过；user_id 单列唯一索引名不固定，按元数据动态查找后删除。
 */
const up = async () => {
  const table = 'xn_companion_profile';

  const [tables] = await sequelize.query(
    'SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    { replacements: [table] }
  );
  if (!tables[0].c) {
    console.log(table + ' 不存在，跳过');
    return;
  }

  // 历史数据归一：NULL/空 service_type 统一为 online，保证复合唯一索引可用
  await sequelize.query(
    "UPDATE " + table + " SET service_type = 'online' WHERE service_type IS NULL OR service_type = ''"
  );

  // 兜底去重（理论上不存在，因 user_id 原为单列唯一）
  await sequelize.query(
    'DELETE t1 FROM ' + table + ' t1 INNER JOIN ' + table + ' t2 ' +
    'ON t1.user_id = t2.user_id AND t1.service_type = t2.service_type AND t1.id > t2.id'
  );

  // 删除 user_id 单列唯一索引（Sequelize sync 生成的索引名不固定，按元数据查找）
  const [uniqueIndexes] = await sequelize.query(
    'SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS ' +
    'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND NON_UNIQUE = 0 ' +
    'GROUP BY INDEX_NAME HAVING COUNT(*) = 1',
    { replacements: [table, 'user_id'] }
  );
  for (const row of uniqueIndexes) {
    if (row.INDEX_NAME === 'PRIMARY') continue; // 主键不动
    await sequelize.query('ALTER TABLE ' + table + ' DROP INDEX `' + row.INDEX_NAME + '`');
    console.log('已删除单列唯一索引 ' + row.INDEX_NAME);
  }

  const [existing] = await sequelize.query(
    'SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    { replacements: [table, 'uk_user_service_type'] }
  );
  if (!existing.length) {
    await sequelize.query('ALTER TABLE ' + table + ' ADD UNIQUE KEY uk_user_service_type (user_id, service_type)');
    console.log('已为 ' + table + ' 添加复合唯一索引 uk_user_service_type');
  } else {
    console.log('uk_user_service_type 已存在，跳过');
  }

  // 保留 user_id 普通索引：按用户查档案（状态/我的服务/管理端）仍是高频路径
  const [plainIdx] = await sequelize.query(
    'SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    { replacements: [table, 'idx_user_id'] }
  );
  if (!plainIdx.length) {
    await sequelize.query('ALTER TABLE ' + table + ' ADD INDEX idx_user_id (user_id)');
    console.log('已为 ' + table + ' 添加普通索引 idx_user_id');
  }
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
