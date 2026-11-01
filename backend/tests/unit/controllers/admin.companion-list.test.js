/**
 * 直接调 admin controller 的 getCompanionApplicationList，验证线上/线下待审核数据能否被查询返回。
 * 复用 admin.test.js 的 mock 模式。
 */
process.env.ADMIN_USERNAME = 'envadmin';
process.env.ADMIN_PASSWORD = 'envpass';

jest.mock('bcryptjs');
jest.mock('../../../src/config', () => {
  const os = require('os');
  const path = require('path');
  return {
    nodeEnv: 'test',
    jwt: { expiresIn: '7d', refreshExpiresIn: '30d', adminExpiresIn: '12h', secret: 's' },
    admin: { emergencyLogin: false },
    pii: { encryptionKey: '' },
    paths: { logs: path.join(os.tmpdir(), 'dsh-admin-test-logs') }
  };
});
jest.mock('../../../src/config/jwt', () => ({
  signToken: jest.fn(() => 'tok'),
  verifyToken: jest.fn(),
  TOKEN_TYPES: { ACCESS: 'access', REFRESH: 'refresh', ADMIN: 'admin', ADMIN_REFRESH: 'admin_refresh' }
}));
jest.mock('../../../src/config/mysql', () => ({
  query: jest.fn(),
  literal: jest.fn((s) => s),
  transaction: jest.fn(),
  QueryTypes: { SELECT: 'SELECT' }
}));
jest.mock('../../../src/models', () => ({
  CompanionProfile: { findAndCountAll: jest.fn(), findByPk: jest.fn(), update: jest.fn(), destroy: jest.fn() },
  User: { findAll: jest.fn() },
  Game: { findAll: jest.fn() },
  GameOrder: {},
  Withdraw: {},
  GiftLog: {},
  Post: {},
  VipPackage: {},
  RechargePackage: {},
  Banner: {},
  SplashScreen: {},
  OrderChong: {},
  Report: {},
  Admin: {},
  AdminRole: {}
}));

const { CompanionProfile, User, Game } = require('../../../src/models');
const { getCompanionApplicationList } = require('../../../src/controllers/admin');

function mockRes() {
  const res = {};
  res.setHeader = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe('线上搭子审核列表：待审核数据渲染', () => {
  beforeEach(() => jest.clearAllMocks());

  it('提交线上搭子申请后，管理端列表能返回该条 status=1 待审核数据', async () => {
    // 模拟用户刚提交的线上申请（status=1 审核中）
    const onlinePending = {
      id: 1001, user_id: 5, game_id: 5, service_type: 'online',
      price: '30.00', tags: '温柔', status: 1, create_time: 1735600000
    };
    // 模拟用户刚提交的线下申请（status=1 审核中）
    const offlinePending = {
      id: 1002, user_id: 6, game_id: 99, service_type: 'offline',
      price: '50.00', tags: '看电影', status: 1, create_time: 1735600100
    };

    CompanionProfile.findAndCountAll.mockResolvedValue({
      count: 2,
      rows: [onlinePending, offlinePending]
    });
    User.findAll.mockResolvedValue([
      { id: 5, nickname: '用户A', avatar: '' },
      { id: 6, nickname: '用户B', avatar: '' }
    ]);
    Game.findAll.mockResolvedValue([
      { id: 5, name: '王者荣耀' },
      { id: 99, name: '线下服务' }
    ]);

    const req = { query: { status: 1, page: 1, limit: 10 } };
    const res = mockRes();
    await getCompanionApplicationList(req, res);

    // 1. 查询条件正确：status=1 审核中，无 service_type 过滤
    const call = CompanionProfile.findAndCountAll.mock.calls[0][0];
    expect(call.where.status).toBe(1);
    expect(call.where.service_type).toBeUndefined();

    // 2. 返回结构正确（response.success 口径：code 200 + data.pagination.total）
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      code: 200,
      data: expect.objectContaining({ pagination: expect.objectContaining({ total: 2 }) })
    }));

    const list = res.json.mock.calls[0][0].data.list;
    expect(list).toHaveLength(2);

    // 3. 线上数据字段完整
    const online = list.find(i => i.serviceType === 'online');
    expect(online).toBeTruthy();
    expect(online).toMatchObject({
      id: 1001,
      userId: 5,
      gameId: 5,
      status: 1,
      serviceType: 'online',
      userName: '用户A',
      gameName: '王者荣耀',
      createTime: 1735600000 * 1000
    });

    // 4. 线下数据字段完整
    const offline = list.find(i => i.serviceType === 'offline');
    expect(offline).toBeTruthy();
    expect(offline).toMatchObject({
      id: 1002,
      userId: 6,
      status: 1,
      serviceType: 'offline',
      userName: '用户B',
      gameName: '线下服务'
    });
  });

  it('status=1 过滤时不会漏掉新提交的申请（status 值类型边界）', async () => {
    // sequelize 返回的 status 可能是 number 也可能是 string
    const rows = [
      { id: 1, user_id: 1, status: 1, service_type: 'online' },
      { id: 2, user_id: 2, status: '1', service_type: 'online' }
    ];
    CompanionProfile.findAndCountAll.mockResolvedValue({ count: 2, rows });
    User.findAll.mockResolvedValue([]);
    Game.findAll.mockResolvedValue([]);

    const res = mockRes();
    await getCompanionApplicationList({ query: { status: 1 } }, res);

    const list = res.json.mock.calls[0][0].data.list;
    expect(list).toHaveLength(2);
    // 不论 status 是 number 还是 string，都正确映射为 1（审核中）
    expect(list.every(i => i.status === 1)).toBe(true);
  });

  it('不传 status 时返回所有状态的申请（含待审核）', async () => {
    CompanionProfile.findAndCountAll.mockResolvedValue({
      count: 3,
      rows: [
        { id: 1, status: 1, service_type: 'online', user_id: 1 },
        { id: 2, status: 2, service_type: 'online', user_id: 2 },
        { id: 3, status: 1, service_type: 'offline', user_id: 3 }
      ]
    });
    User.findAll.mockResolvedValue([]);
    Game.findAll.mockResolvedValue([]);

    const res = mockRes();
    await getCompanionApplicationList({ query: {} }, res);

    // 不带 status 参数：where 中没有 status 过滤
    const call = CompanionProfile.findAndCountAll.mock.calls[0][0];
    expect(call.where.status).toBeUndefined();
    expect(res.json.mock.calls[0][0].data.pagination.total).toBe(3);
  });
});
