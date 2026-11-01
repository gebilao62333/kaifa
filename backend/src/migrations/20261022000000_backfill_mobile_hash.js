/**
 * 补回历史缺失的手机号盲索引（B-7 回归修复）
 *
 * 背景：`20261020000003_encrypt_mobile.js` 建好了 `xn_user.mobile_hash` 列并回填，
 * 但 Sequelize 模型一直没把 `mobile_hash` 声明为属性，`Model.create/update` 会静默丢弃
 * 未定义属性（v6 `set` 里 `!_isAttribute(key)` 直接 return），而 `where: { mobile_hash }`
 * 仍按同名列拼 SQL。于是该迁移之后新建的账号 hash 全为 NULL：
 *   - 短信登录按 hash 查不到人，每次登录都新建一个账号（线上已实证）；
 *   - 注册“手机号已注册”查重失效；
 *   - 新用户手机号 + 密码登录失败。
 *
 * 本迁移只处理 `mobile_hash IS NULL OR mobile_hash = ''` 的行：
 *   - 空号跳过；
 *   - 密文解不开（缺钥/换钥）跳过并告警，等运维修钥后重跑；
 *   - 撞唯一索引（同号多账号）只告警不覆盖，留给人工合并；
 *   - 重复执行安全（第二次没有待回填行）。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const sequelize = require('../config/mysql');
const pii = require('../utils/pii');
const { hashMobile, normalize } = require('../utils/mobile');

const TABLE = 'xn_user';
const BATCH = 200;

const columnExists = async (column) => {
  const [rows] = await sequelize.query(
    'SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS ' +
    'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    { replacements: [TABLE, column] }
  );
  return rows.length > 0;
};

const countPending = async () => {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) AS c FROM `' + TABLE + '` WHERE mobile IS NOT NULL AND mobile != \'\' ' +
    'AND (mobile_hash IS NULL OR mobile_hash = \'\')'
  );
  return Number(rows[0] && rows[0].c) || 0;
};

const up = async () => {
  const stats = { updated: 0, skipped: 0, duplicates: 0, remaining: null };
  console.log('开始执行迁移：回填 xn_user.mobile_hash（B-7 回归修复）');

  if (!(await columnExists('mobile_hash'))) {
    console.warn(TABLE + '.mobile_hash 不存在，跳过（请先执行 20261020000003_encrypt_mobile）');
    return stats;
  }

  let lastId = 0;
  for (;;) {
    const [rows] = await sequelize.query(
      'SELECT id, mobile FROM `' + TABLE + '` WHERE id > ? AND mobile IS NOT NULL AND mobile != \'\' ' +
      'AND (mobile_hash IS NULL OR mobile_hash = \'\') ORDER BY id ASC LIMIT ' + BATCH,
      { replacements: [lastId] }
    );
    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      lastId = Number(row.id);
      const raw = row.mobile;
      const plain = pii.looksEncrypted(raw) ? pii.decryptField(raw) : String(raw || '');
      if (!plain) {
        console.warn('[B-7] id=' + row.id + ' 手机号无法解密，跳过（请检查 PII_ENCRYPTION_KEY）');
        stats.skipped += 1;
        continue;
      }

      const hash = hashMobile(normalize(plain));
      if (!hash) {
        stats.skipped += 1;
        continue;
      }

      try {
        await sequelize.query(
          'UPDATE `' + TABLE + '` SET mobile_hash = ? WHERE id = ? AND (mobile_hash IS NULL OR mobile_hash = \'\')',
          { replacements: [hash, row.id] }
        );
        stats.updated += 1;
      } catch (error) {
        if (/duplicate|ER_DUP_ENTRY/i.test(error.message || '')) {
          stats.duplicates += 1;
          console.warn('[B-7] id=' + row.id + ' 手机号已被另一账号占用（重复号），保持 NULL 待人工合并');
        } else {
          stats.skipped += 1;
          console.error('[B-7] id=' + row.id + ' 回填失败: ' + error.message);
        }
      }
    }
  }

  stats.remaining = await countPending();
  console.log(
    '手机号盲索引回填完成：更新 ' + stats.updated + ' 行，跳过 ' + stats.skipped +
    ' 行，重复号 ' + stats.duplicates + ' 行，待人工处理 ' + stats.remaining + ' 行'
  );
  return stats;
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
