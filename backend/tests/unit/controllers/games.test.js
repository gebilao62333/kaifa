const gamesController = require('../../../src/controllers/games');

jest.mock('../../../src/services', () => ({
  gamesService: {
    getCategories: jest.fn(),
    getCompanions: jest.fn(),
    getHotRecommendCompanions: jest.fn(),
    getHomeRecommendCompanions: jest.fn(),
    getSceneRecommendCompanions: jest.fn(),
    // 推荐位未配置时控制器会补插上热门卡片；默认无进行中的热门
    getActiveBoostCompanions: jest.fn().mockResolvedValue([]),
    searchCompanions: jest.fn(),
    getPool: jest.fn(),
    grabOrder: jest.fn(),
    acceptOrder: jest.fn(),
    rejectOrder: jest.fn(),
    startOrder: jest.fn(),
    completeOrder: jest.fn(),
    cancelOrder: jest.fn(),
    getOrders: jest.fn(),
    evaluateOrder: jest.fn(),
    applyAsCompanion: jest.fn(),
    getApplyStatus: jest.fn()
  }
}));

const { gamesService } = require('../../../src/services');

const mockReq = (overrides = {}) => ({
  userId: 100001,
  body: {},
  query: {},
  params: {},
  ...overrides
});

const mockRes = () => {
  const res = {};
  res.setHeader = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Controller - Games', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ==================== getCategories ====================
  describe('getCategories', () => {
    it('should return game categories', async () => {
      const mockCategories = [
        { id: 1, name: '王者荣耀' },
        { id: 2, name: '和平精英' }
      ];
      gamesService.getCategories.mockResolvedValue(mockCategories);

      const req = mockReq();
      const res = mockRes();

      await gamesController.getCategories(req, res);

      expect(gamesService.getCategories).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 200, data: mockCategories })
      );
    });

    it('should handle error with 500', async () => {
      gamesService.getCategories.mockRejectedValue(new Error('数据库连接失败'));

      const req = mockReq();
      const res = mockRes();

      await gamesController.getCategories(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  // ==================== getCompanions ====================
  describe('getCompanions', () => {
    it('should return paginated companion list', async () => {
      const mockCompanions = {
        list: [{ id: 1, nickname: '小雪', level: 28 }],
        total: 1,
        page: 1,
        pageSize: 20
      };
      gamesService.getCompanions.mockResolvedValue(mockCompanions);

      const req = mockReq({ query: { page: '1', pageSize: '20' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getCompanions).toHaveBeenCalledWith(null, 1, 20, { serviceType: undefined, sort: undefined });
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('should filter by gameId', async () => {
      gamesService.getCompanions.mockResolvedValue({ list: [], total: 0 });

      const req = mockReq({ query: { gameId: '1', page: '1', pageSize: '10' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getCompanions).toHaveBeenCalledWith(1, 1, 10, { serviceType: undefined, sort: undefined });
    });

    it('scene=hot 走交友热榜（口号用户∪审核搭子 Top15），不进分类浏览分支', async () => {
      gamesService.getHotRecommendCompanions.mockResolvedValue({ list: [{ userId: 5 }], total: 1 });

      const req = mockReq({ query: { scene: 'hot', page: '1', pageSize: '15' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getHotRecommendCompanions).toHaveBeenCalled();
      expect(gamesService.getCompanions).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('scene=recommend 已配置运营推荐位时按配置下发，不进分类浏览分支', async () => {
      gamesService.getSceneRecommendCompanions.mockResolvedValue({ configured: true, list: [{ userId: 7 }], total: 1 });

      const req = mockReq({ query: { scene: 'recommend', page: '1', pageSize: '6' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getSceneRecommendCompanions).toHaveBeenCalledWith('recommend', 1, 6);
      expect(gamesService.getCompanions).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 200, data: expect.objectContaining({ configured: true }) })
      );
    });

    it('scene=recommend 未配置时回落默认列表并带 configured=false 标记', async () => {
      gamesService.getSceneRecommendCompanions.mockResolvedValue({ configured: false, list: [], total: 0 });
      gamesService.getCompanions.mockResolvedValue({ list: [{ userId: 9 }], total: 1 });

      const req = mockReq({ query: { scene: 'recommend', page: '2', pageSize: '6' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getCompanions).toHaveBeenCalledWith(null, 2, 6, {});
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 200, data: expect.objectContaining({ configured: false }) })
      );
    });

    it('scene=friend 未配置时回落交友热榜并带 configured=false 标记', async () => {
      gamesService.getSceneRecommendCompanions.mockResolvedValue({ configured: false, list: [], total: 0 });
      gamesService.getHotRecommendCompanions.mockResolvedValue({ list: [{ userId: 11 }], total: 1 });

      const req = mockReq({ query: { scene: 'friend', page: '1', pageSize: '15' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getHotRecommendCompanions).toHaveBeenCalled();
      expect(gamesService.getCompanions).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 200, data: expect.objectContaining({ configured: false }) })
      );
    });

    it('scene=offline 未配置时按 serviceType=offline 回落默认列表', async () => {
      gamesService.getSceneRecommendCompanions.mockResolvedValue({ configured: false, list: [], total: 0 });
      gamesService.getCompanions.mockResolvedValue({ list: [], total: 0 });

      const req = mockReq({ query: { scene: 'offline', page: '1', pageSize: '10' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getCompanions).toHaveBeenCalledWith(null, 1, 10, { serviceType: 'offline' });
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 200, data: expect.objectContaining({ configured: false }) })
      );
    });

    it('scene=online 已配置时按配置下发', async () => {
      gamesService.getSceneRecommendCompanions.mockResolvedValue({ configured: true, list: [{ userId: 21 }], total: 1 });

      const req = mockReq({ query: { scene: 'online', page: '1', pageSize: '10' } });
      const res = mockRes();

      await gamesController.getCompanions(req, res);

      expect(gamesService.getSceneRecommendCompanions).toHaveBeenCalledWith('online', 1, 10);
      expect(gamesService.getCompanions).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  // ==================== searchCompanions ====================
  describe('searchCompanions', () => {
    it('should search by keyword', async () => {
      const mockResults = [{ id: 1, nickname: '小雪' }];
      gamesService.searchCompanions.mockResolvedValue(mockResults);

      const req = mockReq({ query: { keyword: '雪', page: '1', pageSize: '10' } });
      const res = mockRes();

      await gamesController.searchCompanions(req, res);

      expect(gamesService.searchCompanions).toHaveBeenCalledWith('雪', null, 1, 10);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('should search by keyword and gameId', async () => {
      gamesService.searchCompanions.mockResolvedValue([]);

      const req = mockReq({ query: { keyword: '大神', gameId: '2' } });
      const res = mockRes();

      await gamesController.searchCompanions(req, res);

      expect(gamesService.searchCompanions).toHaveBeenCalledWith('大神', 2, 1, 20);
    });
  });

  // ==================== grabOrder ====================
  describe('grabOrder', () => {
    it('should reject empty orderId', async () => {
      const req = mockReq({ body: {} });
      const res = mockRes();

      await gamesController.grabOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should grab order successfully', async () => {
      gamesService.grabOrder.mockResolvedValue({ success: true });

      const req = mockReq({ body: { orderId: 1 } });
      const res = mockRes();

      await gamesController.grabOrder(req, res);

      expect(gamesService.grabOrder).toHaveBeenCalledWith(100001, 1);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('should return 422 when grab fails', async () => {
      gamesService.grabOrder.mockRejectedValue(new Error('订单已被抢'));

      const req = mockReq({ body: { orderId: 1 } });
      const res = mockRes();

      await gamesController.grabOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(422);
    });
  });

  // ==================== acceptOrder / rejectOrder ====================
  describe('acceptOrder / rejectOrder', () => {
    it('acceptOrder rejects empty orderId', async () => {
      const res = mockRes();
      await gamesController.acceptOrder(mockReq({ body: {} }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('acceptOrder succeeds and maps errors to 422', async () => {
      gamesService.acceptOrder.mockResolvedValue(true);
      const ok = mockRes();
      await gamesController.acceptOrder(mockReq({ body: { orderId: '9' } }), ok);
      expect(gamesService.acceptOrder).toHaveBeenCalledWith(100001, 9);
      expect(ok.status).toHaveBeenCalledWith(200);

      gamesService.acceptOrder.mockRejectedValue(new Error('订单状态不正确'));
      const err = mockRes();
      await gamesController.acceptOrder(mockReq({ body: { orderId: 9 } }), err);
      expect(err.status).toHaveBeenCalledWith(422);
    });

    it('rejectOrder validates, passes reason and returns refundAmount', async () => {
      gamesService.rejectOrder.mockResolvedValue({ refundAmount: 60 });
      const res = mockRes();
      await gamesController.rejectOrder(mockReq({ body: { orderId: '9', reason: '临时有事' } }), res);
      expect(gamesService.rejectOrder).toHaveBeenCalledWith(100001, 9, '临时有事');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { refundAmount: 60 } }));

      const missing = mockRes();
      await gamesController.rejectOrder(mockReq({ body: {} }), missing);
      expect(missing.status).toHaveBeenCalledWith(400);
    });
  });

  // ==================== startOrder ====================
  describe('startOrder', () => {
    it('should reject empty orderId', async () => {
      const req = mockReq({ body: {} });
      const res = mockRes();

      await gamesController.startOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should start service successfully', async () => {
      gamesService.startOrder.mockResolvedValue(true);

      const req = mockReq({ body: { orderId: 1 } });
      const res = mockRes();

      await gamesController.startOrder(req, res);

      expect(gamesService.startOrder).toHaveBeenCalledWith(100001, 1);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: '已开始搭子' })
      );
    });
  });

  // ==================== completeOrder ====================
  describe('completeOrder', () => {
    it('should complete order successfully', async () => {
      gamesService.completeOrder.mockResolvedValue(true);

      const req = mockReq({ body: { orderId: 1 } });
      const res = mockRes();

      await gamesController.completeOrder(req, res);

      expect(gamesService.completeOrder).toHaveBeenCalledWith(100001, 1);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: '已完成搭子' })
      );
    });
  });

  // ==================== cancelOrder ====================
  describe('cancelOrder', () => {
    it('should reject empty orderId', async () => {
      const req = mockReq({ body: {} });
      const res = mockRes();

      await gamesController.cancelOrder(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should cancel order with role', async () => {
      gamesService.cancelOrder.mockResolvedValue(true);

      const req = mockReq({ body: { orderId: 1, role: 'user' } });
      const res = mockRes();

      await gamesController.cancelOrder(req, res);

      expect(gamesService.cancelOrder).toHaveBeenCalledWith(100001, 1, 'user');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: '取消成功' })
      );
    });
  });

  // ==================== getOrders ====================
  describe('getOrders', () => {
    it('should return order list with default params', async () => {
      const mockOrders = {
        list: [{ id: 1, orderNo: 'DD01', status: 0 }],
        total: 1
      };
      gamesService.getOrders.mockResolvedValue(mockOrders);

      const req = mockReq({ query: {} });
      const res = mockRes();

      await gamesController.getOrders(req, res);

      expect(gamesService.getOrders).toHaveBeenCalledWith(100001, 'user', undefined, 1, 20);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('should filter by role and status', async () => {
      gamesService.getOrders.mockResolvedValue({ list: [], total: 0 });

      const req = mockReq({ query: { role: 'companion', status: '2', page: '2' } });
      const res = mockRes();

      await gamesController.getOrders(req, res);

      expect(gamesService.getOrders).toHaveBeenCalledWith(100001, 'companion', 2, 2, 20);
    });
  });

  // ==================== applyAsCompanion ====================
  describe('applyAsCompanion', () => {
    it('should reject empty gameId or price', async () => {
      const req = mockReq({ body: { gameId: 1 } });
      const res = mockRes();

      await gamesController.applyAsCompanion(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should submit application successfully', async () => {
      gamesService.applyAsCompanion.mockResolvedValue(true);

      const req = mockReq({
        body: {
          gameId: 1,
          price: 30,
          tags: ['技术流', '温柔'],
          description: '五年王者段位',
          icon: 'icon.png',
          voiceIntro: 'voice.mp3',
          voiceTime: 12,
          serviceType: 'offline',
          city: '上海',
          skillLevel: 'professional',
          zone: 'china-east',
          position: 'mid',
          playType: 'carry'
        }
      });
      const res = mockRes();

      await gamesController.applyAsCompanion(req, res);

      // 控制器会把简介/头像/语音/服务类型等资料一并透传给服务层
      expect(gamesService.applyAsCompanion).toHaveBeenCalledWith(
        100001,
        1,
        30,
        ['技术流', '温柔'],
        {
          description: '五年王者段位', icon: 'icon.png', voiceIntro: 'voice.mp3', voiceTime: 12, serviceType: 'offline',
          // P1-9：入驻资料 5 字段由控制器透传，避免前端收集后在控制器层丢失
          city: '上海', skillLevel: 'professional', zone: 'china-east', position: 'mid', playType: 'carry'
        }
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ message: '申请已提交，等待审核' })
      );
    });
  });

  // ==================== getApplyStatus ====================
  describe('getApplyStatus', () => {
    it('should return application status', async () => {
      const mockStatus = { status: 'pending', gameId: 1 };
      gamesService.getApplyStatus.mockResolvedValue(mockStatus);

      const req = mockReq();
      const res = mockRes();

      await gamesController.getApplyStatus(req, res);

      // 控制器固定透传 (userId, serviceType)；未带 query 时第二参为 undefined
      expect(gamesService.getApplyStatus).toHaveBeenCalledWith(100001, undefined);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('should handle error', async () => {
      gamesService.getApplyStatus.mockRejectedValue(new Error('查询失败'));

      const req = mockReq();
      const res = mockRes();

      await gamesController.getApplyStatus(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  // ==================== evaluateOrder（审计 B-14） ====================
  describe('evaluateOrder', () => {
    it('参数缺失返回 400', async () => {
      const res = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1 } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('订单不存在返回 404', async () => {
      gamesService.evaluateOrder.mockRejectedValue(new Error('订单不存在'));
      const res = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1, rating: 5 } }), res);
      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('评价他人订单返回 403', async () => {
      gamesService.evaluateOrder.mockRejectedValue(new Error('无权评价他人订单'));
      const res = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1, rating: 5 } }), res);
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('未完成/已评价等状态冲突返回 409 而非 500', async () => {
      gamesService.evaluateOrder.mockRejectedValue(new Error('该订单已评价'));
      const res = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1, rating: 5 } }), res);
      expect(res.status).toHaveBeenCalledWith(409);

      gamesService.evaluateOrder.mockRejectedValue(new Error('订单尚未完成'));
      const res2 = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1, rating: 5 } }), res2);
      expect(res2.status).toHaveBeenCalledWith(409);
    });

    it('评分越界返回 400', async () => {
      gamesService.evaluateOrder.mockRejectedValue(new Error('评分需在 1-5 之间'));
      const res = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1, rating: 9 } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('未知错误仍返回 500（不把故障伪装成业务错误）', async () => {
      gamesService.evaluateOrder.mockRejectedValue(new Error('connect ECONNREFUSED'));
      const res = mockRes();
      await gamesController.evaluateOrder(mockReq({ body: { orderId: 1, rating: 5 } }), res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
