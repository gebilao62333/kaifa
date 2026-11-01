jest.mock('../../../src/models', () => {
  const model = () => ({
    findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), findAndCountAll: jest.fn(),
    create: jest.fn(), update: jest.fn(), decrement: jest.fn()
  });
  const VipPackage = model();
  const VipOrder = model();
  const User = model();
  User.sequelize = { transaction: jest.fn() };
  return { VipPackage, VipOrder, User };
});

const vipService = require('../../../src/services/vipService');
const { VipPackage, VipOrder, User } = require('../../../src/models');
const { Op } = require('sequelize');

const txn = () => ({
  commit: jest.fn().mockResolvedValue(true),
  rollback: jest.fn().mockResolvedValue(true),
  finished: false
});

const packageRow = { id: 2, status: 1, name: 'VIP季卡', price: '48.00', duration: 90, hot: 0, sort: 2, original_price: '90.00' };
const orderRow = (overrides = {}) => ({
  id: 11,
  order_no: 'V20261004001',
  user_id: 7,
  price: 100,
  duration: 30,
  status: 0,
  update: jest.fn().mockResolvedValue(true),
  ...overrides
});

describe('Service - vipService', () => {
  let transaction;

  beforeEach(() => {
    jest.clearAllMocks();
    transaction = txn();
    User.sequelize.transaction.mockResolvedValue(transaction);
  });

  describe('getVipPackages', () => {
    it('下发按天计价的单档位，避免前端自造时长价格', async () => {
      VipPackage.findAll.mockResolvedValue([packageRow]);
      const [pkg] = await vipService.getVipPackages();
      expect(pkg.price).toBe(48);
      expect(pkg.duration).toBe(90);
      expect(pkg.durations).toEqual([{ label: '90天', months: 1, price: 48, original: 90 }]);
    });

    it('下发管理端维护的套餐描述，缺失时回落空串', async () => {
      VipPackage.findAll.mockResolvedValue([{ ...packageRow, description: '季卡立省42金币' }]);
      const [pkg] = await vipService.getVipPackages();
      expect(pkg.description).toBe('季卡立省42金币');

      VipPackage.findAll.mockResolvedValue([packageRow]);
      const [noDesc] = await vipService.getVipPackages();
      expect(noDesc.description).toBe('');
    });

    it('权益文案取自后端唯一真源，且每次下发新数组（防调用方污染全局）', async () => {
      VipPackage.findAll.mockResolvedValue([packageRow]);
      const { VIP_BENEFITS } = require('../../../src/utils/vipBenefits');

      const first = await vipService.getVipPackages();
      const second = await vipService.getVipPackages();

      expect(first[0].benefits).toEqual(VIP_BENEFITS);
      expect(first[0].benefits).not.toBe(second[0].benefits);

      first[0].benefits.push('伪造权益');
      const third = await vipService.getVipPackages();
      expect(third[0].benefits).toEqual(VIP_BENEFITS);
    });
  });

  describe('getUserVipOrders', () => {
    it('按 package_id 回查套餐名，不再读不存在的 package_name', async () => {
      VipOrder.findAndCountAll.mockResolvedValue({
        count: 1,
        rows: [{ order_no: 'V1', package_id: 2, price: 48, duration: 90, status: 1, create_time: 0, pay_time: 0 }]
      });
      VipPackage.findAll.mockResolvedValue([{ id: 2, name: 'VIP季卡' }]);

      const result = await vipService.getUserVipOrders(7, 1, 20);
      expect(VipPackage.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { [Op.in]: [2] } } }));
      expect(result.list[0].packageName).toBe('VIP季卡');
    });

    it('套餐已删除时套餐名回落空串，不报错', async () => {
      VipOrder.findAndCountAll.mockResolvedValue({
        count: 1,
        rows: [{ order_no: 'V1', package_id: 999, price: 48, duration: 90, status: 1, create_time: 0, pay_time: 0 }]
      });
      VipPackage.findAll.mockResolvedValue([]);

      const result = await vipService.getUserVipOrders(7);
      expect(result.list[0].packageName).toBe('');
    });
  });

  describe('createVipOrder', () => {
    it('价格与时长一律取服务端套餐，不接受前端传入值', async () => {
      VipPackage.findByPk.mockResolvedValue(packageRow);
      VipOrder.create.mockResolvedValue({ id: 11, order_no: 'V1', name: 'VIP季卡' });

      const result = await vipService.createVipOrder(7, 2);

      const created = VipOrder.create.mock.calls[0][0];
      expect(created.price).toBe(48);
      expect(created.duration).toBe(90);
      expect(result.amount).toBe(48);
    });

    it('下架套餐不可下单', async () => {
      VipPackage.findByPk.mockResolvedValue({ ...packageRow, status: 0 });
      await expect(vipService.createVipOrder(7, 2)).rejects.toThrow('VIP套餐不存在');
      expect(VipOrder.create).not.toHaveBeenCalled();
    });
  });

  describe('completeVipOrder', () => {
    it('同一事务内条件扣币后续期会员', async () => {
      const order = orderRow();
      VipOrder.findOne.mockResolvedValue(order);
      User.decrement.mockResolvedValue([[null, 1]]);
      User.findByPk.mockResolvedValue({ vip_expire_time: 0 });

      const result = await vipService.completeVipOrder(order.order_no, 't1', 7);

      expect(VipOrder.findOne.mock.calls[0][0].where).toMatchObject({ order_no: order.order_no, status: 0, user_id: 7 });
      const decrementArgs = User.decrement.mock.calls[0][1];
      expect(decrementArgs.by).toBe(100);
      expect(decrementArgs.where.money[Op.gte]).toBe(100);
      expect(decrementArgs.transaction).toBe(transaction);
      expect(order.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: 1, pay_no: 't1' }),
        { transaction }
      );
      const renewed = User.update.mock.calls[0][0];
      expect(renewed.vip).toBe(1);
      expect(result.amount).toBe(100);
      expect(transaction.commit).toHaveBeenCalled();
    });

    it('余额不足时回滚且不置订单为已支付', async () => {
      const order = orderRow();
      VipOrder.findOne.mockResolvedValue(order);
      User.decrement.mockResolvedValue([[null, 0]]);

      await expect(vipService.completeVipOrder(order.order_no, null, 7)).rejects.toThrow('余额不足');
      expect(transaction.rollback).toHaveBeenCalled();
      expect(order.update).not.toHaveBeenCalled();
      expect(User.update).not.toHaveBeenCalled();
      expect(transaction.commit).not.toHaveBeenCalled();
    });

    it('免费套餐不扣币', async () => {
      const order = orderRow({ price: 0 });
      VipOrder.findOne.mockResolvedValue(order);
      User.findByPk.mockResolvedValue({ vip_expire_time: 0 });

      await vipService.completeVipOrder(order.order_no, null, 7);
      expect(User.decrement).not.toHaveBeenCalled();
      expect(order.update).toHaveBeenCalled();
    });

    it('只允许订单归属人完成，他人订单查不到', async () => {
      VipOrder.findOne.mockResolvedValue(null);
      await expect(vipService.completeVipOrder('V-other', null, 99)).rejects.toThrow('订单不存在或已处理');
      expect(VipOrder.findOne.mock.calls[0][0].where).toMatchObject({ user_id: 99 });
      expect(User.sequelize.transaction).not.toHaveBeenCalled();
    });

    it('未过期会员按剩余时长叠加续期', async () => {
      const order = orderRow({ duration: 30 });
      const base = Math.floor(Date.now() / 1000) + 10 * 24 * 3600;
      VipOrder.findOne.mockResolvedValue(order);
      User.decrement.mockResolvedValue([[null, 1]]);
      User.findByPk.mockResolvedValue({ vip_expire_time: base });

      const result = await vipService.completeVipOrder(order.order_no, null, 7);
      expect(result.expireTime).toBe(base + 30 * 86400);
    });
  });
});
