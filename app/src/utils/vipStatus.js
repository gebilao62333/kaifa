// VIP 二元身份判定（前端唯一口径，与后端 utils/vipStatus.js 同规则）：
// vip 开关打开且 vipExpireTime 未过期即为有效 VIP；只看 vip 标志位会把过期 VIP 误判为有效。
export const isVipActive = (profile) => {
  if (!profile) return false
  return Number(profile.vip) === 1 && Number(profile.vipExpireTime) > Math.floor(Date.now() / 1000)
}
