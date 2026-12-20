/**
 * xn_game 增加 service_type（服务分类：线上 / 线下）
 *
 * 背景：管理端「服务分类」新增的服务要能出现在 C 端「选择游戏」里，并按线上/线下
 * 分别展示；此前 xn_game 没有分类字段，管理端列表的「线上/线下」筛选也因此失效。
 *
 * 幂等：
 * - 加列前查 INFORMATION_SCHEMA.COLUMNS，已存在即跳过；
 * - 回填只针对 service_type 仍为默认值 'online' 的历史线下服务，重复执行结果一致。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');

const TABLE = 'xn_game';
const COLUMN = 'service_type';

// 历史线下服务：后端 OFFLINE_SERVICES 目录（逛街购物/看电影/…）与 C 端原有线下常量
// （狼人杀/剧本杀/棋牌/桌游/密室逃脱/真人CS）在 xn_game 里的记录，统一归到线下分类
const OFFLINE_GAME_NAMES = [
  '逛街购物', '看电影', '美食探店', '运动健身', '羽毛球', '跑步陪练', '篮球',
  '狼人杀', '剧本杀', '棋牌', '桌游', '密室逃脱', '真人CS'
];

const up = async () => {
  console.log('开始执行迁移：' + TABLE + ' 增加 ' + COLUMN);
  const [columns] = await sequelize.query(
    'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS ' +
    'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    { replacements: [TABLE, COLUMN] }
  );
  if (columns.length === 0) {
    await sequelize.query(
      'ALTER TABLE ' + TABLE + ' ADD COLUMN ' + COLUMN + " VARCHAR(16) NOT NULL DEFAULT 'online' " +
      "COMMENT '服务分类 online/offline' AFTER name"
    );
    console.log('已添加 ' + TABLE + '.' + COLUMN);
  } else {
    console.log(TABLE + '.' + COLUMN + ' 已存在，跳过加列');
  }

  const [result] = await sequelize.query(
    'UPDATE ' + TABLE + " SET " + COLUMN + " = 'offline' " +
    "WHERE " + COLUMN + " = 'online' AND name IN (:names)",
    { replacements: { names: OFFLINE_GAME_NAMES } }
  );
  const affected = result && result.affectedRows !== undefined ? result.affectedRows : 0;
  console.log('历史线下服务回填完成，影响行数：' + affected);
};

const down = async () => {
  const [columns] = await sequelize.query(
    'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS ' +
    'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    { replacements: [TABLE, COLUMN] }
  );
  if (columns.length > 0) {
    await sequelize.query('ALTER TABLE ' + TABLE + ' DROP COLUMN ' + COLUMN);
    console.log('已删除 ' + TABLE + '.' + COLUMN);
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
