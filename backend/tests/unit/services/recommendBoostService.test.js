/**
 * 推荐热门（上热门）资金链路单测
 * 覆盖：单价解析/兜底、4 场景 × 12 档计价、条件扣款 + 落单、
 *      同场景顺延、余额不足回滚不落单、非法参数拒绝、活跃用户去重。
 */
jest.mock('../../../src/models', () => ({
  User: { findByPk: jest.fn(), update: jest.fn() },
  SystemSettings: { findOne: jest.fn() },
  RecommendBoost: { findAll: jest.fn(), findOne: jest.fn(), create: jest.fn() }
}));
jest.mock('../../../src/utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../../../src/config/mysql', () => ({
  transaction: jest.fn(),
  literal: (text) => ({ literal: text })
}));

const recommendBoostService = require('../../../src/services/recommendBoostService');
const { User, SystemSettings, RecommendBoost } = require('../../../src/models');
const sequelize = require('../../../src/config/mysql');

const nowSec = () => Math.floor(Date.now() / 1000);

const mockTransaction = () => {
  const tx = { commit: jest.fn(), rollback: jest.fn(), finished: false };
  sequelize.transaction.mockResolvedValue(tx);
  return tx;
};

const setPrices = (prices) => {
  SystemSettings.findOne.mockResolvedValue({ key: 'recommend_boost_hour_prices', value: JSON.stringify(prices) });
};

describe('Service - recommendBoostService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    SystemSettings.findOne.mockResolvedValue(null);
    RecommendBoost.findAll.mockResolvedValue([]);
    RecommendBoost.findOne.mockResolvedValue(null);
    RecommendBoost.create.mockResolvedValue({ id: 9 });
    User.findByPk.mockResolvedValue({ id: 2, money: '88.50' });
    User.update.mockResolvedValue([1]);
  });

  it('单价归一化：默认值、JSON 字符串、非法值回落', () => {
    expect(recommendBoostService.normalizeHourPrices(null)).toEqual({
      recommend: 10, friend: 8, offline: 10, online: 6
    });
    expect(recommendBoostService.normalizeHourPrices('{"recommend":20,"friend":"5"}')).toEqual({
      recommend: 20, friend: 5, offline: 10, online: 6
    });
    expect(recommendBoostService.normalizeHourPrices({ recommend: -1, friend: 0, offline: 'x' })).toEqual({
      recommend: 10, friend: 8, offline: 10, online: 6
    });
  });

  it('options：4 个场景 × 12 档，按每小时单价计价并返回余额与进行中记录', async () => {
    setPrices({ recommend: 20, friend: 5, offline: 10, online: 6 });
    RecommendBoost.findAll.mockResolvedValue([
      { id: 3, scene: 'recommend', hours: 2, coins: '40.00', start_time: nowSec() - 60, expire_time: nowSec() + 3600 }
    ]);

    const result = await recommendBoostService.getBoostOptions(2);

    expect(result.scenes).toHaveLength(4);
    const recommend = result.scenes.find(item => item.scene === 'recommend');
    expect(recommend.perHourCoins).toBe(20);
    expect(recommend.durations).toHaveLength(12);
    expect(recommend.durations[0]).toEqual({ hours: 1, coins: 20 });
    expect(recommend.durations[11]).toEqual({ hours: 12, coins: 240 });
    expect(result.balance).toBe(88.5);
    expect(result.currencyUnit).toBe('金币');
    expect(result.activeBoosts[0].sceneLabel).toBe('首页推荐');
    expect(result.activeBoosts[0].remainSeconds).toBeGreaterThan(0);
  });

  it('购买成功：条件扣款 + 写生效记录，总价由服务端单价计算', async () => {
    const tx = mockTransaction();
    setPrices({ recommend: 10, friend: 8, offline: 10, online: 6 });

    const before = nowSec();
    const result = await recommendBoostService.createBoost(2, { scene: 'recommend', hours: 3 });

    // 条件扣款：where 带 money >= 总价，避免并发超扣
    const [values, options] = User.update.mock.calls[0];
    expect(values.money).toEqual({ literal: 'money - 30' });
    expect(options.where.id).toBe(2);
    expect(options.where.money).toBeDefined();
    expect(options.transaction).toBe(tx);

    const created = RecommendBoost.create.mock.calls[0][0];
    expect(created).toMatchObject({ user_id: 2, scene: 'recommend', hours: 3, coins: 30, status: 1 });
    expect(created.order_no).toMatch(/^DK/);
    expect(created.expire_time).toBeGreaterThanOrEqual(before + 3 * 3600);
    expect(tx.commit).toHaveBeenCalled();
    expect(result.coins).toBe(30);
    expect(result.sceneLabel).toBe('首页推荐');
  });

  it('同场景已有进行中记录：从原到期时间顺延', async () => {
    mockTransaction();
    setPrices({ recommend: 10 });
    const activeExpire = nowSec() + 1000;
    RecommendBoost.findOne.mockResolvedValue({ expire_time: activeExpire });

    await recommendBoostService.createBoost(2, { scene: 'recommend', hours: 1 });

    const created = RecommendBoost.create.mock.calls[0][0];
    expect(created.expire_time).toBe(activeExpire + 3600);
  });

  it('余额不足：回滚且不落单', async () => {
    const tx = mockTransaction();
    setPrices({ recommend: 10 });
    User.update.mockResolvedValue([0]);

    await expect(recommendBoostService.createBoost(2, { scene: 'recommend', hours: 1 }))
      .rejects.toThrow('金币不足，请先充值');
    expect(tx.rollback).toHaveBeenCalled();
    expect(tx.commit).not.toHaveBeenCalled();
    expect(RecommendBoost.create).not.toHaveBeenCalled();
  });

  it('非法场景 / 时长：不进入扣款事务', async () => {
    await expect(recommendBoostService.createBoost(2, { scene: 'unknown', hours: 1 }))
      .rejects.toThrow('不支持的推荐场景');
    await expect(recommendBoostService.createBoost(2, { scene: 'recommend', hours: 0 }))
      .rejects.toThrow('推荐时长必须为 1~12 小时的整数');
    await expect(recommendBoostService.createBoost(2, { scene: 'recommend', hours: 12.5 }))
      .rejects.toThrow('推荐时长必须为 1~12 小时的整数');
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });

  it('活跃用户 ID：按到期倒序并去重', async () => {
    RecommendBoost.findAll.mockResolvedValue([
      { user_id: 5 }, { user_id: '5' }, { user_id: 7 }
    ]);

    await expect(recommendBoostService.getActiveBoostUserIds('recommend')).resolves.toEqual([5, 7]);
    expect(RecommendBoost.findAll).toHaveBeenCalledTimes(1);
    // 非法场景不查库
    await expect(recommendBoostService.getActiveBoostUserIds('unknown')).resolves.toEqual([]);
    expect(RecommendBoost.findAll).toHaveBeenCalledTimes(1);
  });
});
