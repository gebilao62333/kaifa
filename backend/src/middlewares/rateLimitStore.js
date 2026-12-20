// 审计 B-19：express-rate-limit 默认的 MemoryStore 只把计数存在单进程内存里，
// 多实例/多副本部署时每个容器各记各的账，全局限流阈值被放大 N 倍，等于没有限流。
// 这里实现共享 Redis store（复用 config/redis.js 的 node-redis v4 连接管理），
// 六个限流器各带独立 key 前缀，跨实例同口径计数。
//
// 失败口径（fail-closed）：Redis 不可用或命令出错时，返回一个必然超限的计数，
// 由 express-rate-limit 统一回 429。不放行、也不静默退回内存计数（多实例下等于没限流），
// 与 adminLoginGuard / tokenRevocation 的保守拒绝口径一致；Redis 恢复后自动回到共享计数。
const { getRedisClient } = require('../config/redis');
const logger = require('../utils/logger');

// 原子 INCR + 首击设过期，返回 [计数, 剩余毫秒]。分两步会有「INCR 后进程崩溃、
// key 永不过期」的窗口，所以生产路径必须走 Lua。
const INCR_WITH_EXPIRE_LUA = `
local v = redis.call('INCR', KEYS[1])
if v == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return {v, redis.call('PTTL', KEYS[1])}
`;

// 告警节流：Redis 抖动期间逐请求刷日志会淹掉真正的错误，同一前缀 60 秒最多一条
const lastWarnAt = new Map();
const warnThrottled = (prefix, err) => {
  const now = Date.now();
  if (now - (lastWarnAt.get(prefix) || 0) < 60000) return;
  lastWarnAt.set(prefix, now);
  logger.warn(`[rate-limit] Redis 不可用，按 fail-closed 口径拒绝（${prefix}）: ${err ? err.message : 'no client'}`);
};

// express-rate-limit v7 store 接口：init(options) 由中间件创建时回传完整配置
const createRedisRateLimitStore = ({ prefix }) => {
  let windowMs = 60000;
  let max = Number.MAX_SAFE_INTEGER;

  const store = {
    // 暴露前缀便于测试核对各限流器 key 空间隔离
    prefix,

    init(options) {
      if (Number.isFinite(options && options.windowMs)) windowMs = options.windowMs;
      const limit = options && (options.max !== undefined ? options.max : options.limit);
      if (Number.isFinite(limit)) max = limit;
    },

    async increment(key) {
      const client = getRedisClient();
      const redisKey = `${prefix}${key}`;
      try {
        if (!client) throw new Error('redis unavailable');
        let totalHits;
        let ttl;
        if (typeof client.eval === 'function') {
          const result = await client.eval(INCR_WITH_EXPIRE_LUA, {
            keys: [redisKey],
            arguments: [String(windowMs)]
          });
          [totalHits, ttl] = result.map(Number);
        } else {
          // mock 模式（USE_MOCK_DB=true）的内存客户端没有 eval：
          // 退化为 INCR + 首击 EXPIRE 两步，仅限本地开发，生产不走这条路
          totalHits = Number(await client.incr(redisKey));
          if (totalHits === 1) await client.expire(redisKey, Math.ceil(windowMs / 1000));
          ttl = Number(await client.pttl(redisKey));
        }
        if (!Number.isFinite(ttl) || ttl < 0) ttl = windowMs;
        return { totalHits, resetTime: new Date(Date.now() + ttl) };
      } catch (err) {
        warnThrottled(prefix, err);
        // fail-closed：计数必然超限，由限流器统一回 429（见文件头说明）
        return { totalHits: max + 1, resetTime: new Date(Date.now() + windowMs) };
      }
    },

    // skipSuccessfulRequests 等场景回退计数用；尽力而为，失败不影响主链路
    async decrement(key) {
      const client = getRedisClient();
      try {
        if (client && typeof client.decr === 'function') await client.decr(`${prefix}${key}`);
      } catch (err) {
        warnThrottled(prefix, err);
      }
    },

    async resetKey(key) {
      const client = getRedisClient();
      try {
        if (client && typeof client.del === 'function') await client.del(`${prefix}${key}`);
      } catch (err) {
        warnThrottled(prefix, err);
      }
    }
  };
  return store;
};

module.exports = { createRedisRateLimitStore, INCR_WITH_EXPIRE_LUA };
