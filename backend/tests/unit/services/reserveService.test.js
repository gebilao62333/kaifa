jest.mock('../../../src/models', () => {
  const model = () => ({
    findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), findOrCreate: jest.fn(),
    findAndCountAll: jest.fn(), create: jest.fn(), update: jest.fn(), destroy: jest.fn(), increment: jest.fn()
  });
  return { Reserve: model(), User: model(), Game: model(), CompanionProfile: model() };
});
jest.mock('../../../src/config/mysql', () => ({ transaction: jest.fn(), literal: jest.fn((s) => s) }));
jest.mock('../../../src/services/settingsService', () => ({ getCommissionRate: jest.fn() }));
jest.mock('../../../src/services/notificationCenterService', () => ({ create: jest.fn() }));

const reserveService = require('../../../src/services/reserveService');
const { Reserve, User, Game, CompanionProfile } = require('../../../src/models');
const { Op } = require('sequelize');
const sequelize = require('../../../src/config/mysql');
const { getCommissionRate } = require('../../../src/services/settingsService');
const notificationCenterService = require('../../../src/services/notificationCenterService');

const txn = () => ({ commit: jest.fn().mockResolvedValue(true), rollback: jest.fn().mockResolvedValue(true) });
const pad = (n) => String(n).padStart(2, '0');
const futureDate = (hours) => {
  const d = new Date(Date.now() + hours * 3600 * 1000);
  return { reserve_date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, reserve_time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};
// 未来某天的日期字符串（createReserve 等接口要求日期不早于今天）
const futureDateStr = (days) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const todayDateStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

describe('Service - ReserveService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sequelize.transaction.mockResolvedValue(txn());
    getCommissionRate.mockResolvedValue(1);
  });

  describe('createReserve', () => {
    const D = () => futureDateStr(3);
    const T = '10:00';
    // 默认同一天没有已存在的待确认/已确认预约
    const mockExistingReserves = (rows = []) => Reserve.findAll.mockResolvedValue(rows);

    it('rejects self booking, past dates, bad times and companions without an active profile', async () => {
      await expect(reserveService.createReserve(3, 3, 1, D(), T)).rejects.toThrow('不能预约自己');
      await expect(reserveService.createReserve(2, 3, 1, '2020-01-01', T)).rejects.toThrow('不可预约过去的日期');
      await expect(reserveService.createReserve(2, 3, 1, 'not-a-date', T)).rejects.toThrow('不可预约过去的日期');
      await expect(reserveService.createReserve(2, 3, 1, D(), 't')).rejects.toThrow('预约时间格式不正确');
      await expect(reserveService.createReserve(2, 3, 1, D(), '10:30')).rejects.toThrow('预约时间格式不正确');

      mockExistingReserves();
      CompanionProfile.findOne.mockResolvedValue(null);
      await expect(reserveService.createReserve(2, 3, 1, D(), T)).rejects.toThrow('搭子不存在或暂不可预约');
    });

    // P1：今日已过去的整点不可约
    it('rejects past hours of today', async () => {
      await expect(reserveService.createReserve(2, 3, 1, todayDateStr(), '00:00')).rejects.toThrow('该时间段已过去，不可预约');
    });

    // 冲突校验改为基于同搭子同日已有预约的时间区间重叠判断
    it('rejects a range overlapping an existing reservation', async () => {
      mockExistingReserves([{ reserve_time: '09:00:00', duration: 2 }]);
      CompanionProfile.findOne.mockResolvedValue({ price: '100' });
      await expect(reserveService.createReserve(2, 3, 1, D(), T, { duration: 2, serviceType: 'online' })).rejects.toThrow('该时间段已被预约');
      // 只查同一搭子、同一天、待确认/已确认的预约
      expect(Reserve.findAll.mock.calls[0][0].where.target_user_id).toBe(3);
      expect(Reserve.findAll.mock.calls[0][0].where.reserve_date).toBe(D());
      expect(Reserve.findAll.mock.calls[0][0].where.status[Op.in]).toEqual([0, 1]);
    });

    it('allows a range that only touches the boundary of an existing reservation', async () => {
      mockExistingReserves([{ reserve_time: '08:00:00', duration: 2 }]);
      CompanionProfile.findOne.mockResolvedValue({ price: '0' });
      Reserve.create.mockResolvedValue({ id: 9 });
      const result = await reserveService.createReserve(2, 3, 1, D(), T, { duration: 2, serviceType: 'offline', offlineLocation: '某商场 3 层' });
      expect(result).toEqual({ reserveId: 9, price: 0, unitPrice: 0, duration: 2, serviceType: 'offline' });
    });

    // BUG-08：线下预约缺服务地址必须拒绝，且不得先扣款
    it('rejects offline reservations without a service location before charging', async () => {
      CompanionProfile.findOne.mockResolvedValue({ price: '50' });
      await expect(
        reserveService.createReserve(2, 3, 1, D(), T, { duration: 2, serviceType: 'offline' })
      ).rejects.toThrow('线下预约必须填写服务地点');
      expect(User.update).not.toHaveBeenCalled();
      expect(Reserve.create).not.toHaveBeenCalled();
    });

    it('rejects insufficient balance for paid reservations', async () => {
      mockExistingReserves();
      CompanionProfile.findOne.mockResolvedValue({ price: '100' });
      User.update.mockResolvedValue([0]);
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      await expect(reserveService.createReserve(2, 3, 1, D(), T)).rejects.toThrow('余额不足');
      expect(tx.rollback).toHaveBeenCalled();
    });

    it('creates a free reservation when the companion price is 0', async () => {
      mockExistingReserves();
      CompanionProfile.findOne.mockResolvedValue({ price: '0' });
      Reserve.create.mockResolvedValue({ id: 5 });
      const result = await reserveService.createReserve(2, 3, 1, D(), T, { duration: '2', remark: 'r', serviceType: 'offline', offlineLocation: '某咖啡店' });
      expect(result).toEqual({ reserveId: 5, price: 0, unitPrice: 0, duration: 2, serviceType: 'offline' });
      expect(User.update).not.toHaveBeenCalled();
      expect(notificationCenterService.create).toHaveBeenCalledWith(3, 'reserve', '收到新预约', expect.any(String), { reserveId: 5, amount: 0 });
    });

    it('prices online reservations by unit price * duration', async () => {
      mockExistingReserves();
      CompanionProfile.findOne.mockResolvedValue({ price: '50' });
      User.update.mockResolvedValue([1]);
      Reserve.create.mockResolvedValue({ id: 6 });
      const result = await reserveService.createReserve(2, 3, 1, D(), T, { duration: '3', serviceType: 'online' });
      expect(result).toEqual({ reserveId: 6, price: 150, unitPrice: 50, duration: 3, serviceType: 'online' });
      expect(User.update.mock.calls[0][0].money).toBeDefined();
      // 预约单以开始整点存储，时长单独落库
      expect(Reserve.create.mock.calls[0][0].reserve_time).toBe('10:00:00');
      expect(Reserve.create.mock.calls[0][0].duration).toBe(3);
    });

    it('prices offline reservations per session, ignores client price and stores location', async () => {
      mockExistingReserves();
      CompanionProfile.findOne.mockResolvedValue({ price: '50' });
      User.update.mockResolvedValue([1]);
      Reserve.create.mockResolvedValue({ id: 7 });
      const result = await reserveService.createReserve(2, 3, 1, D(), T, { duration: '5', serviceType: 'offline', price: 1, offlineLocation: '某商场 3 层' });
      expect(result).toEqual({ reserveId: 7, price: 50, unitPrice: 50, duration: 5, serviceType: 'offline' });
      // P0-3：线下地址落库；线上则存空串
      expect(Reserve.create.mock.calls[0][0].offline_location).toBe('某商场 3 层');
    });

    it('clamps duration into 1..24 hours', async () => {
      mockExistingReserves();
      CompanionProfile.findOne.mockResolvedValue({ price: '10' });
      User.update.mockResolvedValue([1]);
      Reserve.create.mockResolvedValue({ id: 8 });
      // 24 小时只有 00:00 起才能凑满整点时段（09:00 起会越过 23:00 边界被拒）
      const result = await reserveService.createReserve(2, 3, 1, D(), '00:00', { duration: '99', serviceType: 'online' });
      expect(result.duration).toBe(24);
      expect(result.price).toBe(240);
    });

    // P0-1：duration 超出 23:00 边界时无法凑满整点时段，直接拒绝
    it('rejects ranges crossing the 23:00 boundary', async () => {
      CompanionProfile.findOne.mockResolvedValue({ price: '10' });
      await expect(reserveService.createReserve(2, 3, 1, D(), '22:00', { duration: 3, serviceType: 'online' })).rejects.toThrow('该时间段不可预约');
    });
  });

  describe('confirmReserve / rejectReserve', () => {
    it('validates ownership and status', async () => {
      Reserve.findByPk.mockResolvedValue(null);
      await expect(reserveService.confirmReserve(2, 1)).rejects.toThrow('预约不存在');

      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 3, status: 0 });
      await expect(reserveService.confirmReserve(2, 1)).rejects.toThrow('无权操作此预约');

      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 1 });
      await expect(reserveService.confirmReserve(2, 1)).rejects.toThrow('预约状态不正确');
    });

    it('confirms a reservation', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 0 });
      Reserve.update.mockResolvedValue([1]);
      await expect(reserveService.confirmReserve(2, 1)).resolves.toBe(true);
      expect(Reserve.update.mock.calls[0][0].status).toBe(1);
      expect(Reserve.update.mock.calls[0][1].where).toEqual({ id: 1, target_user_id: 2, status: 0 });
    });

    // 审计 H-7：并发确认只有一个条件更新能命中，落败方不得改写状态
    it('refuses to confirm when the status moved concurrently', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 0 });
      Reserve.update.mockResolvedValue([0]);
      await expect(reserveService.confirmReserve(2, 1)).rejects.toThrow('预约状态不正确');
    });

    it('rejects a reservation and refunds in full', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 4, target_user_id: 2, status: 0, price: '100', reserve_date: 'd', reserve_time: '10:00', duration: 2 });
      Reserve.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      await expect(reserveService.rejectReserve(2, 1)).resolves.toEqual({ refundAmount: 100 });
      expect(User.increment).toHaveBeenCalledWith('money', expect.objectContaining({ by: 100, where: { id: 4 } }));
      expect(notificationCenterService.create).toHaveBeenCalledWith(4, 'reserve', '预约已被拒绝', expect.stringContaining('100'), { reserveId: 1, refundAmount: 100 });
    });

    it('rolls back the refund when the reject claim is lost', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 0, reserve_date: 'd', reserve_time: 't' });
      Reserve.update.mockResolvedValue([0]);
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      await expect(reserveService.rejectReserve(2, 1)).rejects.toThrow('预约状态不正确');
      expect(User.increment).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });

    it('validates reject ownership and status', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 3, status: 0 });
      await expect(reserveService.rejectReserve(2, 1)).rejects.toThrow('无权操作此预约');

      Reserve.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 2 });
      await expect(reserveService.rejectReserve(2, 1)).rejects.toThrow('预约状态不正确');
    });
  });

  describe('cancelReserve', () => {
    it('validates existence, ownership and status', async () => {
      Reserve.findByPk.mockResolvedValue(null);
      await expect(reserveService.cancelReserve(2, 1)).rejects.toThrow('预约不存在');

      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 0 });
      await expect(reserveService.cancelReserve(2, 1)).rejects.toThrow('无权操作此预约');

      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 3 });
      await expect(reserveService.cancelReserve(2, 1)).rejects.toThrow('预约无法取消');
    });

    it('refunds fully when far in the future', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 0, price: '100', ...futureDate(72) });
      Reserve.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      const result = await reserveService.cancelReserve(2, 1);
      expect(result.refundRate).toBe(1);
      expect(result.refundAmount).toBe(100);
      expect(User.increment).toHaveBeenCalled();
      // 抢占式状态迁移：退款只可能由命中 WHERE status IN (0,1) 的那一次请求执行
      expect(Reserve.update.mock.calls[0][1].where.status[Op.in]).toEqual([0, 1]);
    });

    it('refunds half when within 24h and nothing when under 12h', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 1, price: '100', ...futureDate(20) });
      Reserve.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      const half = await reserveService.cancelReserve(2, 1);
      expect(half.refundRate).toBe(0.5);
      expect(half.refundAmount).toBe(50);

      User.increment.mockClear();
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 0, price: '100', ...futureDate(1) });
      const none = await reserveService.cancelReserve(2, 1);
      expect(none.refundRate).toBe(0);
      expect(User.increment).not.toHaveBeenCalled();
    });

    // 审计 H-7：两个并发取消只有一个能命中条件更新，落败方必须整体回滚、不得退款
    it('refuses to refund when the cancel claim is lost', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 0, price: '100', ...futureDate(72) });
      Reserve.update.mockResolvedValue([0]);
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      await expect(reserveService.cancelReserve(2, 1)).rejects.toThrow('预约无法取消');
      expect(User.increment).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  describe('completeReserve', () => {
    it('validates permission and status', async () => {
      Reserve.findByPk.mockResolvedValue(null);
      await expect(reserveService.completeReserve(2, 1)).rejects.toThrow('预约不存在');

      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 3, target_user_id: 4, status: 1 });
      await expect(reserveService.completeReserve(2, 1)).rejects.toThrow('无权操作此预约');

      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 0 });
      await expect(reserveService.completeReserve(2, 1)).rejects.toThrow('预约状态不正确，仅可完成已确认的预约');
    });

    it('pays the companion on completion', async () => {
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 1, price: '100' });
      Reserve.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      await expect(reserveService.completeReserve(2, 1)).resolves.toBe(true);
      expect(User.increment).toHaveBeenCalledTimes(2);
      // 分成比例在事务内读取（第三个参数就是本次事务）
      expect(getCommissionRate).toHaveBeenCalledWith('reserve_commission_rate', 1, tx);
      // 先抢占 status=1 → 3，命中方才分账
      expect(Reserve.update.mock.calls[0][0].status).toBe(3);
      expect(Reserve.update.mock.calls[0][1].where.status).toBe(1);
      expect(tx.commit).toHaveBeenCalled();
    });

    it('skips payment when there is no income', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: null, status: 1, price: '0' });
      Reserve.update.mockResolvedValue([1]);
      await expect(reserveService.completeReserve(2, 1)).resolves.toBe(true);
      expect(User.increment).not.toHaveBeenCalled();
    });

    // 审计 H-7：两个并发完成只有一个能命中条件更新，落败方不得再次分账
    it('refuses to pay twice when the complete claim is lost', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 1, price: '100' });
      Reserve.update.mockResolvedValue([0]);
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      await expect(reserveService.completeReserve(2, 1)).rejects.toThrow('预约状态不正确，仅可完成已确认的预约');
      expect(User.increment).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });

    it('rolls back on failure', async () => {
      Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, status: 1, price: '10' });
      Reserve.update.mockRejectedValue(new Error('db'));
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      await expect(reserveService.completeReserve(2, 1)).rejects.toThrow('db');
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  describe('expirePendingReserves', () => {
    it('cancels stale pending reservations, refunds and notifies', async () => {
      Reserve.findAll.mockResolvedValue([
        { id: 11, user_id: 4, target_user_id: 3, status: 0, price: '80', reserve_date: 'd', reserve_time: '20:00', duration: 2 }
      ]);
      Reserve.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      await expect(reserveService.expirePendingReserves({ now: 100000, ttl: 3600 })).resolves.toBe(1);
      expect(Reserve.findAll.mock.calls[0][0].where.status).toBe(0);
      expect(Reserve.findAll.mock.calls[0][0].where.create_time[Op.lt]).toBe(96400);
      expect(Reserve.update.mock.calls[0][0].status).toBe(4);
      expect(User.increment).toHaveBeenCalledWith('money', expect.objectContaining({ by: 80, where: { id: 4 } }));
      expect(notificationCenterService.create).toHaveBeenCalledWith(4, 'reserve', '预约超时已取消', expect.any(String), { reserveId: 11, refundAmount: 80 });
    });

    it('skips reservations claimed by another request', async () => {
      Reserve.findAll.mockResolvedValue([
        { id: 11, user_id: 4, target_user_id: 3, status: 0, price: '80', reserve_date: 'd', reserve_time: 't' }
      ]);
      Reserve.update.mockResolvedValue([0]);
      await expect(reserveService.expirePendingReserves({ now: 100000, ttl: 3600 })).resolves.toBe(0);
      expect(User.increment).not.toHaveBeenCalled();
      expect(notificationCenterService.create).not.toHaveBeenCalled();
    });
  });

  it('getReserveList filters by role and status', async () => {
    Reserve.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{ id: 1, user_id: 2, target_user_id: 3, game_id: 1, reserve_date: 'd', reserve_time: 't', duration: 2, price: '75', service_type: 'online', status: 0, create_time: 1 }]
    });
    // role=companion 时「对方」是预约发起人 user_id=2
    User.findAll.mockResolvedValue([{ id: 2, nickname: 'n', avatar: 'a' }]);
    Game.findAll.mockResolvedValue([{ id: 1, name: 'g' }]);

    const result = await reserveService.getReserveList(2, 'companion', '1', 1, 10);
    expect(result.list[0].companionName).toBe('n');
    expect(result.list[0]).toMatchObject({ price: 75, duration: 2, serviceType: 'online' });
    // P2：批量查询替代逐行 findByPk
    expect(User.findAll.mock.calls[0][0].where.id[Op.in]).toEqual([2]);
    expect(Game.findAll.mock.calls[0][0].where.id[Op.in]).toEqual([1]);
    expect(Reserve.findAndCountAll.mock.calls[0][0].where.target_user_id).toBe(2);
    expect(Reserve.findAndCountAll.mock.calls[0][0].where.status).toBe(1);

    await reserveService.getReserveList(2, 'user', '', 1, 10);
    expect(Reserve.findAndCountAll.mock.calls[1][0].where.user_id).toBe(2);
    expect(Reserve.findAndCountAll.mock.calls[1][0].where.status).toBeUndefined();
  });

  it('getReserveDetail throws and maps details', async () => {
    Reserve.findByPk.mockResolvedValue(null);
    await expect(reserveService.getReserveDetail(1)).rejects.toThrow('预约不存在');

    Reserve.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 3, game_id: 1, reserve_date: 'd', reserve_time: 't', status: 0, create_time: 1 });
    User.findByPk.mockResolvedValueOnce({ id: 2, nickname: 'u' }).mockResolvedValueOnce({ id: 3, nickname: 'c' });
    Game.findByPk.mockResolvedValue({ id: 1, name: 'g' });
    const detail = await reserveService.getReserveDetail(1);
    expect(detail.user.nickname).toBe('u');
    expect(detail.companion.nickname).toBe('c');
    expect(detail.gameName).toBe('g');
  });
});
