/**
 * VIP 权益文案的唯一真源。
 *
 * 背景：用户体系二元化后所有套餐共用同一份权益，但文案此前硬编码在
 * app/src/pages/VipCenter.vue 的 defaultBenefits 里，数据库无对应列——改文案必须改前端代码，
 * 且每个套餐各回退一份，极易与管理端实际配置的套餐走偏。
 *
 * 收口方式：由 getVipPackages 把本列表随套餐一起下发，前端只负责渲染；
 * 改动这里即全站生效，无需发版前端。
 *
 * ⚠️ 维护约定：下列权益都应有服务端强校验，加删文案时请同步核对后端门禁，
 *  否则会出现「页面承诺了、但所有人都能用」的虚假权益。
 *  不要在清单里塞「只有跳转、无真实 VIP 逻辑」的项（如曾经的「专属客服」已移除）。
 */
const VIP_BENEFITS = [
  '专属头像框', // skinCatalog.js 的 vipOnly 装扮，skinService 有 SKIN_VIP_REQUIRED 强校验
  '隐身访问',   // privacyPrefs.js STEALTH_DEFAULTS，controllers/user.js requireVip 强校验
  '优先匹配',   // privacyPrefs.js getPriorityUserIds，controllers/user.js requireVip 强校验
  '装扮商城'    // 同上 vipOnly 装扮入口
];

// 每次返回新数组，防止调用方就地 push 污染全局常量。
const getVipBenefits = () => [...VIP_BENEFITS];

module.exports = { VIP_BENEFITS, getVipBenefits };
