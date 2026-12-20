// 审计 B-19：共享 Redis 限流 store 的行为口径。
// 要点：① 生产走 Lua 原子「INCR + 首击 PEXPIRE」；② mock 模式退化为两步；
// ③ Redis 不可用/出错 fail-closed——返回必然超限的计数，由限流器统一回 429。
jest.mock('../../../src/config/redis', () => ({ getRedisClient: jest.fn() }));
jest.mock('../../../src/utils/logger', () => ({ warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const { getRedisClient } = require('../../../src/config/redis');
const logger = require('../../../src/utils/logger');
const { createRedisRateLimitStore } = require('../../../src/middlewares/rateLimitStore');

const makeStore = (prefix) => {
  const store = createRedisRateLimitStore({ prefix });
  store.init({ windowMs: 60000, max: 5 });
  return store;
};

describe('Middleware - rateLimitStore (B-19 共享 Redis 计数)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('increment 走 Lua 原子计数，key 带限流器前缀，窗口取自 init', async () => {
    const evalFn = jest.fn().mockResolvedValue([3, 42000]);
    getRedisClient.mockReturnValue({ eval: evalFn });
    const store = makeStore('rl:lua:');

    const res = await store.increment('1.2.3.4');

    expect(evalFn).toHaveBeenCalledWith(expect.stringContaining('INCR'), {
      keys: ['rl:lua:1.2.3.4'],
      arguments: ['60000']
    });
    expect(res.totalHits).toBe(3);
    expect(Math.abs(res.resetTime.getTime() - (Date.now() + 42000))).toBeLessThan(1000);
  });

  it('无 eval 的客户端（mock 模式）退化为 INCR + 首击 EXPIRE，两步只在本地开发走', async () => {
    const incr = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const expire = jest.fn().mockResolvedValue(true);
    const pttl = jest.fn().mockResolvedValue(30000);
    getRedisClient.mockReturnValue({ incr, expire, pttl });
    const store = makeStore('rl:mock:');

    await store.increment('k1');
    expect(expire).toHaveBeenCalledWith('rl:mock:k1', 60);

    const second = await store.increment('k1');
    expect(second.totalHits).toBe(2);
    // 非首击不重复设过期，否则会无限续期、限流失效
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('Redis 不可用时 fail-closed：返回必然超限的计数（429 交由限流器发出）', async () => {
    getRedisClient.mockReturnValue(null);
    const store = makeStore('rl:down:');

    const res = await store.increment('ip');

    expect(res.totalHits).toBeGreaterThan(5); // init 注入的 max=5
    expect(logger.warn).toHaveBeenCalled();
  });

  it('命令执行出错同样 fail-closed，且告警按前缀节流（60 秒内不重复刷日志）', async () => {
    getRedisClient.mockReturnValue({ eval: jest.fn().mockRejectedValue(new Error('boom')) });
    const store = makeStore('rl:err:');

    const res = await store.increment('ip');
    await store.increment('ip');

    expect(res.totalHits).toBeGreaterThan(5);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it('decrement/resetKey 尽力而为：委托 Redis 且异常不外抛', async () => {
    const decr = jest.fn().mockRejectedValue(new Error('x'));
    const del = jest.fn().mockResolvedValue(1);
    getRedisClient.mockReturnValue({ decr, del });
    const store = makeStore('rl:best-effort:');

    await expect(store.decrement('ip')).resolves.toBeUndefined();
    await expect(store.resetKey('ip')).resolves.toBeUndefined();
    expect(decr).toHaveBeenCalledWith('rl:best-effort:ip');
    expect(del).toHaveBeenCalledWith('rl:best-effort:ip');
  });
});
