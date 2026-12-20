/**
 * 图片/视频「付费查看」资金链路单测
 * 覆盖：正常解锁（扣款 + 70% 收益入账 + 生成交易记录）、重复解锁不二次扣款、
 *      余额不足整笔回滚、越权解锁被拒、订单查询分页与收益结算概览。
 */
jest.mock('../../../src/models', () => ({
  ChatLog: { findByPk: jest.fn() },
  User: { findByPk: jest.fn(), update: jest.fn(), increment: jest.fn() },
  MediaUnlock: { findOne: jest.fn(), create: jest.fn(), findAll: jest.fn(), findAndCountAll: jest.fn() }
}));
jest.mock('../../../src/utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../../../src/services/settingsService', () => ({ getCommissionRate: jest.fn() }));
jest.mock('../../../src/config/mysql', () => ({
  query: jest.fn(),
  transaction: jest.fn(),
  literal: (text) => ({ literal: text })
}));

const mediaPayService = require('../../../src/services/mediaPayService');
const { ChatLog, User, MediaUnlock } = require('../../../src/models');
const sequelize = require('../../../src/config/mysql');
const { getCommissionRate } = require('../../../src/services/settingsService');

const nowSec = () => Math.floor(Date.now() / 1000);

// 付费图片消息：fromid=作者(7)，toid=付款方(2)
const buildPaidMessage = (over = {}) => ({
  id: 11,
  fromid: 7,
  toid: 2,
  type: 2,
  pay_price: 10,
  is_del: 0,
  is_revoked: 0,
  destroyed_at: 0,
  update: jest.fn().mockResolvedValue(true),
  ...over
});

const mockTransaction = () => {
  const tx = { commit: jest.fn(), rollback: jest.fn(), finished: false, LOCK: { UPDATE: 'UPDATE' } };
  sequelize.transaction.mockResolvedValue(tx);
  return tx;
};

describe('Service - mediaPayService.unlockMediaMessage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MediaUnlock.findOne.mockResolvedValue(null);
    MediaUnlock.create.mockResolvedValue({ id: 1 });
    User.findByPk.mockResolvedValue({ id: 7, nickname: '作者' });
    User.increment.mockResolvedValue([1]);
    getCommissionRate.mockResolvedValue(0.7);
  });

  it('正常解锁：扣全款、发送方按 70% 分成入账，并生成交易记录', async () => {
    mockTransaction();
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage());
    User.update.mockResolvedValue([1]);

    const result = await mediaPayService.unlockMediaMessage(2, 11);

    expect(result.price).toBe(10);
    expect(result.income).toBe(7); // 10 * 0.7
    expect(result.orderNo).toMatch(/^DK/);
    // 条件扣款：where 必须带余额门槛，否则并发会超扣
    const [values, options] = User.update.mock.calls[0];
    expect(options.where.money).toBeDefined();
    expect(options.where.id).toBe(2);
    expect(values).toBeDefined();
    expect(User.increment).toHaveBeenCalledWith('money', { by: 7, where: { id: 7 }, transaction: expect.anything() });
    expect(MediaUnlock.create).toHaveBeenCalledTimes(1);
    expect(getCommissionRate).toHaveBeenCalledWith('media_income_rate', 0.7, expect.anything());
  });

  it('按系统设置 media_income_rate 分成（0.5 → 10 金币到手 5）', async () => {
    mockTransaction();
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage());
    User.update.mockResolvedValue([1]);
    getCommissionRate.mockResolvedValue(0.5);

    const result = await mediaPayService.unlockMediaMessage(2, 11);

    expect(result.income).toBe(5);
    expect(User.increment).toHaveBeenCalledWith('money', { by: 5, where: { id: 7 }, transaction: expect.anything() });
  });

  it('已解锁过：直接拒绝，不产生第二次扣款', async () => {
    mockTransaction();
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage());
    MediaUnlock.findOne.mockResolvedValue({ id: 3, message_id: 11, user_id: 2 });

    await expect(mediaPayService.unlockMediaMessage(2, 11)).rejects.toThrow('已解锁过该内容');
    expect(User.update).not.toHaveBeenCalled();
    expect(MediaUnlock.create).not.toHaveBeenCalled();
  });

  it('余额不足：不扣款并回滚，交易记录不落库', async () => {
    const tx = mockTransaction();
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage());
    User.update.mockResolvedValue([0]);

    await expect(mediaPayService.unlockMediaMessage(2, 11)).rejects.toThrow('余额不足');
    expect(tx.rollback).toHaveBeenCalled();
    expect(tx.commit).not.toHaveBeenCalled();
    expect(User.increment).not.toHaveBeenCalled();
  });

  it('并发撞唯一键：转成「已解锁」而不是二次扣费', async () => {
    const tx = mockTransaction();
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage());
    const dup = new Error('ER_DUP_ENTRY');
    dup.name = 'SequelizeUniqueConstraintError';
    MediaUnlock.create.mockRejectedValue(dup);

    await expect(mediaPayService.unlockMediaMessage(2, 11)).rejects.toThrow('已解锁过该内容');
    expect(tx.rollback).toHaveBeenCalled();
    expect(User.update).not.toHaveBeenCalled();
  });

  it('发送方不能解锁自己发出的内容', async () => {
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage());
    await expect(mediaPayService.unlockMediaMessage(7, 11)).rejects.toThrow('只能解锁发送给自己的内容');
  });

  it('非付费内容直接拒绝', async () => {
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage({ pay_price: 0 }));
    await expect(mediaPayService.unlockMediaMessage(2, 11)).rejects.toThrow('该内容无需付费');
  });

  it('已销毁的内容不可解锁', async () => {
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage({ destroyed_at: nowSec() }));
    await expect(mediaPayService.unlockMediaMessage(2, 11)).rejects.toThrow('内容已销毁，无法解锁');
  });

  it('仅图片/视频支持付费查看', async () => {
    ChatLog.findByPk.mockResolvedValue(buildPaidMessage({ type: 0 }));
    await expect(mediaPayService.unlockMediaMessage(2, 11)).rejects.toThrow('仅图片/视频支持付费查看');
  });
});

describe('Service - mediaPayService 订单查询与收益结算', () => {
  beforeEach(() => jest.clearAllMocks());

  it('role=paid 只查我付钱的订单', async () => {
    MediaUnlock.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{
        id: 1, order_no: 'DK1', message_id: 11, user_id: 2, author_id: 7,
        media_type: 2, price: 10, income: 7, status: 1, create_time: nowSec(), pay_time: nowSec()
      }]
    });

    const result = await mediaPayService.getMediaOrders(2, { role: 'paid', page: 1, pageSize: 20 });
    expect(result.list.length).toBe(1);
    expect(result.list[0].role).toBe('paid');
    expect(result.list[0].counterpartId).toBe(7);
    expect(result.pagination.total).toBe(1);
    expect(MediaUnlock.findAndCountAll).toHaveBeenCalledTimes(1);
  });

  it('收益概览按 income 汇总，并单独统计今日收入', async () => {
    const today = nowSec();
    const yesterday = today - 24 * 3600;
    MediaUnlock.findAll.mockResolvedValue([
      { id: 1, price: 10, income: 7, create_time: today },
      { id: 2, price: 20, income: 14, create_time: yesterday }
    ]);

    const summary = await mediaPayService.getMediaIncomeSummary(7);
    expect(summary.count).toBe(2);
    expect(summary.totalAmount).toBe(30);
    expect(summary.totalIncome).toBe(21);
    expect(summary.todayIncome).toBe(7);
    expect(summary.avgPrice).toBe(15);
    expect(summary.incomeRate).toBe(0.7);
  });
});
