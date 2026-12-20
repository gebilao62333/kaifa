/**
 * 数据库迁移执行器
 * - 被 require 时仅导出 runMigrations() 函数，不会退出进程（供 server.js 启动时调用）
 * - 以主模块方式运行（node runMigrations.js）时才执行并退出，便于 CI / 手动迁移
 *
 * 所有迁移均幂等：重复执行安全（字段存在则跳过、数据转换仅针对 NULL/空值）。
 *
 * 接线范围（2026-10-21）：全部迁移均已接线，其中 2 个「宽列迁移」会触发表重建，
 * 用 AUTO_MIGRATE_WIDEN_COLUMNS 单独控制：
 *   - 未设置：非生产（development/test/staging）执行、production 跳过；
 *   - true/1/yes/on：任何环境都执行；
 *   - false/0/no/off：任何环境都跳过。
 * 生产跳过时必须在上线窗口手工执行这两个迁移（部署文档有命令），否则 PII 密文会写进旧列宽。
 */
// 本文件既被 server.js require（此时 dotenv 已加载），也支持 npm run migrate 手动单独执行。
// 单独执行时无人预先加载 .env，必须在此显式加载，否则会回落到默认的 127.0.0.1:3306。
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const WIDEN_FLAG = 'AUTO_MIGRATE_WIDEN_COLUMNS';

// 宽列迁移开关：显式值优先；未设置时按环境取默认（生产默认跳过，避免启动时重建大表）
const shouldRunWidenColumns = () => {
  const raw = String(process.env[WIDEN_FLAG] === undefined || process.env[WIDEN_FLAG] === null ? '' : process.env[WIDEN_FLAG]).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(raw)) return true;
  if (['false', '0', 'no', 'off'].includes(raw)) return false;
  return process.env.NODE_ENV !== 'production';
};

const runMigrations = async () => {
  console.log('========== 开始执行数据库迁移 ==========');

  const { up: currencyUp, convertData } = require('./20240101000000_add_currency_column');
  const { up: virtualUserUp } = require('./20260824000000_add_virtual_user_online_columns');
  const { up: postTagAlbumUp } = require('./20261001000000_add_post_tag_album_fields');
  const { up: interactionFixUp } = require('./20261001000001_add_interaction_fix_columns');
  const { up: dropLegacyTablesUp } = require('./20261001000002_drop_legacy_tables');
  const { up: redPacketUniqueUp } = require('./20261003000001_add_red_packet_log_unique');
  const { up: widenUserIdIpUp } = require('./20261003000002_widen_user_id_and_ip');
  const { up: cardKeyUp } = require('./20261003000003_add_card_key');
  const { up: userExpUp } = require('./20261004000001_add_user_exp_and_backfill');
  const { up: widenPiiColumnsUp } = require('./20261004000002_widen_pii_columns');
  const { up: chatExpireUp } = require('./20261017000000_add_chat_log_expire_at');
  const { up: chatDestroyUp } = require('./20261017000001_add_chat_log_read_destroy');
  const { up: noticeUp } = require('./20261020000000_add_notice');
  const { up: encryptCardPwdUp } = require('./20261020000001_encrypt_card_password');
  const { up: backfillRealNameUp } = require('./20261020000002_backfill_real_name_encryption');
  const { up: encryptMobileUp } = require('./20261020000003_encrypt_mobile');
  const { up: companionApplyFieldsUp } = require('./20261021120000_add_companion_apply_fields');
  const { up: backfillMobileHashUp } = require('./20261022000000_backfill_mobile_hash');
  const { up: adminOperationLogUp } = require('./20261023100000_add_admin_operation_log');
  const { up: companionUserServiceUniqueUp } = require('./20261025000001_companion_profile_user_service_unique');
  const { up: companionUserServiceGameUniqueUp } = require('./20261025000002_companion_profile_user_service_game_unique');
  const { up: widenPostPrivatePasswordUp } = require('./20261025000003_widen_post_private_password');
  const { up: simplifyVipDropLevelUp } = require('./20261026000001_simplify_vip_and_drop_level');
  const { up: reserveOfflineLocationUp } = require('./20261026000002_add_reserve_offline_location');
  const { up: chatMediaBurnPaidUp } = require('./20261027000001_add_chat_media_burn_paid');
  const { up: vipPackageDescriptionUp } = require('./20261028000001_add_vip_package_description');
  const { up: walletLogUp } = require('./20261028000002_add_wallet_log');
  const { up: albumNameUp } = require('./20261030000001_add_album_photo_album_name');
  const { up: demandDurationUp } = require('./20261030000002_widen_demand_duration_decimal');
  const { up: demandDurationPrecisionUp } = require('./20261030000003_widen_demand_duration_precision');
  const { up: demandEndDateUp } = require('./20261030000004_add_demand_end_date');
  const { up: cardRedemptionLogUp } = require('./20261106000001_add_card_redemption_log');
  const { up: gameOrderRejectReasonUp } = require('./20261106000002_add_game_order_reject_reason');
  const { up: recommendBoostUp } = require('./20261110000001_add_recommend_boost');
  const { up: gameServiceTypeUp } = require('./20261111000001_add_game_service_type');

  let step = 0;
  const runStep = async (label, fn) => {
    step += 1;
    console.log('\n' + step + '. ' + label + '...');
    await fn();
  };

  const widenEnabled = shouldRunWidenColumns();
  const skipWiden = (label) => {
    console.log('\n[跳过] ' + label + '：当前环境未开启 ' + WIDEN_FLAG + '（生产默认跳过，需维护窗口手工执行）');
  };

  await runStep('添加货币单位字段', currencyUp);
  await runStep('转换历史数据', convertData);
  await runStep('补充虚拟人随机在线调度字段', virtualUserUp);
  await runStep('补充转发帖/标签分类/相册点赞字段', postTagAlbumUp);
  await runStep('补充交互修复字段（预约/陪玩师资料/实名/申诉/访问与偏好表）', interactionFixUp);
  await runStep('删除历史遗留无用表（xn_income_record / xn_expense_record / xn_album）', dropLegacyTablesUp);
  await runStep('补红包领取唯一约束（防并发重复领取）', redPacketUniqueUp);

  // 宽列迁移 1/2：user_id/target_user_id INT → BIGINT、ip VARCHAR(15) → VARCHAR(45)
  if (widenEnabled) {
    await runStep('放宽 user_id/ip 列类型（结构漂移修正）', widenUserIdIpUp);
  } else {
    skipWiden('放宽 user_id/ip 列类型（结构漂移修正）');
  }

  await runStep('补密卡 25 位充值密钥字段（xn_card.card_key）', cardKeyUp);
  await runStep('补用户经验/签到字段并按历史行为回填等级', userExpUp);

  // 宽列迁移 2/2：实名字段列宽（必须在 PII 加密回填/手机号加密之前完成）
  if (widenEnabled) {
    await runStep('放宽实名字段列宽（PII 加密前置条件）', widenPiiColumnsUp);
  } else {
    skipWiden('放宽实名字段列宽（PII 加密前置条件）');
  }

  await runStep('补聊天时间自动撤回到期字段（xn_chat_log.expire_at）', chatExpireUp);
  await runStep('补聊天已读自动销毁字段（xn_chat_log.read_at/destroy_at/destroyed_at）', chatDestroyUp);
  await runStep('新增平台公告表（xn_notice，B-3）', noticeUp);
  await runStep('卡密密码宽列并加密存量（xn_card.card_password，B-10）', encryptCardPwdUp);
  await runStep('存量实名信息加密回填（xn_user.real_name/id_card/正反面照，B-8）', backfillRealNameUp);
  await runStep('手机号加密 + 盲索引（xn_user.mobile/mobile_hash，B-7）', encryptMobileUp);
  await runStep('补充陪玩师入驻资料字段（xn_companion_profile.city/skill_level/zone/position/play_type，P1-9）', companionApplyFieldsUp);
  await runStep('回填 xn_user.mobile_hash（B-7 回归修复）', backfillMobileHashUp);
  await runStep('新增管理端操作日志表（xn_admin_operation_log）', adminOperationLogUp);
  await runStep('搭子档案唯一键改为 (user_id, service_type)（支持线上/线下双业务）', companionUserServiceUniqueUp);
  await runStep('搭子档案唯一键升级为 (user_id, service_type, game_id)（支持同类型多服务）', companionUserServiceGameUniqueUp);
  await runStep('放宽私密帖密码列宽（VARCHAR(32) → VARCHAR(255)，适配 bcrypt 60 字符哈希）', widenPostPrivatePasswordUp);
  await runStep('用户体系二元化：删除 VIP 多级与成长等级历史列', simplifyVipDropLevelUp);
  await runStep('预约表补线下服务地址字段（xn_reserve.offline_location）', reserveOfflineLocationUp);
  await runStep('补图片/视频媒体发送字段与付费查看交易表（xn_chat_log.burn_after_read/pay_price/file_size/media_meta、xn_media_unlock）', chatMediaBurnPaidUp);
  await runStep('补 VIP 套餐描述字段（xn_vip_package.description）', vipPackageDescriptionUp);
  await runStep('新增钱包资金流水表（xn_wallet_log，提现扣款/退款账本，T-3 对账依据）', walletLogUp);
  await runStep('补相册分组名字段（xn_album_photo.album_name）', albumNameUp);
  await runStep('需求时长列放宽为 DECIMAL(4,1)（支持 0.5 小时粒度，xn_demand.duration）', demandDurationUp);
  await runStep('需求时长列精度放宽为 DECIMAL(5,2)（支持分钟级时长，xn_demand.duration）', demandDurationPrecisionUp);
  await runStep('需求表新增结束日期（跨天单，xn_demand.end_date）', demandEndDateUp);
  await runStep('新增卡密核销流水表（xn_card_redemption_log，B-18）', cardRedemptionLogUp);
  await runStep('陪玩订单新增拒单原因（xn_game_order.reject_reason，§8.8-③）', gameOrderRejectReasonUp);
  await runStep('新增推荐热门购买记录表（xn_recommend_boost）', recommendBoostUp);
  await runStep('服务分类补线上/线下字段（xn_game.service_type）', gameServiceTypeUp);

  console.log('\n========== 数据库迁移完成 ==========');
};

module.exports = { runMigrations, shouldRunWidenColumns };

// 仅当作为独立脚本运行时才自动执行并决定退出码
if (require.main === module) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('\n========== 数据库迁移失败 ==========');
      console.error(error);
      process.exit(1);
    });
}
