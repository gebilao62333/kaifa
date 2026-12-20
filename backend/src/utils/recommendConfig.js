/**
 * 运营推荐位配置的解析/归一化（管理端与 C 端共用的唯一真源）。
 *
 * 存储格式（xn_system_settings 四个推荐键）：
 *   [{ "userId": 12, "expireTime": 0 }]
 *   - expireTime = 0 表示长期有效；
 *   - expireTime > 0 为到期秒级时间戳，到期后自动不再下发。
 *
 * 兼容历史格式：纯数字数组 [12, 34] 视为长期有效，避免升级后旧配置失效。
 */
const { getTimestamp } = require('./helper');

const normalizeRecommendEntries = (value, now = getTimestamp()) => {
  let source = value;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch { source = []; }
  }
  if (!Array.isArray(source)) source = [];

  const entries = [];
  const seen = new Set();
  for (const item of source) {
    let userId = 0;
    let expireTime = 0;
    if (typeof item === 'number' || typeof item === 'string') {
      userId = Number(item);
    } else if (item && typeof item === 'object') {
      userId = Number(item.userId);
      expireTime = Number(item.expireTime) || 0;
    }
    if (!Number.isInteger(userId) || userId <= 0 || seen.has(userId)) continue;
    // 已过期的运营推荐位不再返回，管理员与 C 端口径一致
    if (expireTime > 0 && expireTime <= now) continue;
    seen.add(userId);
    entries.push({ userId, expireTime: Math.max(0, Math.floor(expireTime)) });
  }
  return entries;
};

/**
 * 管理端保存入参 → 存储格式。
 * 支持 { userId, durationHours }（保存时按当前时间换算到期时间）与 { userId, expireTime }。
 * 时长上限 1 年，防止误填产生超长展示。
 */
const buildRecommendEntries = (list, now = getTimestamp()) => {
  const maxSeconds = 365 * 24 * 60 * 60;
  const entries = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    let userId = 0;
    let expireTime = 0;
    if (typeof item === 'number' || typeof item === 'string') {
      userId = Number(item);
    } else if (item && typeof item === 'object') {
      userId = Number(item.userId);
      const hasDuration = item.durationHours !== undefined && item.durationHours !== null && item.durationHours !== '';
      if (hasDuration) {
        const hours = Number(item.durationHours);
        expireTime = hours > 0 ? now + Math.min(Math.floor(hours * 3600), maxSeconds) : 0;
      } else {
        expireTime = Number(item.expireTime) || 0;
      }
    }
    if (!Number.isInteger(userId) || userId <= 0 || seen.has(userId)) continue;
    seen.add(userId);
    entries.push({ userId, expireTime: Math.max(0, Math.floor(expireTime)) });
  }
  return entries;
};

module.exports = {
  normalizeRecommendEntries,
  buildRecommendEntries
};
