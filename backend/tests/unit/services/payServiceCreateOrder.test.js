// packageId=0「不指定套餐」（自定义金额）下单回归：
//   1) 金额由客户端指定（元），按 EXCHANGE_RATE=10（1 元=10 金币）换算、无赠币；
//   2) 自定义金额不走 RechargePackage 查询；
//   3) 防重复下单（同用户同金额 2 分钟内未支付订单复用）对自定义金额同样生效；
//   4) 普通套餐路径不受影响（仍走套餐查询 + 赠币）。
jest.mock('../../../src/models', () => ({
  OrderChong: { findOne: jest.fn(), create: jest.fn() },
  RechargePackage: { findAll: jest.fn(), findByPk: jest.fn() },
  Card: { findOne: jest.fn(), update: jest.fn() },
  User: {
    findByPk: jest.fn(),
    increment: jest.fn(),
    sequelize: { transaction: jest.fn() }
  }
}));

const { OrderChong, RechargePackage } = require('../../../src/models');
const payService = require('../../../src/services/payService');

describe('Service - payService.createOrder 自定义金额（packageId=0）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    OrderChong.findOne.mockResolvedValue(null); // 默认无防重复命中
    OrderChong.create.mockImplementation(async (row) => ({ id: 88, ...row }));
  });

  it('packageId=0 按自定义金额下单：金额×10 换金币、无赠币、不查套餐表', async () => {
    const result = await payService.createOrder(1001, 0, 2, 25);

    expect(RechargePackage.findByPk).not.toHaveBeenCalled();
    expect(OrderChong.create).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 1001,
      amount: 25,
      coins: 250,
      pay_type: 2,
      status: 0
    }));
    expect(result.orderId).toBe(88);
    expect(result.goldCoins).toBe(250);
  });

  it('packageId=0 缺少金额或金额非法时拒绝下单', async () => {
    await expect(payService.createOrder(1001, 0, 2)).rejects.toThrow('请填写充值金额');
    await expect(payService.createOrder(1001, 0, 2, 0)).rejects.toThrow('请填写充值金额');
    await expect(payService.createOrder(1001, 0, 2, -5)).rejects.toThrow('请填写充值金额');
    await expect(payService.createOrder(1001, 0, 2, 'abc')).rejects.toThrow('请填写充值金额');
    expect(OrderChong.create).not.toHaveBeenCalled();
  });

  it('packageId=0 命中 2 分钟内同金额未支付订单时复用，不新建', async () => {
    OrderChong.findOne.mockResolvedValue({ id: 66, order_no: 'REUSE01', amount: '25.00', coins: 250 });

    const result = await payService.createOrder(1001, 0, 2, 25);

    expect(result).toMatchObject({ orderId: 66, orderNo: 'REUSE01', reused: true });
    expect(OrderChong.create).not.toHaveBeenCalled();
  });

  it('普通套餐路径不受影响：仍查询套餐并含赠币', async () => {
    RechargePackage.findByPk.mockResolvedValue({ id: 3, price: '30', coins: 300, bonus_coins: 30, status: 1 });

    const result = await payService.createOrder(1001, 3, 2);

    expect(RechargePackage.findByPk).toHaveBeenCalledWith(3);
    expect(OrderChong.create).toHaveBeenCalledWith(expect.objectContaining({
      amount: 30,
      coins: 330
    }));
    expect(result.goldCoins).toBe(330);
  });
});
