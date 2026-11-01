/**
 * 【已废弃】等级经验链路迁移
 *
 * 用户体系已二元化（普通用户 / VIP），成长等级（lv/exp/签到/经验回填）整体移除：
 *   - 本迁移原先补的 exp / last_check_in_time / level_backfill_time 三列，
 *     由 20261026000001_simplify_vip_and_drop_level 统一删除；
 *   - 历史经验回填依赖的 levelService 已随等级体系一并删除。
 *
 * 保留本文件仅为维持迁移链顺序与历史可追溯，up 为空操作（幂等）。
 */

const up = async () => {
  console.log('等级经验链路已被用户体系二元化取代，本迁移为空操作');
};

const down = async () => {};

module.exports = { up, down };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('迁移失败:', error);
      process.exit(1);
    });
}
