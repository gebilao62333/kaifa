const sequelize = require('../config/mysql');

/**
 * 支持同一用户在同一业务类型下申请多个服务：
 * xn_companion_profile 唯一键由 (user_id, service_type) 升级为 (user_id, service_type, game_id) 复合唯一。
 *
 * 场景：用户可以同时是「线上搭子·王者荣耀」和「线上搭子·英雄联盟」的认证搭子，
 * 每条服务档案独立审核/上下架/结算。
 *
 * 幂等：
 * - 表不存在直接跳过；
 * - 已存在 uk_user_service_game 则跳过；
 * - 旧的 uk_user_service_type 复合唯一索引保留与否都可——必须删除，否则同类型不同 gameId 仍会被拦截；
 * - 复合键 (user_id, service_type, game_id) 已存在重复时保留 id 最小的一条（旧索引下不会出现，仅兜底）。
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

  // 兜底去重：同一 (user_id, service_type, game_id) 只保留 id 最小的一条
  await sequelize.query(
    'DELETE t1 FROM ' + table + ' t1 INNER JOIN ' + table + ' t2 ' +
    'ON t1.user_id = t2.user_id AND t1.service_type = t2.service_type AND t1.game_id = t2.game_id AND t1.id > t2.id'
  );

  // 删除旧的 (user_id, service_type) 复合唯一索引
  const [oldIdx] = await sequelize.query(
    'SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    { replacements: [table, 'uk_user_service_type'] }
  );
  if (oldIdx.length) {
    await sequelize.query('ALTER TABLE ' + table + ' DROP INDEX `uk_user_service_type`');
    console.log('已删除旧复合唯一索引 uk_user_service_type');
  }

  // 新增 (user_id, service_type, game_id) 三维度复合唯一索引
  const [newIdx] = await sequelize.query(
    'SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    { replacements: [table, 'uk_user_service_game'] }
  );
  if (!newIdx.length) {
    await sequelize.query(
      'ALTER TABLE ' + table + ' ADD UNIQUE KEY uk_user_service_game (user_id, service_type, game_id)'
    );
    console.log('已为 ' + table + ' 添加三维复合唯一索引 uk_user_service_game');
  } else {
    console.log('uk_user_service_game 已存在，跳过');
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
