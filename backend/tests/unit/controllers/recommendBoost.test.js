const recommendBoostController = require('../../../src/controllers/recommendBoost');

jest.mock('../../../src/services', () => ({
  recommendBoostService: {
    getBoostOptions: jest.fn(),
    createBoost: jest.fn()
  }
}));
jest.mock('../../../src/utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const { recommendBoostService } = require('../../../src/services');

const mockReq = (overrides = {}) => ({ userId: 100001, body: {}, query: {}, params: {}, ...overrides });
const mockRes = () => {
  const res = {};
  res.setHeader = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Controller - 推荐热门', () => {
  beforeEach(() => jest.clearAllMocks());

  it('getOptions 返回价格与余额', async () => {
    recommendBoostService.getBoostOptions.mockResolvedValue({ scenes: [], balance: 10 });
    const res = mockRes();
    await recommendBoostController.getOptions(mockReq(), res);
    expect(recommendBoostService.getBoostOptions).toHaveBeenCalledWith(100001);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('getOptions 异常映射 500', async () => {
    recommendBoostService.getBoostOptions.mockRejectedValue(new Error('boom'));
    const res = mockRes();
    await recommendBoostController.getOptions(mockReq(), res);
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('create 成功透传场景与时长', async () => {
    recommendBoostService.createBoost.mockResolvedValue({ orderNo: 'DK1', coins: 20 });
    const res = mockRes();
    await recommendBoostController.create(mockReq({ body: { scene: 'friend', hours: 2 } }), res);
    expect(recommendBoostService.createBoost).toHaveBeenCalledWith(100001, { scene: 'friend', hours: 2 });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('create 业务失败（余额不足等）映射 422', async () => {
    recommendBoostService.createBoost.mockRejectedValue(new Error('金币不足，请先充值'));
    const res = mockRes();
    await recommendBoostController.create(mockReq({ body: { scene: 'friend', hours: 2 } }), res);
    expect(res.status).toHaveBeenCalledWith(422);
  });
});
