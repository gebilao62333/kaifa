const { getRedisClient } = require('../config/redis');
const logger = require('../utils/logger');

// 邀请码有效期：7 天（秒）。到期后前端倒计时归零自动刷新，或用户手动刷新。
const INVITE_CODE_TTL = 7 * 24 * 3600;
const CODE_LENGTH = 8;
// 反向索引前缀：code → 邀请人 userId，供注册时校验邀请码
const REV_PREFIX = 'invite_code_rev:';

// 同时写入「人 → 码」与「码 → 人」两条索引，TTL 保持一致
async function writeCodePair(redis, userId, code, ttl) {
  await redis.setEx(`invite_code:${userId}`, ttl, code);
  await redis.setEx(`${REV_PREFIX}${code}`, ttl, String(userId));
}

/**
 * 生成 8 位字母数字邀请码（36^8 ≈ 2.8 万亿组合，碰撞概率可忽略）。
 * 全部转大写，便于用户口播/手动输入。
 */
function generateCode() {
  let code = '';
  while (code.length < CODE_LENGTH) {
    code += Math.random().toString(36).slice(2, 10).toUpperCase();
  }
  return code.slice(0, CODE_LENGTH);
}

/**
 * 获取当前用户的有效邀请码。
 * - Redis 中存在未过期码 → 直接返回（附带剩余 TTL 换算的 expiresAt）
 * - 不存在或已过期 → 生成新码并写入 Redis（TTL = INVITE_CODE_TTL）
 * - Redis 不可用 → 回退为基于 userId 的稳定码，保证功能不中断（无真实 TTL）
 *
 * @param {number|string} userId
 * @returns {Promise<{ code: string, expiresAt: number, ttl: number }>}
 */
async function getInviteCode(userId) {
  const redis = getRedisClient();
  const key = `invite_code:${userId}`;

  if (!redis) {
    return fallbackCode(userId);
  }

  try {
    const code = await redis.get(key);
    if (code) {
      const ttl = await redis.ttl(key);
      const remain = ttl > 0 ? ttl : INVITE_CODE_TTL;
      // 反向索引（码 → 邀请人）用于注册时校验邀请码；历史码可能缺失，这里按剩余 TTL 补齐
      const revKey = REV_PREFIX + code;
      if (!(await redis.exists(revKey))) {
        await redis.setEx(revKey, remain, String(userId));
      }
      return { code, expiresAt: Date.now() + remain * 1000, ttl: remain };
    }
    const fresh = generateCode();
    await writeCodePair(redis, userId, fresh, INVITE_CODE_TTL);
    return { code: fresh, expiresAt: Date.now() + INVITE_CODE_TTL * 1000, ttl: INVITE_CODE_TTL };
  } catch (error) {
    logger.error('获取邀请码失败:', error);
    return fallbackCode(userId);
  }
}

/**
 * 强制刷新邀请码：删除旧码、生成新码并写入 Redis。
 *
 * @param {number|string} userId
 * @returns {Promise<{ code: string, expiresAt: number, ttl: number }>}
 */
async function refreshInviteCode(userId) {
  const redis = getRedisClient();
  const key = `invite_code:${userId}`;

  if (!redis) {
    return fallbackCode(userId);
  }

  try {
    const oldCode = await redis.get(key);
    const fresh = generateCode();
    await writeCodePair(redis, userId, fresh, INVITE_CODE_TTL);
    // 旧码立即失效：删掉它的反向索引，避免旧码仍能通过注册校验
    if (oldCode && oldCode !== fresh) {
      await redis.del(REV_PREFIX + oldCode);
    }
    return { code: fresh, expiresAt: Date.now() + INVITE_CODE_TTL * 1000, ttl: INVITE_CODE_TTL };
  } catch (error) {
    logger.error('刷新邀请码失败:', error);
    return fallbackCode(userId);
  }
}

/**
 * 校验注册时提交的邀请码，返回邀请人信息。
 * 反向索引 `invite_code_rev:{CODE}` 在生成/刷新邀请码时写入，TTL 与邀请码一致。
 *
 * @param {string} code
 * @returns {Promise<{ inviterId: number, code: string } | null>} 无效/过期/Redis 不可用时返回 null
 */
async function verifyInviteCode(code) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(normalized)) return null;

  const redis = getRedisClient();
  if (!redis) return null;

  try {
    const inviterId = await redis.get(REV_PREFIX + normalized);
    if (!inviterId) return null;
    return { inviterId: Number(inviterId), code: normalized };
  } catch (error) {
    logger.error('校验邀请码失败:', error);
    return null;
  }
}

// Redis 不可用时的兜底：用 userId 生成稳定码，避免邀请页空白。
// 此路径下 TTL 不生效（无法在 Redis 过期），前端倒计时仍会走完并触发刷新请求。
function fallbackCode(userId) {
  const code = String(userId || '').padStart(CODE_LENGTH, '0').slice(-CODE_LENGTH).toUpperCase();
  return { code, expiresAt: Date.now() + INVITE_CODE_TTL * 1000, ttl: INVITE_CODE_TTL };
}

module.exports = {
  getInviteCode,
  refreshInviteCode,
  verifyInviteCode,
  INVITE_CODE_TTL
};
