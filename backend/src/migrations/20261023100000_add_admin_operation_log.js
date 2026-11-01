/**
 * 新增 xn_admin_operation_log 管理端操作日志表（全局暂停开关等强操作留痕）
 *
 * 背景：后台缺少操作审计表，像「暂停全部业务申请」这类一次影响全量搭子的动作
 * 只能靠应用日志，无法在管理端回溯。改为落库：
 *   - action 动作键（如 companion_global_pause / companion_global_resume）；
 *   - target 业务对象（如 companion）；
 *   - detail 人可读的变更摘要（含影响条数）；
 *   - admin_id/admin_name 操作人，ip 记录来源。
 *
 * 幂等：CREATE TABLE IF NOT EXISTS，重复执行安全。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_admin_operation_log';

const up = async () => {
  console.log('开始执行迁移：创建 ' + TABLE);
  await sequelize.query(
    'CREATE TABLE IF NOT EXISTS ' + TABLE + ' (' +
    'id INT UNSIGNED NOT NULL AUTO_INCREMENT, ' +
    'admin_id INT(10) NOT NULL DEFAULT 0 COMMENT \'操作管理员ID，0=应急令牌\', ' +
    'admin_name VARCHAR(64) NOT NULL DEFAULT \'\' COMMENT \'操作管理员名称\', ' +
    'action VARCHAR(64) NOT NULL COMMENT \'动作键，如 companion_global_pause\', ' +
    'target VARCHAR(64) NOT NULL DEFAULT \'\' COMMENT \'业务对象，如 companion\', ' +
    'detail VARCHAR(500) NOT NULL DEFAULT \'\' COMMENT \'变更摘要\', ' +
    'ip VARCHAR(45) NOT NULL DEFAULT \'\' COMMENT \'来源IP\', ' +
    'create_time INT(10) NOT NULL DEFAULT 0, ' +
    'PRIMARY KEY (id), ' +
    'KEY idx_admin_op_action_time (action, create_time), ' +
    'KEY idx_admin_op_admin_time (admin_id, create_time)' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=\'管理端操作日志\''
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
