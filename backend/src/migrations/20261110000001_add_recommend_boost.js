/**
 * 新增 xn_recommend_boost 推荐热门（上热门）购买记录表
 *
 * 背景：C 端「推荐热门」按场景（首页/交友/线下/线上）购买 1~12 小时置顶展示，
 * 需要记录每次扣金币的金额与生效期，供列表置顶判断与对账。
 *
 * 幂等：CREATE TABLE IF NOT EXISTS，重复执行安全。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_recommend_boost';

const up = async () => {
  console.log('开始执行迁移：创建 ' + TABLE);
  await sequelize.query(
    'CREATE TABLE IF NOT EXISTS ' + TABLE + ' (' +
    'id INT UNSIGNED NOT NULL AUTO_INCREMENT, ' +
    'user_id BIGINT NOT NULL COMMENT \'购买用户ID\', ' +
    'scene VARCHAR(16) NOT NULL COMMENT \'推荐场景 recommend/friend/offline/online\', ' +
    'hours TINYINT NOT NULL DEFAULT 1 COMMENT \'购买时长（小时）\', ' +
    'coins DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT \'本次扣减金币（每小时单价×小时数）\', ' +
    'order_no VARCHAR(32) NOT NULL COMMENT \'订单号\', ' +
    'start_time INT(10) NOT NULL DEFAULT 0, ' +
    'expire_time INT(10) NOT NULL DEFAULT 0, ' +
    'status TINYINT(1) NOT NULL DEFAULT 1 COMMENT \'1=有效 0=失效\', ' +
    'create_time INT(10) NOT NULL DEFAULT 0, ' +
    'PRIMARY KEY (id), ' +
    'UNIQUE KEY uk_recommend_boost_order_no (order_no), ' +
    'KEY idx_recommend_boost_scene_expire (scene, expire_time), ' +
    'KEY idx_recommend_boost_user_time (user_id, create_time)' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT=\'推荐热门（上热门）购买记录\''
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
