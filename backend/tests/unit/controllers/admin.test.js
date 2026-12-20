process.env.ADMIN_USERNAME = 'envadmin';
process.env.ADMIN_PASSWORD = 'envpass';

const adminController = require('../../../src/controllers/admin');

jest.mock('bcryptjs');
jest.mock('../../../src/config', () => {
  const os = require('os');
  const path = require('path');
  return {
    nodeEnv: 'test',
    jwt: { expiresIn: '7d', refreshExpiresIn: '30d', adminExpiresIn: '12h', secret: 's' },
    admin: { emergencyLogin: false },
    // B-10：卡密密码走 pii.encryptField；测试环境不配密钥 → 原样落库（与历史断言一致）
    pii: { encryptionKey: '' },
    paths: { logs: path.join(os.tmpdir(), 'dsh-admin-test-logs') }
  };
});
jest.mock('../../../src/config/jwt', () => ({
  signToken: jest.fn(() => 'tok'),
  verifyToken: jest.fn(),
  // 审计 H-4：控制器按用途签发令牌，mock 必须提供与 src/config/jwt.js 同名同值的常量
  TOKEN_TYPES: { ACCESS: 'access', REFRESH: 'refresh', ADMIN: 'admin', ADMIN_REFRESH: 'admin_refresh' }
}));
jest.mock('../../../src/config/mysql', () => ({
  query: jest.fn(),
  literal: jest.fn((s) => s),
  transaction: jest.fn(),
  QueryTypes: { SELECT: 'SELECT' }
}));
jest.mock('../../../src/services/virtualUserService', () => ({
  getAllVirtualUsers: jest.fn(),
  getVirtualUserById: jest.fn(),
  createVirtualUser: jest.fn(),
  updateVirtualUser: jest.fn(),
  deleteVirtualUser: jest.fn()
}));
jest.mock('../../../src/models', () => {
  const model = () => ({
    findAndCountAll: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn(),
    findAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    destroy: jest.fn(),
    count: jest.fn(),
    sum: jest.fn(),
    increment: jest.fn(),
    decrement: jest.fn(),
    upsert: jest.fn()
  });
  return {
    User: model(), GameOrder: model(), Withdraw: model(), GiftLog: model(),
    Post: model(), VipPackage: model(), RechargePackage: model(), Banner: model(),
    SplashScreen: model(), CompanionProfile: model(), Game: model(), OrderChong: model(),
    Report: model(), Admin: model(), AdminRole: model(), SystemSettings: model(),
    VirtualChatHistory: model(), Gift: model(), Card: model(), AdminOperationLog: model(),
    WalletLog: model()
  };
});

jest.mock('../../../src/services/adminLoginGuard', () => ({
  ADMIN_LOGIN_MAX_FAILS: 5,
  ADMIN_LOGIN_FAIL_WINDOW: 900,
  normalizeLoginName: jest.fn((username) => String(username || '').trim().toLowerCase()),
  getLoginLockState: jest.fn(),
  recordLoginFailure: jest.fn(),
  clearLoginFailures: jest.fn()
}));

// 审计 H-5：封号后顺带作废该用户的全部会话（尽力而为，失败不阻塞封号）
// 审计 B-5：refresh 兑换入口额外用到 checkRevocation / revokeToken / revocationFailMode
jest.mock('../../../src/services/tokenRevocation', () => ({
  revokeAllUserTokens: jest.fn(),
  revokeToken: jest.fn(),
  checkRevocation: jest.fn(),
  revocationFailMode: jest.fn(() => 'open')
}));

const bcrypt = require('bcryptjs');
const config = require('../../../src/config');
const { signToken, verifyToken, TOKEN_TYPES } = require('../../../src/config/jwt');
const sequelize = require('../../../src/config/mysql');
const virtualUserService = require('../../../src/services/virtualUserService');
const adminLoginGuard = require('../../../src/services/adminLoginGuard');
const tokenRevocation = require('../../../src/services/tokenRevocation');
const {
  User, GameOrder, Withdraw, GiftLog, Post, VipPackage, RechargePackage, Banner,
  SplashScreen, CompanionProfile, Game, OrderChong, Report, Admin, AdminRole,
  SystemSettings, VirtualChatHistory, Gift, Card, AdminOperationLog, WalletLog
} = require('../../../src/models');

jest.mock('../../../src/services/giftService', () => ({
  listRedPackets: jest.fn(),
  getRedPacketDetail: jest.fn(),
  deleteRedPacket: jest.fn()
}));
const giftService = require('../../../src/services/giftService');

afterAll(() => {
  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;
});

const mockReq = (overrides = {}) => ({ userId: 100001, body: {}, query: {}, params: {}, ...overrides });
const mockRes = () => {
  const res = {};
  res.setHeader = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const row = (over = {}) => {
  const base = {
    id: 1, user_id: 2, target_user_id: 3, order_no: 'O1', amount: '10', money: '10',
    pay_money: '10', shouxufei: '1', price: '10', total_price: '10', value: '10',
    status: 1, create_time: 1700000000, update_time: 1700000000, pay_time: 1700000000,
    title: 't', name: 'n', image: 'i', images: 'a.jpg,b.jpg', thumb_num: 1, comment_num: 1,
    share_num: 0, is_check: 0, type: 1, content: 'c', gift_name: 'g', gift_num: 2,
    gift_image: '', totalmoney: '20', song_user_id: 4, song_user_nickname: 's', user_nickname: 'r',
    pay_type: 'wechat', coins: 10, card_no: 'DK1', card_password: 'PW', admin_id: 1,
    admin_name: 'a', link_url: 'l', link: 'l', sort_order: 1, sort: 1, frequency: 1,
    start_time: 0, end_time: 0, created_at: 1700000000, original_price: '20',
    duration: 30, description: 'd', bonus_coins: 5, hot: 0, target_type: 1, target_id: 3,
    reason: 'r', handle_result: '', handle_time: 0, game_id: 1, game_name: 'g',
    num: 1, cancel_time: 0, remark: '', companion_id: 3, companion_name: 'c',
    fans_num: 0, follow_num: 0, vip: 0, gift_money: 0, sex: 0, city: 'sz',
    dec: '', email: '', username: 'u', nickname: 'n', avatar: 'a', phone: '138',
    mobile: '138', real_name: 'x', id_card: 'y',
    destroy: jest.fn().mockResolvedValue(true),
    save: jest.fn().mockResolvedValue(true),
    update: jest.fn().mockResolvedValue(true),
    toJSON() { const o = { ...this }; delete o.toJSON; return o; }
  };
  return { ...base, ...over };
};

describe('Controller - Admin (admin.js)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    config.admin.emergencyLogin = false;
    // 默认「可确认且未锁定」，让既有用例继续走各自的口令分支
    adminLoginGuard.getLoginLockState.mockResolvedValue({ verifiable: true, locked: false, fails: 0, retryAfterSec: 0 });
    adminLoginGuard.recordLoginFailure.mockResolvedValue(1);
    adminLoginGuard.clearLoginFailures.mockResolvedValue(undefined);
    tokenRevocation.revokeAllUserTokens.mockResolvedValue({ ok: true, verifiable: true, reason: 'revoked-all' });
    // 常用安全默认值
    User.findAll.mockResolvedValue([]);
    CompanionProfile.findOne.mockResolvedValue(null);
    AdminRole.findByPk.mockResolvedValue(null);
    AdminRole.findOne.mockResolvedValue(null);
    Admin.findOne.mockResolvedValue(null);
  });

  describe('adminLogin', () => {
    it('errors when credentials are missing', async () => {
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: {} }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('logs in an enabled admin with valid password', async () => {
      Admin.findOne.mockResolvedValue({ id: 1, username: 'admin', status: 1, password: 'h', role_id: 2, nickname: 'n' });
      bcrypt.compare.mockResolvedValue(true);
      AdminRole.findByPk.mockResolvedValue({ id: 2, is_super: 1, permissions: '[]' });
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'admin', password: 'p' } }), res);
      expect(res.status).toHaveBeenCalledWith(200);
      // 审计 H-4：管理端令牌必须带 type=admin，不能被用户端 access 校验通过
      // 审计 M-2：时效改用专用 adminExpiresIn，并带 adminScope 声明主体类型
      expect(signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, role: 'admin', adminScope: 'account', role_id: 2 }),
        config.jwt.adminExpiresIn,
        TOKEN_TYPES.ADMIN
      );
    });

    it('logs in via role account', async () => {
      Admin.findOne.mockResolvedValue(null);
      AdminRole.findOne.mockResolvedValue({ id: 7, username: 'role', status: 1, password: 'h', name: 'r', permissions: '[]', is_super: 0 });
      bcrypt.compare.mockResolvedValue(true);
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'role', password: 'p' } }), res);
      expect(res.status).toHaveBeenCalledWith(200);
      // 审计 H-4：角色账号同样只能签 admin 用途；审计 M-2：adminScope 标明 id 指向 AdminRole
      expect(signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 7, role: 'admin', adminScope: 'role', roleId: 7 }),
        config.jwt.adminExpiresIn,
        TOKEN_TYPES.ADMIN
      );
    });

    it('rejects disabled admin and wrong password', async () => {
      Admin.findOne.mockResolvedValue({ id: 1, username: 'a', status: 0, password: 'h' });
      const disabled = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'a', password: 'p' } }), disabled);
      expect(disabled.status).toHaveBeenCalledWith(401);

      Admin.findOne.mockResolvedValue({ id: 1, username: 'a', status: 1, password: 'h', role_id: null });
      bcrypt.compare.mockResolvedValue(false);
      const wrong = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'a', password: 'p' } }), wrong);
      expect(wrong.status).toHaveBeenCalledWith(401);
    });

    it('rejects when db fails and emergency login disabled', async () => {
      Admin.findOne.mockRejectedValue(new Error('db down'));
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'envadmin', password: 'envpass' } }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('supports env fallback when emergency login enabled', async () => {
      config.admin.emergencyLogin = true;
      Admin.findOne.mockRejectedValue(new Error('db down'));
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'envadmin', password: 'envpass' } }), res);
      expect(res.status).toHaveBeenCalledWith(200);
      // 审计 H-4：应急通道也只签 admin 用途令牌；审计 M-2：adminScope=emergency 供中间件区分主体
      expect(signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 0, role: 'admin', adminScope: 'emergency', permissions: ['all'] }),
        config.jwt.adminExpiresIn,
        TOKEN_TYPES.ADMIN
      );
    });

    it('returns 401 with wrong env credentials', async () => {
      config.admin.emergencyLogin = true;
      Admin.findOne.mockRejectedValue(new Error('db down'));
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'envadmin', password: 'nope' } }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    // ===== 审计 H-3：后台登录失败锁定 =====
    it('short-circuits a locked account with 429 before touching the database', async () => {
      adminLoginGuard.getLoginLockState.mockResolvedValue({ verifiable: true, locked: true, fails: 5, retryAfterSec: 610 });
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'admin', password: 'p' } }), res);

      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        code: 429,
        message: '登录失败次数过多，请 11 分钟后再试'
      }));
      expect(Admin.findOne).not.toHaveBeenCalled();
      expect(bcrypt.compare).not.toHaveBeenCalled();
      expect(adminLoginGuard.recordLoginFailure).not.toHaveBeenCalled();
    });

    it('refuses to guess when the lock state is unverifiable (Redis down)', async () => {
      adminLoginGuard.getLoginLockState.mockResolvedValue({ verifiable: false, locked: false, fails: 0, retryAfterSec: 0 });
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'admin', password: 'p' } }), res);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(Admin.findOne).not.toHaveBeenCalled();
    });

    it('counts a failed password attempt', async () => {
      Admin.findOne.mockResolvedValue({ id: 1, username: 'a', status: 1, password: 'h', role_id: null });
      bcrypt.compare.mockResolvedValue(false);
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'a', password: 'p' } }), res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(adminLoginGuard.recordLoginFailure).toHaveBeenCalledWith('a');
      expect(adminLoginGuard.clearLoginFailures).not.toHaveBeenCalled();
    });

    it('counts a wrong emergency password too', async () => {
      config.admin.emergencyLogin = true;
      Admin.findOne.mockRejectedValue(new Error('db down'));
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'envadmin', password: 'nope' } }), res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(adminLoginGuard.recordLoginFailure).toHaveBeenCalledWith('envadmin');
    });

    it('clears the counter on successful login', async () => {
      Admin.findOne.mockResolvedValue({ id: 1, username: 'admin', status: 1, password: 'h', role_id: null });
      bcrypt.compare.mockResolvedValue(true);
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'admin', password: 'p' } }), res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(adminLoginGuard.clearLoginFailures).toHaveBeenCalledWith('admin');
      expect(adminLoginGuard.recordLoginFailure).not.toHaveBeenCalled();
    });

    it('does not count requests that never reached credential checking', async () => {
      const res = mockRes();
      await adminController.adminLogin(mockReq({ body: { username: 'admin' } }), res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(adminLoginGuard.getLoginLockState).not.toHaveBeenCalled();
      expect(adminLoginGuard.recordLoginFailure).not.toHaveBeenCalled();
    });
  });

  // ============ 通用 CRUD 帮助函数 ============
  const runList = (name, Model, query = {}, errorStatus = 500) => {
    describe(name, () => {
      it('returns a paginated list', async () => {
        Model.findAndCountAll.mockResolvedValue({ count: 1, rows: [row()] });
        User.findAll.mockResolvedValue([{ id: 2, nickname: 'u' }, { id: 3, nickname: 'v' }]);
        const res = mockRes();
        await adminController[name](mockReq({ query }), res);
        expect(res.status).toHaveBeenCalledWith(200);
      });

      it('handles db failure', async () => {
        Model.findAndCountAll.mockRejectedValue(new Error('db'));
        const res = mockRes();
        await adminController[name](mockReq({ query }), res);
        expect(res.status).toHaveBeenCalledWith(errorStatus);
      });
    });
  };

  const runDetail = (name, Model) => {
    describe(name, () => {
      it('returns the record', async () => {
        Model.findByPk.mockResolvedValue(row());
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
      });

      it('returns 404 when missing', async () => {
        Model.findByPk.mockResolvedValue(null);
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
      });

      it('returns 500 on db failure', async () => {
        Model.findByPk.mockRejectedValue(new Error('db'));
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
      });
    });
  };

  const runCreate = (name, Model, body, expected = 200) => {
    describe(name, () => {
      it('creates a record', async () => {
        Model.create.mockResolvedValue(row());
        const res = mockRes();
        await adminController[name](mockReq({ body }), res);
        expect(res.status).toHaveBeenCalledWith(expected);
      });

      it('returns 500 on db failure', async () => {
        Model.create.mockRejectedValue(new Error('db'));
        const res = mockRes();
        await adminController[name](mockReq({ body }), res);
        expect(res.status).toHaveBeenCalledWith(500);
      });
    });
  };

  const runUpdate = (name, Model, body) => {
    describe(name, () => {
      it('returns 404 when missing', async () => {
        Model.findByPk.mockResolvedValue(null);
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' }, body }), res);
        expect(res.status).toHaveBeenCalledWith(404);
      });

      it('updates successfully', async () => {
        Model.findByPk.mockResolvedValue(row());
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' }, body }), res);
        expect(res.status).toHaveBeenCalledWith(200);
      });
    });
  };

  const runDelete = (name, Model) => {
    describe(name, () => {
      it('returns 404 when missing', async () => {
        Model.findByPk.mockResolvedValue(null);
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
      });

      it('deletes successfully', async () => {
        Model.findByPk.mockResolvedValue(row());
        Model.destroy.mockResolvedValue(1);
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
      });
    });
  };

  const runStatus = (name, Model) => {
    describe(name, () => {
      it('returns 404 when missing', async () => {
        Model.findByPk.mockResolvedValue(null);
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' }, body: { status: 0 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
      });

      it('rejects missing status', async () => {
        Model.findByPk.mockResolvedValue(row());
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' }, body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(400);
      });

      it('updates status', async () => {
        Model.findByPk.mockResolvedValue(row());
        const res = mockRes();
        await adminController[name](mockReq({ params: { id: '1' }, body: { status: 0 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
      });
    });
  };

  // ============ 列表接口 ============
  runList('getUserList', User);
  runList('getUserList', User, { nickname: 'a', phone: '1', status: '1' });
  runList('getOrderList', GameOrder);
  runList('getOrderList', GameOrder, { orderNo: 'O', userId: '2', status: '1' });
  runList('getWithdrawList', Withdraw);
  runList('getWithdrawList', Withdraw, { userId: '2', status: 'pending' });
  runList('getPostList', Post);
  runList('getPostList', Post, { keyword: 'k' });
  runList('getReportList', Report, {}, 200);
  runList('getReportList', Report, { status: '1', type: '2', keyword: 'k' }, 200);
  runList('getBannerList', Banner);
  runList('getBannerList', Banner, { status: '1', keyword: 'k' });
  runList('getSplashList', SplashScreen);
  runList('getSplashList', SplashScreen, { status: '1', keyword: 'k' });
  runList('getVipPackageList', VipPackage);
  runList('getVipPackageList', VipPackage, { status: '1', keyword: 'k' });
  runList('getRechargePackageList', RechargePackage);
  runList('getRechargePackageList', RechargePackage, { status: '1', keyword: 'k' });
  runList('getGiftLogList', GiftLog);
  runList('getGiftLogList', GiftLog, { userId: '2', keyword: 'g' });
  runList('getRechargeRecordList', OrderChong);
  runList('getRechargeRecordList', OrderChong, { userId: '2', status: 'completed', keyword: 'O1' });
  runList('getGameList', Game);
  runList('getGameList', Game, { status: '1', keyword: 'k' });
  runList('getCardList', Card);
  runList('getGiftList', Gift);
  runList('getCompanionApplicationList', CompanionProfile);
  runList('getCompanionApplicationList', CompanionProfile, { status: '1', keyword: 'k' });
  runList('getVirtualUserChatHistory', VirtualChatHistory, { type: '1', userId: '2' });

  // ============ 详情接口 ============
  runDetail('getUserDetail', User);
  runDetail('getOrderDetail', GameOrder);
  runDetail('getWithdrawDetail', Withdraw);
  runDetail('getPostDetail', Post);
  runDetail('getReportDetail', Report);
  runDetail('getBannerDetail', Banner);
  runDetail('getSplashDetail', SplashScreen);
  runDetail('getVipPackageDetail', VipPackage);
  runDetail('getRechargePackageDetail', RechargePackage);
  runDetail('getGiftLogDetail', GiftLog);
  runDetail('getRechargeRecordDetail', OrderChong);
  runDetail('getGameDetail', Game);
  runDetail('getCompanionApplicationDetail', CompanionProfile);

  it('getGiftDetail returns record, 404 and 500', async () => {
    Gift.findByPk.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.getGiftDetail(mockReq({ params: { id: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    Gift.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.getGiftDetail(mockReq({ params: { id: '1' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);

    Gift.findByPk.mockRejectedValue(new Error('db'));
    const err = mockRes();
    await adminController.getGiftDetail(mockReq({ params: { id: '1' } }), err);
    expect(err.status).toHaveBeenCalledWith(500);
  });

  it('getVirtualUserDetail returns record and maps error to 404', async () => {
    virtualUserService.getVirtualUserById.mockResolvedValue({ id: 1 });
    const ok = mockRes();
    await adminController.getVirtualUserDetail(mockReq({ params: { id: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    virtualUserService.getVirtualUserById.mockRejectedValue(new Error('no'));
    const err = mockRes();
    await adminController.getVirtualUserDetail(mockReq({ params: { id: '1' } }), err);
    expect(err.status).toHaveBeenCalledWith(404);
  });

  // ============ 审计 B-5：管理端 refresh 令牌兑换 ============
  describe('refreshAdminToken', () => {
    const okRevocation = () => {
      tokenRevocation.checkRevocation.mockResolvedValue({ verifiable: true, revoked: false });
      tokenRevocation.revokeToken.mockResolvedValue({ ok: true, verifiable: true });
      tokenRevocation.revocationFailMode.mockReturnValue('open');
    };

    it('缺少 refreshToken 返回 400', async () => {
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: {} }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('无效/过期的 refresh 返回 401', async () => {
      verifyToken.mockReturnValue(null);
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'bad' } }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('已吊销的 refresh 返回 401', async () => {
      verifyToken.mockReturnValue({ id: 1, type: TOKEN_TYPES.ADMIN_REFRESH, adminScope: 'account' });
      tokenRevocation.checkRevocation.mockResolvedValue({ verifiable: true, revoked: true });
      tokenRevocation.revocationFailMode.mockReturnValue('open');
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'r' } }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('吊销状态无法确认且 fail-closed 时返回 503（不发放新令牌）', async () => {
      verifyToken.mockReturnValue({ id: 1, type: TOKEN_TYPES.ADMIN_REFRESH, adminScope: 'account' });
      tokenRevocation.checkRevocation.mockResolvedValue({ verifiable: false, revoked: false });
      tokenRevocation.revocationFailMode.mockReturnValue('closed');
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'r' } }), res);
      expect(res.status).toHaveBeenCalledWith(503);
      expect(signToken).not.toHaveBeenCalled();
    });

    it('账号已被禁用时拒绝（回读实时主体）', async () => {
      verifyToken.mockReturnValue({ id: 1, type: TOKEN_TYPES.ADMIN_REFRESH, adminScope: 'account' });
      okRevocation();
      Admin.findByPk.mockResolvedValue({ id: 1, username: 'a', status: 0 });
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'r' } }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('正常账号：签发新 access+refresh 并轮换旧 refresh', async () => {
      verifyToken.mockReturnValue({ id: 1, type: TOKEN_TYPES.ADMIN_REFRESH, adminScope: 'account' });
      okRevocation();
      Admin.findByPk.mockResolvedValue({
        id: 1, username: 'admin', status: 1, role_id: 2, nickname: 'n', avatar: 'a'
      });
      AdminRole.findByPk.mockResolvedValue({ id: 2, is_super: 1, permissions: '[]' });
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'r' } }), res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, role: 'admin', adminScope: 'account' }),
        config.jwt.adminExpiresIn,
        TOKEN_TYPES.ADMIN
      );
      expect(signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, role: 'admin', adminScope: 'account' }),
        config.jwt.refreshExpiresIn,
        TOKEN_TYPES.ADMIN_REFRESH
      );
      expect(tokenRevocation.revokeToken).toHaveBeenCalledWith('r');
    });

    it('角色账号刷新同样回读实时角色', async () => {
      verifyToken.mockReturnValue({ id: 7, type: TOKEN_TYPES.ADMIN_REFRESH, adminScope: 'role' });
      okRevocation();
      Admin.findByPk.mockResolvedValue(null);
      AdminRole.findByPk.mockResolvedValue({ id: 7, username: 'role', status: 1, name: 'r', permissions: '[]' });
      signToken.mockClear();
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'r' } }), res);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(signToken).toHaveBeenCalledWith(
        expect.objectContaining({ id: 7, adminScope: 'role' }),
        config.jwt.adminExpiresIn,
        TOKEN_TYPES.ADMIN
      );
    });

    it('legacy / emergency 令牌没有可回读主体，强制重登', async () => {
      verifyToken.mockReturnValue({ id: 0, type: TOKEN_TYPES.ADMIN_REFRESH, adminScope: 'emergency' });
      okRevocation();
      const res = mockRes();
      await adminController.refreshAdminToken(mockReq({ body: { refreshToken: 'r' } }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    });
  });

  // ============ 创建接口 ============
  runCreate('createUser', User, { nickname: 'n', phone: '1', sex: '1', vipLv: '2', money: '10', giftMoney: '1' });
  runCreate('createOrder', GameOrder, { userId: 2, gameId: 1, gameName: 'g', companionId: 3, price: 10, duration: 1 });
  // 审计 B-08：管理员建单改为事务内条件扣款，不能用通用 runCreate（它不 mock 事务/扣款）
  describe('createWithdraw', () => {
    const okTxn = () => ({ commit: jest.fn(), rollback: jest.fn(), finished: false });

    it('creates a record（扣款成功后落单）', async () => {
      sequelize.transaction.mockResolvedValue(okTxn());
      User.decrement.mockResolvedValue([1]);
      Withdraw.create.mockResolvedValue(row());
      const res = mockRes();
      await adminController.createWithdraw(mockReq({ body: { userId: 2, amount: '10', type: 1, account: 'a' } }), res);

      expect(User.decrement).toHaveBeenCalledWith('money', expect.objectContaining({ by: 10 }));
      expect(Withdraw.create).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('余额不足时拒绝且不落单（422）', async () => {
      sequelize.transaction.mockResolvedValue(okTxn());
      User.decrement.mockResolvedValue([0]);
      const res = mockRes();
      await adminController.createWithdraw(mockReq({ body: { userId: 2, amount: '10' } }), res);

      expect(res.status).toHaveBeenCalledWith(422);
      expect(Withdraw.create).not.toHaveBeenCalled();
    });

    it('returns 500 on db failure', async () => {
      sequelize.transaction.mockResolvedValue(okTxn());
      User.decrement.mockResolvedValue([1]);
      Withdraw.create.mockRejectedValue(new Error('db'));
      const res = mockRes();
      await adminController.createWithdraw(mockReq({ body: { userId: 2, amount: '10' } }), res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
  it('createBanner validates and creates', async () => {
    const bad = mockRes();
    await adminController.createBanner(mockReq({ body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    Banner.create.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.createBanner(mockReq({ body: { title: 't', image: 'i', link: 'l', sort: '1', status: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);
  });

  it('createSplash validates image', async () => {
    const bad = mockRes();
    await adminController.createSplash(mockReq({ body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    SplashScreen.create.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.createSplash(mockReq({ body: { image: 'i', title: 't', frequency: '2', start_time: '1', end_time: '2', sort: '1', status: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);
  });

  it('createVipPackage validates name and price', async () => {
    const bad = mockRes();
    await adminController.createVipPackage(mockReq({ body: { name: 'n' } }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    VipPackage.create.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.createVipPackage(mockReq({ body: { name: 'n', price: '10', originalPrice: '20', duration: '30', description: 'd', sort: '1', status: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);
  });

  it('createRechargePackage validates required fields', async () => {
    const bad = mockRes();
    await adminController.createRechargePackage(mockReq({ body: { name: 'n' } }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    RechargePackage.create.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.createRechargePackage(mockReq({ body: { name: 'n', price: '10', coins: '100', bonusCoins: '5', hot: '1', sort: '1', status: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);
  });

  it('createGame validates name', async () => {
    const bad = mockRes();
    await adminController.createGame(mockReq({ body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    Game.create.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.createGame(mockReq({ body: { name: 'g', icon: 'i', description: 'd', serviceType: 'offline', sort: '1', status: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);
    // 服务分类与图标 URL 都要落库（xn_game 用 image 存图标，service_type 区分线上/线下）
    expect(Game.create).toHaveBeenCalledWith(expect.objectContaining({ image: 'i', service_type: 'offline' }));
  });

  it('createGift validates fields and returns 422 when missing', async () => {
    const bad = mockRes();
    await adminController.createGift(mockReq({ body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(422);

    Gift.create.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.createGift(mockReq({ body: { title: 't', image: 'i', money: '10', type: '1', is_vip: '0', tian: '0', status: '1', sort: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);
  });

  it('createVirtualUser validates name and creates', async () => {
    const bad = mockRes();
    await adminController.createVirtualUser(mockReq({ body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    virtualUserService.createVirtualUser.mockResolvedValue({ id: 1 });
    const ok = mockRes();
    await adminController.createVirtualUser(mockReq({ body: { name: 'v' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(201);

    virtualUserService.createVirtualUser.mockRejectedValue(new Error('bad'));
    const err = mockRes();
    await adminController.createVirtualUser(mockReq({ body: { name: 'v' } }), err);
    expect(err.status).toHaveBeenCalledWith(422);
  });

  // ============ 更新接口 ============
  runUpdate('updateUser', User, { nickname: 'n', phone: '1', sex: '1', city: 'c', status: '1', vipLv: '2', money: '10', giftMoney: '1', dec: 'd', username: 'u', email: 'e' });
  runUpdate('updateBanner', Banner, { title: 't', image: 'i', link: 'l', sort: '1', status: '1' });
  runUpdate('updateSplash', SplashScreen, { title: 't', image: 'i', link: 'l', frequency: '1', start_time: '1', end_time: '2', sort: '1', status: '1' });
  runUpdate('updateVipPackage', VipPackage, { name: 'n', price: '1', originalPrice: '2', duration: '30', description: 'd', sort: '1', status: '1' });
  runUpdate('updateRechargePackage', RechargePackage, { name: 'n', price: '1', coins: '1', bonusCoins: '1', hot: '1', sort: '1', status: '1' });
  runUpdate('updateGame', Game, { name: 'g', icon: 'i', description: 'd', sort: '1', status: '1' });

  runStatus('updateBannerStatus', Banner);
  runStatus('updateSplashStatus', SplashScreen);
  runStatus('updateVipPackageStatus', VipPackage);
  runStatus('updateRechargePackageStatus', RechargePackage);
  runStatus('updateGameStatus', Game);

  it('updateUserStatus updates and handles 404', async () => {
    User.findByPk.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.updateUserStatus(mockReq({ params: { id: '1' }, body: { status: '0' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);
    // 审计 H-5：封号顺带作废该用户全部会话
    expect(tokenRevocation.revokeAllUserTokens).toHaveBeenCalled();

    User.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.updateUserStatus(mockReq({ params: { id: '1' }, body: { status: '0' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);
  });

  it('解禁不吊销；吊销写不进 Redis 也不阻塞封号（审计 H-5 尽力而为）', async () => {
    User.findByPk.mockResolvedValue(row());
    const unban = mockRes();
    await adminController.updateUserStatus(mockReq({ params: { id: '1' }, body: { status: '1' } }), unban);
    expect(unban.status).toHaveBeenCalledWith(200);
    expect(tokenRevocation.revokeAllUserTokens).not.toHaveBeenCalled();

    tokenRevocation.revokeAllUserTokens.mockResolvedValue({ ok: false, verifiable: false, reason: 'redis-unavailable' });
    const ban = mockRes();
    await adminController.updateUserStatus(mockReq({ params: { id: '1' }, body: { status: '0' } }), ban);
    // 封号本身靠 authMiddleware 每请求回查 status，吊销失败只记警告
    expect(ban.status).toHaveBeenCalledWith(200);
  });

  it('updateOrderStatus handles missing and each status branch', async () => {
    GameOrder.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.updateOrderStatus(mockReq({ params: { id: '1' }, body: { status: 'ongoing' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);

    for (const status of ['ongoing', 'completed', 'cancelled', 'other']) {
      GameOrder.findByPk.mockResolvedValue(row({ status }));
      const res = mockRes();
      await adminController.updateOrderStatus(mockReq({ params: { id: '1' }, body: { status } }), res);
      expect(res.status).toHaveBeenCalledWith(200);
    }
  });

  it('updateVirtualUser and deleteVirtualUser cover success and error', async () => {
    virtualUserService.updateVirtualUser.mockResolvedValue({ id: 1 });
    const ok = mockRes();
    await adminController.updateVirtualUser(mockReq({ params: { id: '1' }, body: { name: 'n' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    virtualUserService.updateVirtualUser.mockRejectedValue(new Error('bad'));
    const err = mockRes();
    await adminController.updateVirtualUser(mockReq({ params: { id: '1' }, body: {} }), err);
    expect(err.status).toHaveBeenCalledWith(422);

    virtualUserService.deleteVirtualUser.mockResolvedValue(true);
    const del = mockRes();
    await adminController.deleteVirtualUser(mockReq({ params: { id: '1' } }), del);
    expect(del.status).toHaveBeenCalledWith(200);

    virtualUserService.deleteVirtualUser.mockRejectedValue(new Error('bad'));
    const delErr = mockRes();
    await adminController.deleteVirtualUser(mockReq({ params: { id: '1' } }), delErr);
    expect(delErr.status).toHaveBeenCalledWith(404);
  });

  it('toggleVirtualUserStatus enables and disables', async () => {
    virtualUserService.updateVirtualUser.mockResolvedValue({ id: 1 });
    const on = mockRes();
    await adminController.toggleVirtualUserStatus(mockReq({ params: { id: '1' }, body: { status: 1 } }), on);
    expect(on.status).toHaveBeenCalledWith(200);

    const off = mockRes();
    await adminController.toggleVirtualUserStatus(mockReq({ params: { id: '1' }, body: { status: 0 } }), off);
    expect(off.status).toHaveBeenCalledWith(200);

    virtualUserService.updateVirtualUser.mockRejectedValue(new Error('bad'));
    const err = mockRes();
    await adminController.toggleVirtualUserStatus(mockReq({ params: { id: '1' }, body: { status: 1 } }), err);
    expect(err.status).toHaveBeenCalledWith(404);
  });

  it('updateGift updates, re-reads and handles 404', async () => {
    Gift.findByPk.mockResolvedValueOnce(row()).mockResolvedValueOnce(row({ title: 'new' }));
    Gift.update.mockResolvedValue([1]);
    const ok = mockRes();
    await adminController.updateGift(mockReq({ params: { id: '1' }, body: { title: 'new', money: '5' } }), ok);
    expect(Gift.update).toHaveBeenCalled();
    expect(ok.status).toHaveBeenCalledWith(200);

    Gift.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.updateGift(mockReq({ params: { id: '1' }, body: {} }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);
  });

  // ============ 删除接口 ============
  runDelete('deleteUser', User);
  runDelete('deleteOrder', GameOrder);
  runDelete('deleteWithdraw', Withdraw);
  runDelete('deletePost', Post);
  runDelete('deleteReport', Report);
  runDelete('deleteBanner', Banner);
  runDelete('deleteSplash', SplashScreen);
  runDelete('deleteVipPackage', VipPackage);
  runDelete('deleteRechargePackage', RechargePackage);
  runDelete('deleteRechargeRecord', OrderChong);
  runDelete('deleteGame', Game);
  runDelete('deleteGift', Gift);
  runDelete('deleteCompanionApplication', CompanionProfile);

  it('approveWithdraw approves pending and rejects other states', async () => {
    // 审计 C-2：审批改为条件更新（WHERE is_check=0），影响行数 1 才通过
    Withdraw.update.mockResolvedValue([1]);
    const ok = mockRes();
    await adminController.approveWithdraw(mockReq({ params: { id: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);
    expect(Withdraw.update).toHaveBeenCalledWith(
      expect.objectContaining({ is_check: 1, status: 1, state: 'approved' }),
      { where: { id: '1', is_check: 0 } }
    );

    Withdraw.update.mockResolvedValue([0]);
    Withdraw.findByPk.mockResolvedValue(row({ is_check: 1 }));
    const bad = mockRes();
    await adminController.approveWithdraw(mockReq({ params: { id: '1' } }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    Withdraw.update.mockResolvedValue([0]);
    Withdraw.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.approveWithdraw(mockReq({ params: { id: '1' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);
  });

  it('approveWithdraw 并发双批时只有一次生效', async () => {
    Withdraw.update.mockResolvedValueOnce([1]).mockResolvedValueOnce([0]);
    Withdraw.findByPk.mockResolvedValue(row({ is_check: 1 }));

    const first = mockRes();
    await adminController.approveWithdraw(mockReq({ params: { id: '1' } }), first);
    expect(first.status).toHaveBeenCalledWith(200);

    const second = mockRes();
    await adminController.approveWithdraw(mockReq({ params: { id: '1' } }), second);
    expect(second.status).toHaveBeenCalledWith(400);
  });

  it('rejectWithdraw rejects and validates state', async () => {
    const sequelize = require('../../../src/config/mysql');
    sequelize.transaction.mockResolvedValue({ commit: jest.fn(), rollback: jest.fn() });

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, remark: 'old' }));
    Withdraw.update.mockResolvedValue([1]);
    const ok = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: { reason: 'r' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 2 }));
    const bad = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    Withdraw.findByPk.mockRejectedValue(new Error('db'));
    const err = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: {} }), err);
    expect(err.status).toHaveBeenCalledWith(500);
  });

  it('rejectWithdraw 抢不到状态迁移（并发已处理）时不回滚退款', async () => {
    const sequelize = require('../../../src/config/mysql');
    const tx = { commit: jest.fn(), rollback: jest.fn(), finished: false };
    sequelize.transaction.mockResolvedValue(tx);

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, channel: 'wallet', money: 100 }));
    Withdraw.update.mockResolvedValue([0]);
    // 本用例验证的是状态迁移竞态，先让 T-3 账本闸门放行
    WalletLog.findOne.mockResolvedValue({ id: 9, type: 'withdraw_apply', ref_id: 1 });
    const res = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: {} }), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(tx.rollback).toHaveBeenCalled();
    expect(User.increment).not.toHaveBeenCalled();
  });

  it('rejectWithdraw 同时置 status=2，并对 gift 渠道退回 gift_money 与 money', async () => {
    const sequelize = require('../../../src/config/mysql');
    sequelize.transaction.mockResolvedValue({ commit: jest.fn(), rollback: jest.fn() });

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, channel: 'gift', money: 100 }));
    Withdraw.update.mockResolvedValue([1]);
    const res = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: { reason: 'r' } }), res);

    expect(res.status).toHaveBeenCalledWith(200);
    // walletService.sumWalletWithdraw 按 status!==2 统计已申请提现，不置 2 会让统计口径长期偏大
    expect(Withdraw.update).toHaveBeenCalledWith(
      expect.objectContaining({ is_check: 2, status: 2, state: 'rejected' }),
      expect.objectContaining({ where: { id: '1', is_check: 0 } })
    );
    // 申请时扣了 gift_money（额度）与 money（真实余额）两笔，拒绝必须都退回
    expect(User.increment).toHaveBeenCalledWith(
      'gift_money',
      expect.objectContaining({ by: 100, where: { id: 2 } })
    );
    expect(User.increment).toHaveBeenCalledWith(
      'money',
      expect.objectContaining({ by: 100, where: { id: 2 } })
    );
  });

  it('rejectWithdraw 对 wallet 渠道退回申请时扣减的 money（审计 C-2）', async () => {
    const sequelize = require('../../../src/config/mysql');
    sequelize.transaction.mockResolvedValue({ commit: jest.fn(), rollback: jest.fn() });

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, channel: 'wallet', money: 100 }));
    Withdraw.update.mockResolvedValue([1]);
    // 账本上线后的正常单：存在 withdraw_apply 扣款流水
    WalletLog.findOne.mockResolvedValue({ id: 9, type: 'withdraw_apply', ref_id: 1 });
    const res = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: {} }), res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(User.increment).toHaveBeenCalledWith(
      'money',
      expect.objectContaining({ by: 100, where: { id: 2 } })
    );
    expect(User.increment).not.toHaveBeenCalledWith(
      'gift_money',
      expect.anything()
    );
    // 退款也要落流水，便于事后核对「退了谁、多少、哪一单」
    expect(WalletLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 2,
        type: 'withdraw_refund',
        amount: 100,
        ref_type: 'withdraw',
        ref_id: 1
      }),
      expect.anything()
    );
  });

  // T-3：channel=wallet 且没有扣款流水 → 很可能是账本上线前的旧口径单，默认不得自动退款
  it('rejectWithdraw 对无扣款流水的 wallet 单阻断自动退款（T-3）', async () => {
    const sequelize = require('../../../src/config/mysql');
    const tx = { commit: jest.fn(), rollback: jest.fn(), finished: false };
    sequelize.transaction.mockResolvedValue(tx);

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, channel: 'wallet', money: 100 }));
    Withdraw.update.mockResolvedValue([1]);
    WalletLog.findOne.mockResolvedValue(null);
    const res = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: {} }), res);

    expect(res.status).toHaveBeenCalledWith(400);
    // 既不退款、也不改状态、更不开事务
    expect(User.increment).not.toHaveBeenCalled();
    expect(Withdraw.update).not.toHaveBeenCalled();
    expect(sequelize.transaction).not.toHaveBeenCalled();
  });

  it('rejectWithdraw 允许管理员用 forceRefund 显式放行无流水单，并在流水里留痕', async () => {
    const sequelize = require('../../../src/config/mysql');
    sequelize.transaction.mockResolvedValue({ commit: jest.fn(), rollback: jest.fn() });

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, channel: 'wallet', money: 100 }));
    Withdraw.update.mockResolvedValue([1]);
    WalletLog.findOne.mockResolvedValue(null);
    const res = mockRes();
    await adminController.rejectWithdraw(
      mockReq({ params: { id: '1' }, body: { forceRefund: true } }),
      res
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(User.increment).toHaveBeenCalledWith(
      'money',
      expect.objectContaining({ by: 100 })
    );
    expect(WalletLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'withdraw_refund',
        remark: expect.stringContaining('强制放行')
      }),
      expect.anything()
    );
  });

  it('rejectWithdraw 对历史 gift 单（channel 为空）按 gift 口径退回', async () => {
    const sequelize = require('../../../src/config/mysql');
    sequelize.transaction.mockResolvedValue({ commit: jest.fn(), rollback: jest.fn() });

    Withdraw.findByPk.mockResolvedValue(row({ is_check: 0, channel: null, money: 60 }));
    Withdraw.update.mockResolvedValue([1]);
    const res = mockRes();
    await adminController.rejectWithdraw(mockReq({ params: { id: '1' }, body: {} }), res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(User.increment).toHaveBeenCalledTimes(2);
  });

  it('handleReport validates status, missing report and success', async () => {
    const bad = mockRes();
    await adminController.handleReport(mockReq({ params: { id: '1' }, body: {} }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    Report.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.handleReport(mockReq({ params: { id: '1' }, body: { status: '1' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);

    Report.findByPk.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.handleReport(mockReq({ params: { id: '1' }, body: { status: '1', handleResult: 'ok' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);
  });

  it('审核通过写 status=2、审核拒绝写 status=0（与 C 端口径一致）', async () => {
    const approveRow = { update: jest.fn().mockResolvedValue({}) };
    CompanionProfile.findByPk.mockResolvedValue(approveRow);
    await adminController.approveCompanionApplication(mockReq({ params: { id: '1' } }), mockRes());
    expect(approveRow.update).toHaveBeenCalledWith(expect.objectContaining({ status: 2 }));

    const rejectRow = { update: jest.fn().mockResolvedValue({}) };
    CompanionProfile.findByPk.mockResolvedValue(rejectRow);
    await adminController.rejectCompanionApplication(mockReq({ params: { id: '1' }, body: { reason: 'r' } }), mockRes());
    expect(rejectRow.update).toHaveBeenCalledWith(expect.objectContaining({ status: 0, reject_reason: 'r' }));
  });

  it('approve/reject companion applications', async () => {
    CompanionProfile.findByPk.mockResolvedValue(row());
    const ok = mockRes();
    await adminController.approveCompanionApplication(mockReq({ params: { id: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    CompanionProfile.findByPk.mockResolvedValue(row());
    const rej = mockRes();
    await adminController.rejectCompanionApplication(mockReq({ params: { id: '1' }, body: { reason: 'r' } }), rej);
    expect(rej.status).toHaveBeenCalledWith(200);

    CompanionProfile.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.rejectCompanionApplication(mockReq({ params: { id: '1' }, body: {} }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);
  });

  it('暂停/恢复接单只在已通过与已暂停之间切换', async () => {
    const pausedRow = { status: 2, update: jest.fn().mockResolvedValue({}) };
    CompanionProfile.findByPk.mockResolvedValue(pausedRow);
    const pauseRes = mockRes();
    await adminController.pauseCompanionApplication(mockReq({ params: { id: '1' } }), pauseRes);
    expect(pausedRow.update).toHaveBeenCalledWith(expect.objectContaining({ status: 3 }));
    expect(pauseRes.status).toHaveBeenCalledWith(200);

    const resumedRow = { status: 3, update: jest.fn().mockResolvedValue({}) };
    CompanionProfile.findByPk.mockResolvedValue(resumedRow);
    const resumeRes = mockRes();
    await adminController.resumeCompanionApplication(mockReq({ params: { id: '1' } }), resumeRes);
    expect(resumedRow.update).toHaveBeenCalledWith(expect.objectContaining({ status: 2 }));
    expect(resumeRes.status).toHaveBeenCalledWith(200);

    // 审核中/未通过的申请不能直接暂停
    CompanionProfile.findByPk.mockResolvedValue({ status: 1, update: jest.fn() });
    const bad = mockRes();
    await adminController.pauseCompanionApplication(mockReq({ params: { id: '1' } }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    CompanionProfile.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.resumeCompanionApplication(mockReq({ params: { id: '1' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);
  });

  it('业务申请暂停开关只切换开关，不改搭子状态', async () => {
    SystemSettings.findOne.mockResolvedValue({ key: 'companionAllPaused', value: 'true' });
    const getRes = mockRes();
    await adminController.getCompanionGlobalStatus(mockReq(), getRes);
    expect(getRes.status).toHaveBeenCalledWith(200);
    expect(getRes.json.mock.calls[0][0].data).toEqual({ paused: true });

    SystemSettings.upsert.mockResolvedValue([{}]);
    const pauseRes = mockRes();
    await adminController.setCompanionGlobalStatus(mockReq({ body: { paused: true } }), pauseRes);
    expect(pauseRes.status).toHaveBeenCalledWith(200);
    // 暂停业务申请不触碰已通过搭子的状态，接单功能不受影响
    expect(CompanionProfile.update).not.toHaveBeenCalled();
    expect(SystemSettings.upsert).toHaveBeenCalledWith(expect.objectContaining({ key: 'companionAllPaused', value: 'true' }));
    // 强操作留痕：记录操作人、动作与新的语义
    expect(AdminOperationLog.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'companion_global_pause',
      target: 'companion',
      detail: expect.stringContaining('不再接收新的入驻申请')
    }));

    const resumeRes = mockRes();
    await adminController.setCompanionGlobalStatus(mockReq({ body: { paused: false } }), resumeRes);
    expect(resumeRes.status).toHaveBeenCalledWith(200);
    expect(AdminOperationLog.create).toHaveBeenLastCalledWith(expect.objectContaining({
      action: 'companion_global_resume'
    }));
    expect(CompanionProfile.update).not.toHaveBeenCalled();
    expect(SystemSettings.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'companionAllPaused', value: 'false' }));
  });

  it('getAdminOperationLogs 返回日志并映射操作人与时间', async () => {
    AdminOperationLog.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{
        id: 1, admin_id: 0, admin_name: '', action: 'companion_global_pause',
        target: 'companion', detail: '开启全局暂停：已通过→已暂停 99 条', ip: '127.0.0.1', create_time: 1700000000
      }]
    });
    const res = mockRes();
    await adminController.getAdminOperationLogs(mockReq({ query: { page: '1', pageSize: '20' } }), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.list[0]).toMatchObject({
      action: 'companion_global_pause',
      adminName: 'admin',
      createTime: 1700000000000
    });
    expect(data.pagination).toMatchObject({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
  });

  // ============ 系统设置 / 统计 ============
  it('getSystemSettings merges db values', async () => {
    SystemSettings.findAll.mockResolvedValue([
      { key: 'siteName', value: 'X' },
      { key: 'giftEnabled', value: 'true' },
      { key: 'withdrawMinAmount', value: '100' },
      { key: 'siteLogo', value: '' }
    ]);
    const res = mockRes();
    await adminController.getSystemSettings(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.siteName).toBe('X');
    expect(data.giftEnabled).toBe(true);
    expect(data.withdrawMinAmount).toBe(100);
  });

  it('getSystemSettings falls back to defaults on db error', async () => {
    SystemSettings.findAll.mockRejectedValue(new Error('db'));
    const res = mockRes();
    await adminController.getSystemSettings(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data._dbFallback).toBe(true);
  });

  it('updateSystemSettings upserts each key', async () => {
    SystemSettings.upsert.mockResolvedValue([{}, 1]);
    const res = mockRes();
    await adminController.updateSystemSettings(mockReq({ body: { registerEnabled: true, shareEnabled: 'false', siteName: 'X' } }), res);
    expect(SystemSettings.upsert).toHaveBeenCalledTimes(3);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('getSystemSettings 默认开启第三方登录（微信/QQ）', async () => {
    SystemSettings.findAll.mockResolvedValue([]);
    const res = mockRes();
    await adminController.getSystemSettings(mockReq(), res);
    const data = res.json.mock.calls[0][0].data;
    expect(data.wechatLoginEnabled).toBe(true);
    expect(data.qqLoginEnabled).toBe(true);
  });

  it('getSystemSettings 默认开启支付宝 / 微信支付', async () => {
    SystemSettings.findAll.mockResolvedValue([]);
    const res = mockRes();
    await adminController.getSystemSettings(mockReq(), res);
    const data = res.json.mock.calls[0][0].data;
    expect(data.alipayEnabled).toBe(true);
    expect(data.wechatPayEnabled).toBe(true);
  });

  it('updateSystemSettings 支持支付方式开关，并按布尔值归一化写入', async () => {
    SystemSettings.upsert.mockResolvedValue([{}, 1]);
    const res = mockRes();
    await adminController.updateSystemSettings(mockReq({ body: { alipayEnabled: false, wechatPayEnabled: 'true' } }), res);
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'alipayEnabled', value: 'false', group: 'system' });
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'wechatPayEnabled', value: 'true', group: 'system' });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('updateSystemSettings 支持第三方登录开关，并按布尔值归一化写入', async () => {
    SystemSettings.upsert.mockResolvedValue([{}, 1]);
    const res = mockRes();
    await adminController.updateSystemSettings(mockReq({ body: { wechatLoginEnabled: false, qqLoginEnabled: 'true' } }), res);
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'wechatLoginEnabled', value: 'false', group: 'system' });
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'qqLoginEnabled', value: 'true', group: 'system' });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('getSystemSettings 默认开启实名认证、默认不自动通过', async () => {
    SystemSettings.findAll.mockResolvedValue([]);
    const res = mockRes();
    await adminController.getSystemSettings(mockReq(), res);
    const data = res.json.mock.calls[0][0].data;
    expect(data.realNameEnabled).toBe(true);
    expect(data.realNameAutoApprove).toBe(false);
  });

  it('updateSystemSettings 支持实名认证开关，并按布尔值归一化写入', async () => {
    SystemSettings.upsert.mockResolvedValue([{}, 1]);
    const res = mockRes();
    await adminController.updateSystemSettings(mockReq({ body: { realNameEnabled: false, realNameAutoApprove: 'true' } }), res);
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'realNameEnabled', value: 'false', group: 'system' });
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'realNameAutoApprove', value: 'true', group: 'system' });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('getSystemSettings 默认礼物/通话/付费内容分成为 0.7', async () => {
    SystemSettings.findAll.mockResolvedValue([]);
    const res = mockRes();
    await adminController.getSystemSettings(mockReq(), res);
    const data = res.json.mock.calls[0][0].data;
    expect(data.gift_commission_rate).toBe(0.7);
    expect(data.call_commission_rate).toBe(0.7);
    expect(data.media_income_rate).toBe(0.7);
  });

  it('updateSystemSettings 接受 gift/call/media 分成写入', async () => {
    SystemSettings.upsert.mockResolvedValue([{}, 1]);
    const res = mockRes();
    await adminController.updateSystemSettings(mockReq({
      body: { gift_commission_rate: 0.5, call_commission_rate: 0.6, media_income_rate: 0.8 }
    }), res);
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'gift_commission_rate', value: '0.5', group: 'system' });
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'call_commission_rate', value: '0.6', group: 'system' });
    expect(SystemSettings.upsert).toHaveBeenCalledWith({ key: 'media_income_rate', value: '0.8', group: 'system' });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('updateSystemSettings maps db error to 500', async () => {
    SystemSettings.upsert.mockRejectedValue(new Error('db'));
    const res = mockRes();
    await adminController.updateSystemSettings(mockReq({ body: { siteName: 'X' } }), res);
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('getDashboardStats aggregates counts', async () => {
    User.count.mockResolvedValue(5);
    GameOrder.count.mockResolvedValue(2);
    GameOrder.sum.mockResolvedValueOnce('12.5').mockResolvedValueOnce('88');
    Withdraw.sum.mockResolvedValue('100');
    Withdraw.count.mockResolvedValue(1);
    GiftLog.sum.mockResolvedValue('50');
    Post.count.mockResolvedValue(3);
    const res = mockRes();
    await adminController.getDashboardStats(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.totalUsers).toBe(5);
    expect(data.totalWithdraws).toBe(100);
    expect(data.todayIncome).toBe(12.5);
    expect(data.totalIncome).toBe(88);
  });

  it('getDashboardTrend fills every day in the requested range', async () => {
    const sequelize = require('../../../src/config/mysql');
    const pad = (n) => String(n).padStart(2, '0');
    const today = new Date();
    const dayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    sequelize.query
      .mockResolvedValueOnce([{ day: dayKey, total: 3 }])
      .mockResolvedValueOnce([{ day: dayKey, total: '12.5' }]);
    const res = mockRes();
    await adminController.getDashboardTrend(mockReq({ query: { days: '7' } }), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.days).toBe(7);
    expect(data.dates).toHaveLength(7);
    expect(data.newUsers).toHaveLength(7);
    expect(data.income).toHaveLength(7);
    expect(data.newUsers[6]).toBe(3);
    expect(data.income[6]).toBe(12.5);
  });

  it('getDashboardTrend clamps days into 1~30 and maps db error to 500', async () => {
    const sequelize = require('../../../src/config/mysql');
    sequelize.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const res = mockRes();
    await adminController.getDashboardTrend(mockReq({ query: { days: '999' } }), res);
    expect(res.json.mock.calls[0][0].data.days).toBe(30);

    sequelize.query.mockRejectedValueOnce(new Error('db'));
    const errRes = mockRes();
    await adminController.getDashboardTrend(mockReq(), errRes);
    expect(errRes.status).toHaveBeenCalledWith(500);
  });

  it('getDashboardStats maps error to 500', async () => {
    User.count.mockRejectedValue(new Error('db'));
    const res = mockRes();
    await adminController.getDashboardStats(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('getFinanceStats aggregates finance data', async () => {
    OrderChong.sum.mockResolvedValue('10');
    OrderChong.count.mockResolvedValue(2);
    Withdraw.sum.mockResolvedValue('20');
    Withdraw.count.mockResolvedValue(1);
    GameOrder.sum.mockResolvedValue('30');
    sequelize.query.mockResolvedValue([{ v: 99 }]);
    const res = mockRes();
    await adminController.getFinanceStats(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.totalRecharge).toBe(10);
    expect(data.totalGift).toBe(99);
    expect(data.totalVip).toBe(99);
    expect(data.totalCard).toBe(99);
  });

  it('getFinanceStats maps error to 500', async () => {
    OrderChong.sum.mockRejectedValue(new Error('db'));
    const res = mockRes();
    await adminController.getFinanceStats(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(500);
  });

  // ============ 卡密 ============
  it('createCard validates faceValue and creates cards', async () => {
    const bad = mockRes();
    await adminController.createCard(mockReq({ body: { faceValue: 0 } }), bad);
    expect(bad.status).toHaveBeenCalledWith(400);

    Card.findOne.mockResolvedValue(null);
    Card.create.mockResolvedValue(row({ id: 9, card_no: 'DK9', card_password: 'PW9', card_key: '1234567890123456789012345', value: '10', coin_amount: 100 }));
    const ok = mockRes();
    await adminController.createCard(mockReq({ body: { faceValue: 10, coinAmount: 100, count: 2, adminId: 1, adminName: 'a' } }), ok);
    expect(Card.create).toHaveBeenCalledTimes(2);
    expect(ok.status).toHaveBeenCalledWith(200);
    // 回归：卡密充值依赖 card_key，落库必须是 25 位密钥
    expect(Card.create.mock.calls[0][0].card_key).toMatch(/^\d{25}$/);
    // 回归：返回给管理端的 cardKey 必须是密钥本身，而非「卡号+密码」拼接
    const created = ok.json.mock.calls[0][0];
    expect(created.data.list[0].cardKey).toMatch(/^\d{25}$/);
    expect(created.data.list[0].cardKey).not.toBe('DK9PW9');
  });

  // 审计 C-3：卡号/密码/密钥改为 crypto 生成，且唯一性检查同时覆盖卡号
  it('createCard generates crypto-safe identifiers and checks both for duplicates', async () => {
    const { Op } = require('sequelize');
    Card.findOne.mockResolvedValue(null);
    Card.create.mockResolvedValue(row({ id: 10, value: '10', coin_amount: 100 }));
    await adminController.createCard(mockReq({ body: { faceValue: 10, coinAmount: 100, count: 2 } }), mockRes());

    const [a, b] = [Card.create.mock.calls[0][0], Card.create.mock.calls[1][0]];
    const ALPHABET = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/;
    // 卡号不再以 Date.now() 的 base36 开头（那会把可预测性交给发卡时间）
    expect(a.card_no).toMatch(/^DK[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{14}$/);
    expect(a.card_no.slice(2)).toMatch(ALPHABET);
    expect(a.card_password).toMatch(ALPHABET);
    expect(a.card_password).toHaveLength(12);
    expect(a.card_key).toMatch(/^\d{25}$/);
    // 两张卡的三件套都必须不同
    expect(b.card_no).not.toBe(a.card_no);
    expect(b.card_password).not.toBe(a.card_password);
    expect(b.card_key).not.toBe(a.card_key);
    // 查重一条查询覆盖卡号与密钥两列
    const where = Card.findOne.mock.calls[0][0].where;
    expect(where[Op.or].map((c) => Object.keys(c)[0]).sort()).toEqual(['card_key', 'card_no']);
  });

  it('deleteCard validates status', async () => {
    Card.findByPk.mockResolvedValue(null);
    const missing = mockRes();
    await adminController.deleteCard(mockReq({ params: { id: '1' } }), missing);
    expect(missing.status).toHaveBeenCalledWith(404);

    Card.findByPk.mockResolvedValue(row({ status: 1 }));
    const used = mockRes();
    await adminController.deleteCard(mockReq({ params: { id: '1' } }), used);
    expect(used.status).toHaveBeenCalledWith(400);

    Card.findByPk.mockResolvedValue(row({ status: 0 }));
    const ok = mockRes();
    await adminController.deleteCard(mockReq({ params: { id: '1' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);
  });

  it('clearCards handles empty, filtered and error cases', async () => {
    Card.count.mockResolvedValue(0);
    const empty = mockRes();
    await adminController.clearCards(mockReq({ body: {} }), empty);
    expect(empty.status).toHaveBeenCalledWith(200);

    Card.count.mockResolvedValue(3);
    Card.destroy.mockResolvedValue(3);
    const ok = mockRes();
    await adminController.clearCards(mockReq({ body: { status: '0', adminId: '1', beforeTime: '1700000000' } }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    Card.count.mockRejectedValue(new Error('db'));
    const err = mockRes();
    await adminController.clearCards(mockReq({ body: {} }), err);
    expect(err.status).toHaveBeenCalledWith(500);
  });

  it('getCardAdminOptions merges admins and roles', async () => {
    Admin.findAll.mockResolvedValue([{ id: 1, username: 'a', nickname: 'n' }]);
    AdminRole.findAll.mockResolvedValue([{ id: 2, username: 'r', name: 'role' }]);
    const res = mockRes();
    await adminController.getCardAdminOptions(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data.list.length).toBe(2);

    Admin.findAll.mockRejectedValue(new Error('db'));
    const err = mockRes();
    await adminController.getCardAdminOptions(mockReq(), err);
    expect(err.status).toHaveBeenCalledWith(500);
  });

  it('getCardAdminStats groups by admin and type', async () => {
    Card.findAll
      .mockResolvedValueOnce([{ admin_id: 1, admin_name: 'a', total: '3', unused: '1', used: '1', expired: '1' }])
      .mockResolvedValueOnce([
        { admin_id: 1, value: '10', coin_amount: '100', status: 0, cnt: '1' },
        { admin_id: 1, value: '10', coin_amount: '100', status: 1, cnt: '1' },
        { admin_id: 1, value: '10', coin_amount: '100', status: 2, cnt: '1' }
      ]);
    Admin.findAll.mockResolvedValue([{ id: 1, username: 'a', nickname: 'n' }, { id: 2, username: 'b', nickname: 'm' }]);
    AdminRole.findAll.mockResolvedValue([{ id: 2, username: 'role', name: '角色账号' }]);
    const res = mockRes();
    await adminController.getCardAdminStats(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.list[0].username).toBe('a');
    expect(data.list[0].types[0].total).toBe(3);
    // 没有密卡的管理员/角色账号也要返回，统计为 0
    const zero = data.list.find(a => a.adminId === 2);
    expect(zero).toMatchObject({ total: 0, unused: 0, used: 0, expired: 0 });
    expect(data.list.some(a => a.adminId === 100002)).toBe(true);

    Card.findAll.mockReset();
    Card.findAll.mockRejectedValue(new Error('db'));
    const err = mockRes();
    await adminController.getCardAdminStats(mockReq(), err);
    expect(err.status).toHaveBeenCalledWith(500);
  });

  it('getCardAdminStats withCards=1 附带逐张卡密明细', async () => {
    Card.findAll
      .mockResolvedValueOnce([{ admin_id: 1, admin_name: 'a', total: '1', unused: '1', used: '0', expired: '0' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{
        id: 9, card_no: 'DK123456', card_key: '9876543210987654321098765',
        value: '10', coin_amount: '100', status: 0, admin_id: 1, create_time: 1700000000, use_time: 0
      }]);
    Admin.findAll.mockResolvedValue([{ id: 1, username: 'a', nickname: 'n' }]);
    AdminRole.findAll.mockResolvedValue([]);
    const res = mockRes();
    await adminController.getCardAdminStats(mockReq({ query: { withCards: '1' } }), res);
    expect(res.status).toHaveBeenCalledWith(200);
    const data = res.json.mock.calls[0][0].data;
    expect(data.cards).toHaveLength(1);
    expect(data.cards[0]).toMatchObject({
      cardNo: 'DK123456',
      cardKey: '9876543210987654321098765',
      faceValue: 10,
      coinAmount: 100,
      status: 0,
      adminId: 1
    });
  });

  it('getVirtualUserList and chat history map results', async () => {
    virtualUserService.getAllVirtualUsers.mockResolvedValue({ list: [], total: 0 });
    const ok = mockRes();
    await adminController.getVirtualUserList(mockReq({ query: {} }), ok);
    expect(ok.status).toHaveBeenCalledWith(200);

    virtualUserService.getAllVirtualUsers.mockRejectedValue(new Error('bad'));
    const err = mockRes();
    await adminController.getVirtualUserList(mockReq({ query: {} }), err);
    expect(err.status).toHaveBeenCalledWith(500);
  });
});

describe('Controller - Admin 红包记录', () => {
  it('getRedPacketList passes query to the service', async () => {
    giftService.listRedPackets.mockResolvedValue({ list: [{ id: 9 }], pagination: { total: 1 } });
    const res = mockRes();
    await adminController.getRedPacketList(mockReq({ query: { page: '1', pageSize: '20' } }), res);

    expect(giftService.listRedPackets).toHaveBeenCalledWith({ page: '1', pageSize: '20' });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('getRedPacketDetail maps a missing packet to 404', async () => {
    giftService.getRedPacketDetail.mockRejectedValue(new Error('红包不存在'));
    const res = mockRes();
    await adminController.getRedPacketDetail(mockReq({ params: { id: '9' } }), res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('deleteRedPacket maps unclaimed balance to 422 and honors force', async () => {
    giftService.deleteRedPacket.mockRejectedValueOnce(new Error('红包仍有未领取余额，确认删除将不再回补资金，请显式强制删除'));
    const res = mockRes();
    await adminController.deleteRedPacket(mockReq({ params: { id: '9' } }), res);
    expect(res.status).toHaveBeenCalledWith(422);

    giftService.deleteRedPacket.mockResolvedValueOnce({ id: 9, deletedLogs: 1 });
    const ok = mockRes();
    await adminController.deleteRedPacket(mockReq({ params: { id: '9' }, query: { force: '1' } }), ok);
    expect(giftService.deleteRedPacket).toHaveBeenLastCalledWith('9', { force: true });
    expect(ok.status).toHaveBeenCalledWith(200);
  });
});
