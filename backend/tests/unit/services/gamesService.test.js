jest.mock('../../../src/models', () => {
  const model = () => ({
    findAll: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn(),
    findAndCountAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    destroy: jest.fn(),
    count: jest.fn(),
    sum: jest.fn(),
    increment: jest.fn(),
    decrement: jest.fn()
  });
  const User = model();
  User.sequelize = { transaction: jest.fn() };
  // 推荐位会合并「上热门」进行中的用户；默认无记录，保持既有推荐位断言不受影响
  const RecommendBoost = model();
  RecommendBoost.findAll.mockResolvedValue([]);
  return { Game: model(), CompanionProfile: model(), GameOrder: model(), User, SystemSettings: model(), UserPref: model(), RecommendBoost };
});
jest.mock('../../../src/config/mysql', () => ({ literal: jest.fn((s) => s), transaction: jest.fn(), query: jest.fn() }));
jest.mock('../../../src/services/settingsService', () => ({ getCommissionRate: jest.fn() }));
jest.mock('../../../src/utils/privacyPrefs', () => ({ getPrivacyPrefsForUsers: jest.fn(), getPriorityUserIds: jest.fn() }));
jest.mock('../../../src/utils/presence', () => ({ getPublicOnlineMap: jest.fn() }));
jest.mock('../../../src/services/notificationCenterService', () => ({ create: jest.fn() }));

const { getPrivacyPrefsForUsers, getPriorityUserIds } = require('../../../src/utils/privacyPrefs');
const { getPublicOnlineMap } = require('../../../src/utils/presence');
const notificationCenterService = require('../../../src/services/notificationCenterService');

const gamesService = require('../../../src/services/gamesService');
const { Game, CompanionProfile, GameOrder, User, SystemSettings, UserPref, RecommendBoost } = require('../../../src/models');
const sequelize = require('../../../src/config/mysql');
const { Op } = require('sequelize');
const { getCommissionRate } = require('../../../src/services/settingsService');

const txn = () => ({ commit: jest.fn().mockResolvedValue(true), rollback: jest.fn().mockResolvedValue(true) });

describe('Service - GamesService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    User.sequelize.transaction.mockResolvedValue(txn());
    getCommissionRate.mockResolvedValue(0.7);
    SystemSettings.findOne.mockResolvedValue(null);
    CompanionProfile.findAll.mockResolvedValue([]);
    CompanionProfile.findOne.mockResolvedValue(null);
    getPrivacyPrefsForUsers.mockResolvedValue({});
    getPriorityUserIds.mockResolvedValue(new Set());
    getPublicOnlineMap.mockResolvedValue({});
    Game.findByPk.mockResolvedValue({ id: 1, name: '王者' });
  });

  it('getCategories maps active games', async () => {
    Game.findAll.mockResolvedValue([{ id: 1, name: '王者', image: 'i', image_bg: 'b', service_type: 'online' }]);
    const list = await gamesService.getCategories();
    expect(list[0]).toEqual({ gameId: 1, gameName: '王者', serviceType: 'online', icon: 'i', image: 'i', backgroundImage: 'b' });
  });

  it('getCompanions applies serviceType filter and sort order', async () => {
    CompanionProfile.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
    await gamesService.getCompanions(1, 1, 10, { serviceType: 'offline', sort: 'new' });
    const query = CompanionProfile.findAndCountAll.mock.calls[0][0];
    expect(query.where).toEqual({ status: 2, game_id: 1, service_type: 'offline' });
    expect(query.order[0][0]).toBe('create_time');
  });

  it('getOfflineServices 每个服务有独立 gameId（支持同用户申请多个线下服务）', async () => {
    // 模拟：每个 name 在 xn_game 表里有独立 id
    Game.findOne.mockImplementation(({ where }) => {
      const map = {
        '逛街购物': { id: 7, name: '逛街购物' },
        '看电影': { id: 8, name: '看电影' },
        '美食探店': { id: 9, name: '美食探店' },
        '密室逃脱': { id: 10, name: '密室逃脱' },
        '运动健身': { id: 11, name: '运动健身' },
        '羽毛球': { id: 12, name: '羽毛球' },
        '跑步陪练': { id: 13, name: '跑步陪练' },
        '篮球': { id: 14, name: '篮球' }
      };
      return Promise.resolve(map[where.name] || null);
    });
    const list = await gamesService.getOfflineServices();
    expect(list).toHaveLength(8);
    // 关键断言：8 个线下服务的 gameId 互不相同
    const ids = list.map(i => i.gameId);
    expect(new Set(ids).size).toBe(8);
    expect(list[0].serviceId).toBe(201);
    expect(list[0].gameId).toBe(7);
    expect(list[1].serviceId).toBe(202);
    expect(list[1].gameId).toBe(8);
  });

  describe('getCompanions', () => {
    it('maps companions with and without game filter', async () => {
      CompanionProfile.findAndCountAll.mockResolvedValue({
        count: 1,
        rows: [{ user_id: 2, game_id: 1, price: '30', tags: 'a,b', voice_intro: 'v', voice_time: 5, order_num: 3, star: '4.5', pingjia_num: 2,
        city: '沪', skill_level: 'god', zone: 'china-east', position: 'mid', play_type: 'carry', service_type: 'offline' }]
      });
      User.findByPk.mockResolvedValue({ id: 2, nickname: 'n', avatar: 'a', city: 'c', fans_num: 9, sex: 1 });

      const result = await gamesService.getCompanions(1, 1, 10);
      expect(result.total).toBe(1);
      expect(result.list[0].tags).toEqual(['a', 'b']);
      // 前端 ChatUsers 性别筛选读 sex（0=未设置 1=男 2=女）
      expect(result.list[0].sex).toBe(1);
      // P1-9：列表返回入驻资料字段
      expect(result.list[0]).toMatchObject({ skillLevel: 'god', zone: 'china-east', position: 'mid', playType: 'carry' });
      // 线上/线下筛选页的卡片需要显示真实服务类型（缺省回落 online）
      expect(result.list[0].serviceType).toBe('offline');
      expect(CompanionProfile.findAndCountAll.mock.calls[0][0].where.game_id).toBe(1);

      await gamesService.getCompanions(null, 1, 10);
      // 无 gameId 的默认列表走去重路径：先按 user_id 去重，再取每用户最优档案
      expect(CompanionProfile.findAll.mock.calls[0][0].where.game_id).toBeUndefined();

      // 在线状态由 socket 会话 + 隐私可见性批量计算
      getPublicOnlineMap.mockResolvedValue({ 2: true });
      const onlineResult = await gamesService.getCompanions(1, 1, 10);
      expect(getPublicOnlineMap).toHaveBeenCalledWith([2]);
      expect(onlineResult.list[0].online).toBe(true);
      getPublicOnlineMap.mockResolvedValue({ 2: false });
      const offlineResult = await gamesService.getCompanions(1, 1, 10);
      expect(offlineResult.list[0].online).toBe(false);
    });

    it('tolerates missing users', async () => {
      CompanionProfile.findAll.mockResolvedValue([{ user_id: 2 }]);
      CompanionProfile.findOne.mockResolvedValue({ user_id: 2, game_id: 1, price: '30', tags: null, order_num: 0, star: '0', pingjia_num: 0 });
      User.findByPk.mockResolvedValue(null);
      const result = await gamesService.getCompanions(null, 1, 10);
      expect(result.list[0].nickname).toBe('');
      expect(result.list[0].tags).toEqual([]);
      // 用户不存在/未填性别时统一回落 0，避免前端出现 undefined
      expect(result.list[0].sex).toBe(0);
    });

    it('无 gameId 时按 user_id 去重：同一用户多份档案只下发一次（取排序最优档案）', async () => {
      // 用户 7 有两份档案（星值 5/3），用户 8 一份：旧逻辑第 1 页会把 7 重复下发
      CompanionProfile.findAll.mockResolvedValue([
        { user_id: 7 }, { user_id: 7 }, { user_id: 8 }
      ]);
      const bestProfiles = {
        7: { user_id: 7, game_id: 1, price: '30', tags: null, order_num: 9, star: '5', pingjia_num: 1 },
        8: { user_id: 8, game_id: 1, price: '20', tags: null, order_num: 1, star: '4', pingjia_num: 1 }
      };
      CompanionProfile.findOne.mockImplementation(({ where }) => Promise.resolve(bestProfiles[where.user_id] || null));
      User.findByPk.mockImplementation((id) => Promise.resolve({ id, nickname: 'n' + id }));

      const result = await gamesService.getCompanions(null, 1, 10);

      expect(result.total).toBe(2);
      expect(result.list.map(c => c.userId)).toEqual([7, 8]);
      expect(CompanionProfile.findAndCountAll).not.toHaveBeenCalled();
      // 分页在去重后的用户序列上进行
      const page2 = await gamesService.getCompanions(null, 2, 1);
      expect(page2.list.map(c => c.userId)).toEqual([8]);
    });
  });

  describe('getHotRecommendCompanions', () => {
    it('按热度合并口号用户与搭子，普通用户回落口号标签、搭子沿用档案', async () => {
      // SQL 已按热度降序排好：5 号(普通用户) 在前，6 号(搭子) 在后
      sequelize.query.mockResolvedValue([[
        { id: 5, nickname: 'A', avatar: 'a', city: '京', sex: 1, fans_num: 10, vip: 0, vip_expire_time: 0, heat: 25 },
        { id: 6, nickname: 'B', avatar: 'b', city: '沪', sex: 2, fans_num: 3, vip: 1, vip_expire_time: 9999999999, heat: 3 }
      ]]);
      CompanionProfile.findAll.mockResolvedValue([
        { user_id: 6, game_id: 1, price: '20', tags: 'x,y', service_type: 'online', city: '沪', order_num: 2, star: '4.5', pingjia_num: 1 }
      ]);
      UserPref.findAll.mockResolvedValue([
        { user_id: 5, data: JSON.stringify({ profileExtra: { slogans: ['真诚交友', '  '] } }) }
      ]);
      getPublicOnlineMap.mockResolvedValue({ 5: true });

      const result = await gamesService.getHotRecommendCompanions();
      expect(result.total).toBe(2);
      // 普通用户：tags 用交友口号（空白项被剔除）、servicePrice 回落 0、VIP 按有效期判定
      expect(result.list[0]).toMatchObject({ userId: 5, servicePrice: 0, tags: ['真诚交友'], slogans: ['真诚交友'], online: true, vip: false, heat: 25 });
      // 搭子：沿用档案标签与价格，未过期 VIP 为 true
      expect(result.list[1]).toMatchObject({ userId: 6, servicePrice: 20, tags: ['x', 'y'], vip: true });
      // 热度 SQL：粉丝数 + 动态获赞数，推荐池为口号用户 ∪ 审核搭子
      const sql = sequelize.query.mock.calls[0][0];
      expect(sql).toContain('xn_post');
      expect(sql).toContain('profileExtra');
      expect(sql).toContain('xn_companion_profile');
    });

    it('推荐池为空时直接返回空列表，不再查档案与口号', async () => {
      sequelize.query.mockResolvedValue([[]]);
      const result = await gamesService.getHotRecommendCompanions();
      expect(result).toEqual({ total: 0, list: [] });
      expect(CompanionProfile.findAll).not.toHaveBeenCalled();
      expect(UserPref.findAll).not.toHaveBeenCalled();
    });
  });

  describe('getHomeRecommendCompanions', () => {
    it('未配置推荐位时返回 configured=false，不查用户表', async () => {
      SystemSettings.findOne.mockResolvedValue(null);
      const result = await gamesService.getHomeRecommendCompanions(1, 6);
      expect(result).toEqual({ configured: false, total: 0, list: [] });
      expect(User.findAll).not.toHaveBeenCalled();
    });

    it('按配置顺序分页下发，封禁用户剔除，搭子沿用档案字段', async () => {
      // 配置顺序 8 在前 7 在后；9 已封禁（status≠1 不落查询结果）被剔除
      SystemSettings.findOne.mockResolvedValue({ key: 'home_recommend_users', value: JSON.stringify([8, 7, 9]) });
      User.findAll.mockResolvedValue([
        { id: 7, nickname: 'B', avatar: 'b', city: '沪', sex: 2, fans_num: 3, vip: 1, vip_expire_time: 9999999999 },
        { id: 8, nickname: 'A', avatar: 'a', city: '京', sex: 1, fans_num: 5, vip: 0, vip_expire_time: 0 }
      ]);
      CompanionProfile.findAll.mockResolvedValue([
        { user_id: 7, game_id: 1, price: '66', tags: '王者', service_type: 'online', city: '沪', order_num: 1, star: '5', pingjia_num: 1 }
      ]);
      UserPref.findAll.mockResolvedValue([]);
      getPublicOnlineMap.mockResolvedValue({ 8: true });

      const result = await gamesService.getHomeRecommendCompanions(1, 6);
      expect(result.configured).toBe(true);
      expect(result.total).toBe(2);
      // 顺序按配置而非查询返回序：8 在前
      expect(result.list.map(u => u.userId)).toEqual([8, 7]);
      expect(result.list[0]).toMatchObject({ nickname: 'A', online: true, servicePrice: 0 });
      expect(result.list[1]).toMatchObject({ nickname: 'B', servicePrice: 66, tags: ['王者'], vip: true });
      // 只查有效用户
      expect(User.findAll.mock.calls[0][0].where.status).toBe(1);
    });

    it('手动推荐优先于上热门，且去重不重复下发', async () => {
      SystemSettings.findOne.mockResolvedValue({ key: 'home_recommend_users', value: JSON.stringify([8]) });
      RecommendBoost.findAll.mockResolvedValueOnce([{ user_id: 9 }]);
      User.findAll.mockResolvedValue([
        { id: 8, nickname: 'B', avatar: '', city: '', sex: 0, fans_num: 1, vip: 0, vip_expire_time: 0 },
        { id: 9, nickname: 'A', avatar: '', city: '', sex: 0, fans_num: 2, vip: 1, vip_expire_time: 9999999999 }
      ]);
      CompanionProfile.findAll.mockResolvedValue([]);
      UserPref.findAll.mockResolvedValue([]);

      const result = await gamesService.getHomeRecommendCompanions(1, 6);

      expect(result.configured).toBe(true);
      expect(result.list.map(u => u.userId)).toEqual([8, 9]);
      // 查询条件同时包含手动推荐与热门用户，手动推荐在前
      expect(User.findAll.mock.calls[0][0].where.id[Op.in]).toEqual([8, 9]);
    });

    it('分页切片在配置顺序上进行', async () => {
      SystemSettings.findOne.mockResolvedValue({ key: 'home_recommend_users', value: JSON.stringify([1, 2, 3, 4, 5, 6, 7]) });
      User.findAll.mockResolvedValue(
        [1, 2, 3, 4, 5, 6, 7].map(id => ({ id, nickname: 'u' + id, avatar: '', city: '', sex: 0, fans_num: 0, vip: 0, vip_expire_time: 0 }))
      );
      CompanionProfile.findAll.mockResolvedValue([]);
      UserPref.findAll.mockResolvedValue([]);

      const page2 = await gamesService.getHomeRecommendCompanions(2, 6);
      expect(page2.total).toBe(7);
      expect(page2.list.map(u => u.userId)).toEqual([7]);
    });
  });

  it('getPool lists bounty orders', async () => {
    GameOrder.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{ id: 1, order_no: 'O1', user_id: 2, game_id: 1, game_name: 'g', price: '10', num: 1, total_price: '10', remark: '', create_time: 1 }]
    });
    User.findByPk.mockResolvedValue({ id: 2, nickname: 'n', avatar: 'a' });

    const result = await gamesService.getPool(1, 2, 1, 10);
    expect(result.total).toBe(1);
    expect(result.list[0].nickName).toBe('n');
    expect(GameOrder.findAndCountAll.mock.calls[0][0].where.game_id).toBe(2);
  });

  describe('grabOrder', () => {
    it('rejects missing, own, unverified and already grabbed orders', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.grabOrder(2, 1)).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, order_no: 'O1' });
      await expect(gamesService.grabOrder(2, 1)).rejects.toThrow('不能接自己发布的订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, order_no: 'O1', target_user_id: 0 });
      CompanionProfile.findOne.mockResolvedValue(null);
      await expect(gamesService.grabOrder(2, 1)).rejects.toThrow('您不是在线接单的搭子');

      CompanionProfile.findOne.mockResolvedValue({ status: 1 });
      await expect(gamesService.grabOrder(2, 1)).rejects.toThrow('您不是在线接单的搭子');

      CompanionProfile.findOne.mockResolvedValue({ status: 2 });
      User.findByPk.mockResolvedValue({ id: 2, nickname: 'n' });
      GameOrder.update.mockResolvedValue([0]);
      await expect(gamesService.grabOrder(2, 1)).rejects.toThrow('订单已被抢或已取消');
    });

    // P0：直单（target_user_id>0）不能被其他搭子从大厅抢走
    it('refuses to grab a directed order', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, order_no: 'O1', target_user_id: 5 });
      await expect(gamesService.grabOrder(2, 1)).rejects.toThrow('该订单已指定搭子，不可抢单');
      expect(GameOrder.update).not.toHaveBeenCalled();
    });

    it('grabs an order atomically', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, order_no: 'O1', target_user_id: 0 });
      CompanionProfile.findOne.mockResolvedValue({ status: 2 });
      User.findByPk.mockResolvedValue({ id: 2, nickname: 'n' });
      GameOrder.update.mockResolvedValue([1]);

      const result = await gamesService.grabOrder(2, 1);
      expect(result).toEqual({ orderId: 1, orderNo: 'O1' });
      expect(GameOrder.update.mock.calls[0][1].where).toMatchObject({ id: 1, status: 0, target_user_id: 0 });
      expect(notificationCenterService.create).toHaveBeenCalledWith(3, 'order', '订单已被接单', expect.any(String), { orderId: 1 });
    });
  });

  describe('acceptOrder / rejectOrder', () => {
    it('validates existence, ownership and status', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.acceptOrder(2, 1)).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, target_user_id: 5, status: 0 });
      await expect(gamesService.acceptOrder(2, 1)).rejects.toThrow('无权操作此订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 1 });
      await expect(gamesService.acceptOrder(2, 1)).rejects.toThrow('订单状态不正确');
    });

    it('accepts a directed order and notifies the user', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, order_no: 'O1', target_user_id: 2, status: 0 });
      GameOrder.update.mockResolvedValue([1]);
      await expect(gamesService.acceptOrder(2, 1)).resolves.toBe(true);
      expect(GameOrder.update.mock.calls[0][0]).toEqual({ status: 1, add_time: expect.anything() });
      expect(GameOrder.update.mock.calls[0][1].where).toEqual({ id: 1, target_user_id: 2, status: 0 });
      expect(notificationCenterService.create).toHaveBeenCalledWith(3, 'order', '搭子已接单', expect.any(String), { orderId: 1 });
    });

    it('refuses when the accept claim is lost', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, target_user_id: 2, status: 0 });
      GameOrder.update.mockResolvedValue([0]);
      await expect(gamesService.acceptOrder(2, 1)).rejects.toThrow('订单状态不正确');
      expect(notificationCenterService.create).not.toHaveBeenCalled();
    });

    it('rejects a directed order, refunds in full and notifies the user', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, order_no: 'O1', target_user_id: 2, status: 0, total_price: '60' });
      GameOrder.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      await expect(gamesService.rejectOrder(2, 1, '临时有事')).resolves.toEqual({ refundAmount: 60 });
      expect(GameOrder.update.mock.calls[0][0].status).toBe(4);
      expect(User.increment).toHaveBeenCalledWith('money', expect.objectContaining({ by: 60, where: { id: 3 } }));
      expect(notificationCenterService.create).toHaveBeenCalledWith(3, 'order', '搭子已拒单', expect.stringContaining('临时有事'), { orderId: 1, refundAmount: 60 });
    });

    it('rolls back when the reject claim is lost', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, target_user_id: 2, status: 0, total_price: '60' });
      GameOrder.update.mockResolvedValue([0]);
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      await expect(gamesService.rejectOrder(2, 1)).rejects.toThrow('订单状态不正确');
      expect(User.increment).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  describe('expirePendingOrders', () => {
    it('cancels stale pending orders, refunds and notifies', async () => {
      GameOrder.findAll.mockResolvedValue([
        { id: 21, user_id: 3, order_no: 'O21', total_price: '70', create_time: 1000 }
      ]);
      GameOrder.update.mockResolvedValue([1]);
      User.increment.mockResolvedValue([1]);
      await expect(gamesService.expirePendingOrders({ now: 100000, directTtl: 1800, poolTtl: 86400 })).resolves.toBe(1);
      expect(GameOrder.findAll).toHaveBeenCalled();
      expect(User.increment).toHaveBeenCalledWith('money', expect.objectContaining({ by: 70, where: { id: 3 } }));
      expect(notificationCenterService.create).toHaveBeenCalledWith(3, 'order', '订单超时已取消', expect.any(String), { orderId: 21, refundAmount: 70 });
    });

    it('skips orders claimed by another request', async () => {
      GameOrder.findAll.mockResolvedValue([
        { id: 21, user_id: 3, order_no: 'O21', total_price: '70', create_time: 1000 }
      ]);
      GameOrder.update.mockResolvedValue([0]);
      await expect(gamesService.expirePendingOrders({ now: 100000, directTtl: 1800, poolTtl: 86400 })).resolves.toBe(0);
      expect(User.increment).not.toHaveBeenCalled();
      expect(notificationCenterService.create).not.toHaveBeenCalled();
    });
  });

  describe('startOrder', () => {
    it('validates order ownership and status', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.startOrder(2, 1)).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, target_user_id: 3, status: 1 });
      await expect(gamesService.startOrder(2, 1)).rejects.toThrow('无权操作此订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 0 });
      await expect(gamesService.startOrder(2, 1)).rejects.toThrow('订单状态不正确');
    });

    it('starts the order', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 1 });
      GameOrder.update.mockResolvedValue([1]);
      await expect(gamesService.startOrder(2, 1)).resolves.toBe(true);
      expect(GameOrder.update.mock.calls[0][0]).toEqual({ status: 2 });
      expect(GameOrder.update.mock.calls[0][1].where).toEqual({ id: 1, target_user_id: 2, status: 1 });
    });

    // 审计 H-7：条件更新落败（订单已被取消/申诉）时不得改写状态
    it('refuses to start when the status moved concurrently', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, target_user_id: 2, status: 1 });
      GameOrder.update.mockResolvedValue([0]);
      await expect(gamesService.startOrder(2, 1)).rejects.toThrow('订单状态不正确');
    });
  });

  describe('completeOrder', () => {
    it('validates ownership and status', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.completeOrder(2, 1)).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 2 });
      await expect(gamesService.completeOrder(2, 1)).rejects.toThrow('无权操作此订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 1 });
      await expect(gamesService.completeOrder(2, 1)).rejects.toThrow('订单状态不正确');
    });

    it('splits income with and without a companion profile', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 2, target_user_id: 3, total_price: '100' });
      GameOrder.update.mockResolvedValue([1]);
      CompanionProfile.findOne.mockResolvedValue({ income_total: 5, order_num: 1, update: jest.fn().mockResolvedValue(true) });
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);

      await expect(gamesService.completeOrder(2, 1)).resolves.toBe(true);
      expect(User.increment).toHaveBeenCalledTimes(2);
      // 先抢占 status=2 → 3，命中方才分账；分成比例在事务内读取
      expect(GameOrder.update.mock.calls[0][0].status).toBe(3);
      expect(GameOrder.update.mock.calls[0][1].where).toEqual({ id: 1, user_id: 2, status: 2 });
      expect(getCommissionRate).toHaveBeenCalledWith('order_commission_rate', 0.7, tx);

      CompanionProfile.findOne.mockResolvedValue(null);
      User.sequelize.transaction.mockResolvedValue(txn());
      await expect(gamesService.completeOrder(2, 1)).resolves.toBe(true);
    });

    // 审计 H-7：两个并发「完成订单」只有一个能命中条件更新，落败方不得再次分账
    it('refuses to split twice when the complete claim is lost', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 2, target_user_id: 3, total_price: '100' });
      GameOrder.update.mockResolvedValue([0]);
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);

      await expect(gamesService.completeOrder(2, 1)).rejects.toThrow('订单状态不正确');
      expect(User.increment).not.toHaveBeenCalled();
      expect(CompanionProfile.findOne).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });

    it('skips increments when there is no companion id', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 2, target_user_id: 0, companion_id: 0, total_price: '100' });
      GameOrder.update.mockResolvedValue([1]);
      CompanionProfile.findOne.mockResolvedValue(null);
      User.sequelize.transaction.mockResolvedValue(txn());

      await expect(gamesService.completeOrder(2, 1)).resolves.toBe(true);
      expect(User.increment).not.toHaveBeenCalled();
    });

    it('rolls back on failure', async () => {
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 2, target_user_id: 3, total_price: '100' });
      GameOrder.update.mockRejectedValue(new Error('db'));
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);

      await expect(gamesService.completeOrder(2, 1)).rejects.toThrow('db');
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  describe('appealOrder', () => {
    it('validates and appeals', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.appealOrder(2, 1)).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 1 });
      await expect(gamesService.appealOrder(2, 1)).rejects.toThrow('无权操作此订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 4 });
      await expect(gamesService.appealOrder(2, 1)).rejects.toThrow('当前订单状态不可申诉');

      // 重复申诉：订单已是申诉中(5)，前置校验直接拒绝，不会二次冲正
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 5 });
      await expect(gamesService.appealOrder(2, 1)).rejects.toThrow('当前订单状态不可申诉');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 1 });
      GameOrder.update.mockResolvedValue([1]);
      User.sequelize.transaction.mockResolvedValue(txn());
      await expect(gamesService.appealOrder(2, 1, 'reason')).resolves.toBe(true);
      expect(GameOrder.update.mock.calls[0][0].appeal_reason).toBe('reason');
      expect(GameOrder.update.mock.calls[0][1].where.user_id).toBe(2);
      expect(GameOrder.update.mock.calls[0][1].where.status[Op.in]).toEqual([1, 2, 3]);
    });

    // B-21：未完成单（1/2）申诉时平台仍托管全款，须在同一事务内退回用户 money
    it('refunds the held amount for unsettled orders (status 1/2)', async () => {
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 2, target_user_id: 3, total_price: '100' });
      GameOrder.update.mockResolvedValue([1]);

      await expect(gamesService.appealOrder(2, 1, '没提供服务')).resolves.toBe(true);
      expect(User.increment).toHaveBeenCalledTimes(1);
      expect(User.increment.mock.calls[0][0]).toBe('money');
      expect(User.increment.mock.calls[0][1]).toEqual(expect.objectContaining({ by: 100, where: { id: 2 } }));
      // 未分账，不得触碰搭子 gift_money
      expect(User.decrement).not.toHaveBeenCalled();
      expect(tx.commit).toHaveBeenCalled();
    });

    // B-21：已完成单（3）搭子已按 amount 分账，申诉须先条件扣回搭子 gift_money 再退款给用户
    it('claws back companion gift_money for settled orders (status 3)', async () => {
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 3, target_user_id: 3, total_price: '100', amount: '70' });
      GameOrder.update.mockResolvedValue([1]);
      User.decrement.mockResolvedValue([[null, 1]]);

      await expect(gamesService.appealOrder(2, 1, '纠纷')).resolves.toBe(true);
      expect(User.decrement).toHaveBeenCalledTimes(1);
      expect(User.decrement.mock.calls[0][0]).toBe('gift_money');
      expect(User.decrement.mock.calls[0][1].by).toBe(70);
      expect(User.decrement.mock.calls[0][1].where.id).toBe(3);
      // 防负余额：where 带 gift_money >= 扣回额
      expect(User.decrement.mock.calls[0][1].where.gift_money[Op.gte]).toBe(70);
      expect(User.increment).toHaveBeenCalledTimes(1);
      expect(User.increment.mock.calls[0][1]).toEqual(expect.objectContaining({ by: 100, where: { id: 2 } }));
      expect(tx.commit).toHaveBeenCalled();
    });

    // B-21：搭子余额不足（已提现/已消费）时整笔回滚，不允许出现负 gift_money，
    // 也不得只退款不扣回造成平台资损
    it('rolls back entirely when companion balance is insufficient', async () => {
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 3, target_user_id: 3, total_price: '100', amount: '70' });
      GameOrder.update.mockResolvedValue([1]);
      User.decrement.mockResolvedValue([[null, 0]]);

      await expect(gamesService.appealOrder(2, 1, '纠纷')).rejects.toThrow('搭子账户余额不足');
      expect(User.increment).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
      expect(tx.commit).not.toHaveBeenCalled();
    });

    // B-21：并发申诉/状态迁移交错时条件更新落败方整笔回滚，不得退款
    it('refuses when the appeal claim is lost', async () => {
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 1, total_price: '50' });
      GameOrder.update.mockResolvedValue([0]);
      await expect(gamesService.appealOrder(2, 1, 'reason')).rejects.toThrow('当前订单状态不可申诉');
      expect(User.increment).not.toHaveBeenCalled();
      expect(User.decrement).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });

    it('rolls back on db failure', async () => {
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 1, total_price: '50' });
      GameOrder.update.mockRejectedValue(new Error('db'));
      await expect(gamesService.appealOrder(2, 1, 'reason')).rejects.toThrow('db');
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  describe('cancelOrder', () => {
    it('validates role and status', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.cancelOrder(2, 1, 'user')).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 0 });
      await expect(gamesService.cancelOrder(2, 1, 'user')).rejects.toThrow('无权操作此订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 1, target_user_id: 3, status: 0 });
      await expect(gamesService.cancelOrder(2, 1, 'companion')).rejects.toThrow('无权操作此订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 2, status: 3 });
      await expect(gamesService.cancelOrder(2, 1, 'user')).rejects.toThrow('订单无法取消');
    });

    it('refunds and commits', async () => {
      const update = jest.fn().mockResolvedValue(true);
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 2, status: 0, total_price: '50', update });
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      User.increment.mockResolvedValue([1]);
      // 审计 B-02：取消改为事务内条件更新，affected=1 表示确实取消成功
      GameOrder.update.mockResolvedValue([1]);

      await expect(gamesService.cancelOrder(2, 1, 'user')).resolves.toBe(true);
      expect(GameOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: 4 }),
        expect.objectContaining({ where: expect.objectContaining({ status: expect.anything() }) })
      );
      expect(User.increment).toHaveBeenCalled();
      expect(tx.commit).toHaveBeenCalled();
    });

    it('rolls back on failure', async () => {
      GameOrder.update.mockRejectedValue(new Error('db'));
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, target_user_id: 2, status: 0, total_price: '50', update: jest.fn() });
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      await expect(gamesService.cancelOrder(2, 1, 'companion')).rejects.toThrow('db');
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  it('getOrders filters by role and status', async () => {
    GameOrder.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{ id: 1, order_no: 'O1', user_id: 2, target_user_id: 3, game_id: 1, game_name: 'g', price: '10', num: 1, total_price: '10', status: 1, create_time: 1 }]
    });
    User.findByPk.mockResolvedValue({ id: 3, nickname: 'n', avatar: 'a' });

    await gamesService.getOrders(2, 'companion', 1, 1, 10);
    expect(GameOrder.findAndCountAll.mock.calls[0][0].where.target_user_id).toBe(2);
    expect(GameOrder.findAndCountAll.mock.calls[0][0].where.status).toBe(1);

    await gamesService.getOrders(2, 'user', null, 1, 10);
    expect(GameOrder.findAndCountAll.mock.calls[1][0].where.user_id).toBe(2);
    expect(GameOrder.findAndCountAll.mock.calls[1][0].where.status).toBeUndefined();
  });

  describe('applyAsCompanion', () => {
    it('rejects pending and already-certified applications', async () => {
      CompanionProfile.findOne.mockResolvedValue({ status: 1 });
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a')).rejects.toThrow('申请正在审核中');

      CompanionProfile.findOne.mockResolvedValue({ status: 2 });
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a')).rejects.toThrow('您已经是认证搭子');
    });

    it('edit=true 修改已认证服务即时生效，保留认证状态(2)不触发复审', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 2, update, service_type: 'online' });

      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true })).resolves.toBe(true);
      // 产品口径：已上架服务的编辑免审核，状态保留 2(接单中) 不打回审核中
      expect(update.mock.calls[0][0].status).toBe(2);
    });

    it('updates an existing rejected application', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 0, update });
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a', { icon: 'i', description: 'd', voiceIntro: 'v', voiceTime: '5' })).resolves.toBe(true);
      expect(update).toHaveBeenCalled();
    });

    it('暂停业务申请时拒绝新申请与重新提交，但不影响已上架服务编辑', async () => {
      SystemSettings.findOne.mockResolvedValue({ value: 'true' });

      CompanionProfile.findOne.mockResolvedValue(null);
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a')).rejects.toThrow('业务申请已暂停');
      expect(CompanionProfile.create).not.toHaveBeenCalled();

      const rejectedUpdate = jest.fn();
      CompanionProfile.findOne.mockResolvedValue({ status: 0, update: rejectedUpdate });
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a')).rejects.toThrow('业务申请已暂停');
      expect(rejectedUpdate).not.toHaveBeenCalled();

      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 2, update, service_type: 'online' });
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true })).resolves.toBe(true);
    });

    it('creates a new application', async () => {
      CompanionProfile.findOne.mockResolvedValue(null);
      CompanionProfile.create.mockResolvedValue({ id: 1 });
      await expect(gamesService.applyAsCompanion(2, 1, 30, 'a')).resolves.toBe(true);
      expect(CompanionProfile.create).toHaveBeenCalled();
    });

    it('P1-9：新申请与编辑都落库 5 个入驻资料字段', async () => {
      const fields = { city: '上海', skillLevel: 'professional', zone: 'china-east', position: 'mid', playType: 'carry' };
      const expected = { city: '上海', skill_level: 'professional', zone: 'china-east', position: 'mid', play_type: 'carry' };

      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 2, update, service_type: 'online' });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true, ...fields });
      expect(update.mock.calls[0][0]).toMatchObject(expected);

      CompanionProfile.findOne.mockResolvedValue(null);
      CompanionProfile.create.mockResolvedValue({ id: 1 });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', fields);
      expect(CompanionProfile.create.mock.calls[0][0]).toMatchObject(expected);
    });

    it('P1-9：入驻字段去空白，空串/缺省存 NULL', async () => {
      CompanionProfile.findOne.mockResolvedValue(null);
      CompanionProfile.create.mockResolvedValue({ id: 1 });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { city: '  上海  ', skillLevel: '', zone: null });
      expect(CompanionProfile.create.mock.calls[0][0]).toMatchObject({ city: '上海', skill_level: null, zone: null });
    });

    it('P2：编辑未传 5 个入驻字段时沿用 existing，不清空已有资料', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({
        status: 2,
        update,
        service_type: 'online',
        city: '北京',
        skill_level: 'god',
        zone: 'china-north',
        position: 'top',
        play_type: 'carry'
      });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true });
      expect(update.mock.calls[0][0]).toMatchObject({
        city: '北京',
        skill_level: 'god',
        zone: 'china-north',
        position: 'top',
        play_type: 'carry',
        // 编辑已上架服务免审核：保留原状态(2)
        status: 2
      });
    });

    it('P2：编辑已暂停(status=3)的服务保留暂停状态，不触发复审', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 3, update, service_type: 'online' });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true });
      expect(update.mock.calls[0][0].status).toBe(3);
    });

    it('编辑审核中(1)/被拒(0)的档案，状态保持/回到审核中(1)', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 1, update, service_type: 'online' });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true });
      expect(update.mock.calls[0][0].status).toBe(1);

      CompanionProfile.findOne.mockResolvedValue({ status: 0, update, service_type: 'online' });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { edit: true });
      expect(update.mock.calls[1][0].status).toBe(1);
    });

    it('persists the submitted service type', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 0, update, service_type: 'offline' });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { serviceType: 'online' });
      expect(update.mock.calls[0][0].service_type).toBe('online');

      CompanionProfile.findOne.mockResolvedValue(null);
      CompanionProfile.create.mockResolvedValue({ id: 1 });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { serviceType: 'offline' });
      expect(CompanionProfile.create.mock.calls[0][0].service_type).toBe('offline');
    });

    it('keeps the original service type when the request omits or sends a bad one', async () => {
      const update = jest.fn().mockResolvedValue(true);
      CompanionProfile.findOne.mockResolvedValue({ status: 0, update, service_type: 'offline' });
      await gamesService.applyAsCompanion(2, 1, 30, 'a', { description: 'd' });
      expect(update.mock.calls[0][0].service_type).toBe('offline');

      await gamesService.applyAsCompanion(2, 1, 30, 'a', { serviceType: 'whatever' });
      expect(update.mock.calls[1][0].service_type).toBe('offline');

      CompanionProfile.findOne.mockResolvedValue(null);
      CompanionProfile.create.mockResolvedValue({ id: 1 });
      await gamesService.applyAsCompanion(2, 1, 30, 'a');
      expect(CompanionProfile.create.mock.calls[0][0].service_type).toBe('online');
    });
  });

  it('getApplyStatus handles missing and existing profiles', async () => {
    CompanionProfile.findAll.mockResolvedValue([]);
    expect(await gamesService.getApplyStatus(2)).toEqual({ status: 0, hasApplied: false, list: [] });

    CompanionProfile.findAll.mockResolvedValue([
      { id: 10, status: 2, game_id: 1, price: '30', tags: 'a,b', service_type: 'online' }
    ]);
    Game.findAll.mockResolvedValue([{ id: 1, name: '王者荣耀' }]);
    const result = await gamesService.getApplyStatus(2);
    expect(result.tags).toEqual(['a', 'b']);
    expect(result.hasApplied).toBe(true);
    expect(result.status).toBe(2);
    expect(result.list).toHaveLength(1);
    expect(result.list[0].gameName).toBe('王者荣耀');
  });

  it('getApplyStatus 透传驳回原因与暂停状态', async () => {
    CompanionProfile.findAll.mockResolvedValue([{
      id: 11,
      status: 0,
      game_id: 1,
      price: '30',
      tags: '',
      reject_reason: '资料不清晰',
      service_type: 'offline'
    }]);
    Game.findAll.mockResolvedValue([]);
    const result = await gamesService.getApplyStatus(2);
    expect(result.rejectReason).toBe('资料不清晰');
    expect(result.serviceType).toBe('offline');
  });

  it('getApplyStatus 支持同类型多条档案（用户同时是王者荣耀+英雄联盟认证搭子）', async () => {
    CompanionProfile.findAll.mockResolvedValue([
      { id: 1, status: 2, game_id: 1, price: '30', tags: '', service_type: 'online' },
      { id: 2, status: 1, game_id: 2, price: '50', tags: '', service_type: 'online' }
    ]);
    Game.findAll.mockResolvedValue([
      { id: 1, name: '王者荣耀' },
      { id: 2, name: '英雄联盟' }
    ]);
    const result = await gamesService.getApplyStatus(2, 'online');
    expect(result.hasApplied).toBe(true);
    expect(result.list).toHaveLength(2);
    expect(result.list[0].gameName).toBe('王者荣耀');
    expect(result.list[1].gameName).toBe('英雄联盟');
    // 顶层字段是最新一条
    expect(result.gameId).toBe(1);
    expect(result.status).toBe(2);
  });

  it('searchCompanions supports keyword and embedded user', async () => {
    CompanionProfile.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{ user_id: 2, game_id: 1, price: '30', tags: 'a', user: { nickname: 'n', sex: 2 }, order_num: 0, star: '5', pingjia_num: 0,
        skill_level: 'master', zone: 'china-south', position: 'adc', play_type: 'rank' }]
    });
    const result = await gamesService.searchCompanions('a', 1, 1, 10);
    expect(result.list[0].nickname).toBe('n');
    expect(result.list[0].sex).toBe(2);
    // P1-9：搜索列表与公共列表同一套入驻资料字段
    expect(result.list[0]).toMatchObject({ skillLevel: 'master', zone: 'china-south', position: 'adc', playType: 'rank' });
    // include 需要带 sex，否则嵌入式 user 无法回填性别
    expect(CompanionProfile.findAndCountAll.mock.calls[0][0].include[0].attributes).toContain('sex');
    expect(CompanionProfile.findAndCountAll.mock.calls[0][0].where[require('sequelize').Op.or]).toBeDefined();
  });

  it('searchCompanions 过滤 allowSearch=false 的搭子，并修正 total', async () => {
    CompanionProfile.findAndCountAll.mockResolvedValue({
      count: 2,
      rows: [
        { user_id: 2, game_id: 1, price: '30', tags: 'a', user: { nickname: 'n' } },
        { user_id: 3, game_id: 1, price: '40', tags: 'b', user: { nickname: 'm' } }
      ]
    });
    getPrivacyPrefsForUsers.mockResolvedValue({ 2: { allowSearch: true }, 3: { allowSearch: false } });
    const result = await gamesService.searchCompanions('a', 1, 1, 10);
    expect(result.list.map(item => item.userId)).toEqual([2]);
    expect(result.total).toBe(1);
    expect(getPrivacyPrefsForUsers).toHaveBeenCalledWith([2, 3]);
  });

  it('getCompanionDetail throws when missing', async () => {
    CompanionProfile.findOne.mockResolvedValue(null);
    await expect(gamesService.getCompanionDetail(2)).rejects.toThrow('搭子不存在');
  });

  it('getCompanionDetail maps profile and user', async () => {
    CompanionProfile.findOne.mockResolvedValue({
      user_id: 2, game_id: 1, price: '30', tags: 'a,b', voice_intro: 'v', voice_time: 3,
      order_num: 1, star: '4', pingjia_num: 2, service_type: 'offline',
      city: '沪', skill_level: 'god', zone: 'china-east', position: 'mid', play_type: 'carry',
      user: { nickname: 'n', avatar: 'a', city: 'c', fans_num: 1, sex: 1, dec: 'sig' }
    });
    const result = await gamesService.getCompanionDetail(2);
    expect(result.signature).toBe('sig');
    // P1-9：详情返回入驻资料字段
    expect(result).toMatchObject({ skillLevel: 'god', zone: 'china-east', position: 'mid', playType: 'carry' });
    // 历史 gender 字段保留，同时新增 sex 与列表字段命名一致
    expect(result.gender).toBe(1);
    expect(result.sex).toBe(1);
    // 前端 UserProfile 区分线上/线下服务状态
    expect(result.serviceType).toBe('offline');
  });

  it('getCompanionDetail 缺省 service_type 时回落 online', async () => {
    CompanionProfile.findOne.mockResolvedValue({
      user_id: 2, game_id: 1, price: '30', tags: 'a', order_num: 0, star: '0', pingjia_num: 0,
      user: { nickname: 'n', sex: 0 }
    });
    const result = await gamesService.getCompanionDetail(2);
    expect(result.serviceType).toBe('online');
    expect(result.sex).toBe(0);
    // P1-9：历史数据未回填时入驻字段回落空串，前端不出现 undefined
    expect(result).toMatchObject({ skillLevel: '', zone: '', position: '', playType: '' });
  });

  describe('evaluateOrder', () => {
    it('validates order and rating', async () => {
      GameOrder.findByPk.mockResolvedValue(null);
      await expect(gamesService.evaluateOrder(2, 1, 5, 'ok')).rejects.toThrow('订单不存在');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 3 });
      await expect(gamesService.evaluateOrder(2, 1, 5, 'ok')).rejects.toThrow('无权评价他人订单');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 2 });
      await expect(gamesService.evaluateOrder(2, 1, 5, 'ok')).rejects.toThrow('订单尚未完成');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 3, pingjia_status: 1 });
      await expect(gamesService.evaluateOrder(2, 1, 5, 'ok')).rejects.toThrow('该订单已评价');

      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 3, pingjia_status: 0 });
      await expect(gamesService.evaluateOrder(2, 1, 9, 'ok')).rejects.toThrow('评分需在 1-5 之间');
      await expect(gamesService.evaluateOrder(2, 1, 'abc', 'ok')).rejects.toThrow('评分需在 1-5 之间');
    });

    it('writes the rating and refreshes the profile average', async () => {
      const update = jest.fn().mockResolvedValue(true);
      GameOrder.findByPk.mockResolvedValue({ id: 1, order_no: 'O1', user_id: 2, status: 3, pingjia_status: 0, target_user_id: 3, update });
      CompanionProfile.findOne.mockResolvedValue({ pingjia_num: 1, star: '4', update: jest.fn().mockResolvedValue(true) });
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);

      const result = await gamesService.evaluateOrder(2, 1, 5, 'nice');
      expect(result.rating).toBe(5);
      expect(tx.commit).toHaveBeenCalled();
      // 审计 H-7：事务内二次加锁读取订单行，评价状态以重读结果为准
      expect(GameOrder.findByPk).toHaveBeenCalledTimes(2);
      expect(GameOrder.findByPk.mock.calls[1][1].transaction).toBe(tx);
    });

    // 审计 H-7：并发重复评价时，锁内重读已看到 pingjia_status=1，不得二次计入平均分
    it('refuses a duplicate evaluation that passes the pre-read check', async () => {
      GameOrder.findByPk
        .mockResolvedValueOnce({ id: 1, order_no: 'O1', user_id: 2, status: 3, pingjia_status: 0, target_user_id: 3, update: jest.fn() })
        .mockResolvedValueOnce({ id: 1, user_id: 2, status: 3, pingjia_status: 1 });
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);

      await expect(gamesService.evaluateOrder(2, 1, 5, 'nice')).rejects.toThrow('该订单已评价');
      expect(CompanionProfile.findOne).not.toHaveBeenCalled();
      expect(tx.rollback).toHaveBeenCalled();
    });

    it('rolls back on failure', async () => {
      const update = jest.fn().mockRejectedValue(new Error('db'));
      GameOrder.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 3, pingjia_status: 0, target_user_id: 3, update });
      const tx = txn();
      User.sequelize.transaction.mockResolvedValue(tx);
      await expect(gamesService.evaluateOrder(2, 1, 5, 'x')).rejects.toThrow('db');
      expect(tx.rollback).toHaveBeenCalled();
    });
  });

  it('getOrderDetail throws when missing and maps otherwise', async () => {
    GameOrder.findByPk.mockResolvedValue(null);
    await expect(gamesService.getOrderDetail(1)).rejects.toThrow('订单不存在');

    GameOrder.findByPk.mockResolvedValue({ id: 1, order_no: 'O1', user_id: 2, target_user_id: 3, price: '1', total_price: '1' });
    User.findByPk.mockResolvedValueOnce({ id: 2, nickname: 'u' }).mockResolvedValueOnce({ id: 3, nickname: 't' });
    const detail = await gamesService.getOrderDetail(1);
    expect(detail.user.nickname).toBe('u');
    expect(detail.targetUser.nickname).toBe('t');
  });

  it('getStatistics computes averages', async () => {
    GameOrder.count.mockResolvedValue(2);
    GameOrder.sum.mockResolvedValue('100');
    GameOrder.findAll.mockResolvedValue([{ star: 4 }, { star: 5 }]);
    const result = await gamesService.getStatistics(2);
    expect(result.totalSpent).toBe(100);
    expect(result.avgRating).toBe('4.5');

    GameOrder.findAll.mockResolvedValue([]);
    const empty = await gamesService.getStatistics(2);
    expect(empty.avgRating).toBe(0);
  });

  it('getMyServices maps profiles', async () => {
    CompanionProfile.findAll.mockResolvedValue([{ id: 1, game_id: 2, price: '10', tags: 'a', status: 2, order_num: 1, income_total: '5', star: '4', pingjia_num: 1 }]);
    Game.findByPk.mockResolvedValue({ id: 2, name: 'g', image: 'i' });
    const result = await gamesService.getMyServices(2);
    expect(result.total).toBe(1);
    expect(result.list[0].gameName).toBe('g');
    // 缺列时回落默认值，编辑页据此沿用类型与语音时长
    expect(result.list[0]).toMatchObject({ serviceType: 'online', voiceIntro: '', voiceTime: 0 });

    CompanionProfile.findAll.mockResolvedValue([{
      id: 2, game_id: 2, price: '10', tags: 'a', status: 3,
      service_type: 'offline', icon: 'https://cos/me.png', voice_intro: 'https://cos/v.webm', voice_time: 18,
      city: '上海', skill_level: 'professional', zone: 'china-east', position: 'mid', play_type: 'carry'
    }]);
    const typed = await gamesService.getMyServices(2);
    expect(typed.list[0]).toMatchObject({
      serviceType: 'offline', serviceIcon: 'https://cos/me.png', voiceIntro: 'https://cos/v.webm', voiceTime: 18,
      // P1-9：编辑弹窗回填 5 个入驻资料字段
      city: '上海', level: 'professional', zone: 'china-east', position: 'mid', playType: 'carry'
    });
  });

  // 审计 B-20：上下线改「条件 UPDATE 抢占」，不再先读后写
  it('toggleServiceStatus flips via conditional update (2→3 direct hit)', async () => {
    CompanionProfile.update.mockResolvedValue([1]);
    expect(await gamesService.toggleServiceStatus(2, 1)).toEqual({ serviceId: 1, status: 3 });
    expect(CompanionProfile.update).toHaveBeenCalledWith(
      { status: 3, update_time: expect.any(Number) },
      { where: { id: 1, user_id: 2, status: 2 } }
    );
    // 命中即返回，不再回读
    expect(CompanionProfile.findByPk).not.toHaveBeenCalled();
  });

  it('toggleServiceStatus falls back to 3→2 conditional update (concurrent loser path)', async () => {
    // 并发回归：第一次「2→3」抢占落败（对手已把它推到 3），换方向条件更新必须生效
    CompanionProfile.update.mockResolvedValueOnce([0]).mockResolvedValueOnce([1]);
    expect(await gamesService.toggleServiceStatus(2, 1)).toEqual({ serviceId: 1, status: 2 });
    expect(CompanionProfile.update).toHaveBeenNthCalledWith(
      2,
      { status: 2, update_time: expect.any(Number) },
      { where: { id: 1, user_id: 2, status: 3 } }
    );
  });

  it('toggleServiceStatus classifies errors after both attempts miss', async () => {
    CompanionProfile.update.mockResolvedValue([0]);

    CompanionProfile.findByPk.mockResolvedValue(null);
    await expect(gamesService.toggleServiceStatus(2, 1)).rejects.toThrow('服务不存在');

    CompanionProfile.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 2 });
    await expect(gamesService.toggleServiceStatus(2, 1)).rejects.toThrow('服务不存在');

    CompanionProfile.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 1 });
    await expect(gamesService.toggleServiceStatus(2, 1)).rejects.toThrow('当前状态不可切换');
  });

  it('abandonService only destroys rejected profiles owned by the user', async () => {
    CompanionProfile.findByPk.mockResolvedValue(null);
    await expect(gamesService.abandonService(2, 1)).rejects.toThrow('服务不存在');

    CompanionProfile.findByPk.mockResolvedValue({ id: 1, user_id: 3, status: 0, destroy: jest.fn() });
    await expect(gamesService.abandonService(2, 1)).rejects.toThrow('服务不存在');

    // 审核中/已上架/已暂停都不允许从「放弃」入口删除
    for (const status of [1, 2, 3]) {
      CompanionProfile.findByPk.mockResolvedValue({ id: 1, user_id: 2, status, destroy: jest.fn() });
      await expect(gamesService.abandonService(2, 1)).rejects.toThrow('当前状态不可放弃');
    }

    const destroy = jest.fn().mockResolvedValue(true);
    CompanionProfile.findByPk.mockResolvedValue({ id: 1, user_id: 2, status: 0, destroy });
    expect(await gamesService.abandonService(2, 1)).toEqual({ serviceId: 1 });
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
