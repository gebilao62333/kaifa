// 审计 B-22：资金写接口的 Idempotency-Key 幂等中间件。
// 要点：无 key 放行；Redis 不可用 fail-closed 503；首个请求处理中 → 409；
// 成功后重复提交回放首次响应（不再扣款）；失败（非 2xx）释放 key 允许重试。
jest.mock('../../../src/config/redis', () => ({ getRedisClient: jest.fn() }));
jest.mock('../../../src/utils/logger', () => ({ warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const { getRedisClient } = require('../../../src/config/redis');
const { idempotency } = require('../../../src/middlewares/idempotency');

const mkReq = (key, userId = 7) => ({
  get: (h) => (h === 'Idempotency-Key' ? key : undefined),
  userId
});

const mkRes = () => {
  const res = {};
  res.statusCode = 200;
  res.status = jest.fn((c) => { res.statusCode = c; return res; });
  res.json = jest.fn(() => res);
  res.set = jest.fn(() => res);
  res.setHeader = jest.fn(() => res);
  return res;
};

const flushAsync = async () => {
  for (let i = 0; i < 5; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setImmediate(resolve));
  }
};

describe('Middleware - idempotency (B-22)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('未携带 Idempotency-Key 时保持旧行为直接放行', async () => {
    const next = jest.fn();
    await idempotency('gift.send')(mkReq(undefined), mkRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(getRedisClient).not.toHaveBeenCalled();
  });

  it('Idempotency-Key 非法（超长/含特殊字符）返回 400', async () => {
    const next = jest.fn();
    const res = mkRes();
    await idempotency('gift.send')(mkReq('bad key with spaces'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it('Redis 不可用时 fail-closed 回 503（带 key 的资金写不能失去幂等保护）', async () => {
    getRedisClient.mockReturnValue(null);
    const next = jest.fn();
    const res = mkRes();
    await idempotency('gift.send')(mkReq('uuid-1'), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
  });

  it('首个请求抢占成功 → 放行；2xx 响应写缓存供回放', async () => {
    const redis = {
      set: jest.fn().mockResolvedValue('OK'),
      setEx: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1)
    };
    getRedisClient.mockReturnValue(redis);
    const req = mkReq('uuid-2');
    const res = mkRes();
    const next = jest.fn();

    await idempotency('gift.send')(req, res, next);

    expect(redis.set).toHaveBeenCalledWith('idem:gift.send:7:uuid-2', '1', { NX: true, EX: 300 });
    expect(next).toHaveBeenCalledTimes(1);

    // 模拟业务处理器成功返回
    res.json({ code: 0, data: { packetNo: 'P1' } });
    await flushAsync();

    expect(redis.setEx).toHaveBeenCalledWith(
      'idem:gift.send:7:uuid-2',
      24 * 3600,
      JSON.stringify({ status: 200, body: { code: 0, data: { packetNo: 'P1' } } })
    );
    expect(redis.del).not.toHaveBeenCalled();
  });

  it('首个请求失败后（非 2xx）释放 key，允许修正重试', async () => {
    const redis = {
      set: jest.fn().mockResolvedValue('OK'),
      setEx: jest.fn(),
      del: jest.fn().mockResolvedValue(1)
    };
    getRedisClient.mockReturnValue(redis);
    const res = mkRes();
    await idempotency('gift.send')(mkReq('uuid-3'), res, jest.fn());

    res.status(422);
    res.json({ code: 422, message: '余额不足' });
    await flushAsync();

    expect(redis.del).toHaveBeenCalledWith('idem:gift.send:7:uuid-3');
    expect(redis.setEx).not.toHaveBeenCalled();
  });

  it('重复提交：首个请求已成功 → 回放首次响应且不再进入处理器', async () => {
    const cached = { status: 200, body: { code: 0, data: { packetNo: 'P1' } } };
    const redis = {
      set: jest.fn().mockResolvedValue(null), // NX 抢占失败：key 已存在
      get: jest.fn().mockResolvedValue(JSON.stringify(cached))
    };
    getRedisClient.mockReturnValue(redis);
    const next = jest.fn();
    const res = mkRes();

    await idempotency('redpacket.send')(mkReq('uuid-4'), res, next);

    expect(next).not.toHaveBeenCalled(); // 不重复扣款
    expect(res.set).toHaveBeenCalledWith('Idempotency-Replayed', 'true');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(cached.body);
  });

  it('重复提交：首个请求仍在处理中 → 409', async () => {
    const redis = {
      set: jest.fn().mockResolvedValue(null),
      get: jest.fn().mockResolvedValue('1') // 占位锁未落结果
    };
    getRedisClient.mockReturnValue(redis);
    const next = jest.fn();
    const res = mkRes();

    await idempotency('pay.create-order')(mkReq('uuid-5'), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ code: 409, message: '相同请求正在处理中，请勿重复提交' });
  });

  it('同 key 在不同作用域互不冲突（redisKey 含 scope）', async () => {
    const redis = { set: jest.fn().mockResolvedValue('OK'), setEx: jest.fn(), del: jest.fn() };
    getRedisClient.mockReturnValue(redis);
    const next = jest.fn();

    await idempotency('gift.send')(mkReq('same-key'), mkRes(), next);
    await idempotency('redpacket.send')(mkReq('same-key'), mkRes(), next);

    expect(redis.set.mock.calls[0][0]).toBe('idem:gift.send:7:same-key');
    expect(redis.set.mock.calls[1][0]).toBe('idem:redpacket.send:7:same-key');
    expect(next).toHaveBeenCalledTimes(2);
  });
});
