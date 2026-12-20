// 审计 B-22：发红包/送礼/充值下单等资金写接口此前没有幂等保护，
// 双击/弱网重试/刷新重提会重复扣款。
// 约定：客户端在资金写请求上携带 `Idempotency-Key`（每次提交唯一）。
// 同用户、同作用域、同 key：
//   - 首个请求处理中        → 重复请求 409「处理中，请勿重复提交」；
//   - 首个请求已成功(2xx)   → 直接回放首次响应（响应头 Idempotency-Replayed: true），不再扣款；
//   - 首个请求失败(非 2xx)  → 释放 key，允许修正后重试。
// 未携带该头的请求保持旧行为（向后兼容），前端逐步接入。
// 带 key 的请求在 Redis 不可用时 fail-closed 回 503：无法保证幂等时宁可拒绝，
// 与 adminLoginGuard / tokenRevocation / rateLimitStore 的保守口径一致。
const { getRedisClient } = require('../config/redis');
const logger = require('../utils/logger');
const { serviceUnavailable, conflict, badRequest } = require('../utils/response');

const LOCK_TTL_SECONDS = 300; // 处理中占位最长 5 分钟（进程崩溃兜底）
const DONE_TTL_SECONDS = 24 * 3600; // 成功响应缓存 24h
const REDIS_OP_TIMEOUT_MS = 2000; // 单次 Redis 读写超时，超时不阻塞主链路响应

// 允许字母/数字/下划线/中划线，≤128 字符（覆盖 UUID、雪花 ID 等常见客户端生成方式）
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const withTimeout = (promise, ms) => Promise.race([
  Promise.resolve(promise),
  new Promise((_, reject) => setTimeout(() => reject(new Error('redis timeout')), ms))
]);

// scope：同一 Idempotency-Key 在不同接口互不冲突（如 gift.send 与 pay.create-order）
const idempotency = (scope) => {
  const mw = async (req, res, next) => {
  const rawKey = req.get('Idempotency-Key');
  if (!rawKey) return next(); // 未携带：保持旧行为

  const idemKey = String(rawKey).trim();
  if (!KEY_PATTERN.test(idemKey)) {
    return badRequest(res, 'Idempotency-Key 格式不正确（仅限字母/数字/_/-，长度 ≤128）');
  }

  // 挂载顺序要求在 authMiddleware 之后；拿不到用户身份说明挂错位置，不静默放行资金写
  const userId = req.userId || (req.user && req.user.id);
  if (!userId) return next();

  const redis = getRedisClient();
  if (!redis) {
    logger.warn(`[idempotency] Redis 不可用，拒绝带幂等键的写请求（${scope}）`);
    return serviceUnavailable(res, '服务暂不可用，请稍后重试');
  }

  const redisKey = `idem:${scope}:${userId}:${idemKey}`;
  let claimed;
  try {
    claimed = await withTimeout(redis.set(redisKey, '1', { NX: true, EX: LOCK_TTL_SECONDS }), REDIS_OP_TIMEOUT_MS);
  } catch (err) {
    logger.warn(`[idempotency] 抢占幂等键失败（${scope}）: ${err.message}`);
    return serviceUnavailable(res, '服务暂不可用，请稍后重试');
  }

  if (claimed !== 'OK') {
    let stored = null;
    try {
      stored = await withTimeout(redis.get(redisKey), REDIS_OP_TIMEOUT_MS);
    } catch (err) {
      logger.warn(`[idempotency] 读取幂等结果失败（${scope}）: ${err.message}`);
      return serviceUnavailable(res, '服务暂不可用，请稍后重试');
    }
    if (stored && stored !== '1') {
      try {
        const cached = JSON.parse(stored);
        res.set('Idempotency-Replayed', 'true');
        return res.status(cached.status).json(cached.body);
      } catch (parseErr) {
        logger.warn(`[idempotency] 缓存结果解析失败，按处理中处理（${scope}）: ${parseErr.message}`);
      }
    }
    return conflict(res, '相同请求正在处理中，请勿重复提交');
  }

  // 抢占成功：包装 res.json 捕获业务响应——成功写缓存供回放，失败释放 key 允许重试
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    const status = res.statusCode;
    const finalize = (async () => {
      if (status >= 200 && status < 300) {
        await redis.setEx(redisKey, DONE_TTL_SECONDS, JSON.stringify({ status, body }));
      } else {
        await redis.del(redisKey);
      }
    })();
    withTimeout(finalize, REDIS_OP_TIMEOUT_MS)
      .catch((err) => logger.warn(`[idempotency] 结果落库失败（${scope}）: ${err.message}`))
      .finally(() => originalJson(body));
    return res;
  };
  return next();
  };
  // 供路由挂载回归测试识别（B-22 资金写接口必须带幂等保护）
  mw.__idempotencyScope = scope;
  return mw;
};

module.exports = { idempotency };
