jest.mock('../../../src/services/settingsService', () => ({ getBooleanSetting: jest.fn() }));
jest.mock('../../../src/services/callConfigService', () => ({ getCallConfig: jest.fn() }));
jest.mock('../../../src/models', () => ({ User: { findAll: jest.fn() } }));

const router = require('../../../src/routes/config');
const settingsService = require('../../../src/services/settingsService');

const getHandler = (path) => {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods.get);
  if (!layer) throw new Error('route not found: ' + path);
  return layer.route.stack[0].handle;
};

const mockRes = () => {
  const res = {};
  res.setHeader = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('GET /api/config/invite 邀请开关', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('未配置时分享与二维码都按开启返回', async () => {
    settingsService.getBooleanSetting.mockResolvedValue(true);
    const res = mockRes();
    await getHandler('/invite')({}, res);

    expect(settingsService.getBooleanSetting).toHaveBeenCalledWith('shareEnabled', true);
    expect(settingsService.getBooleanSetting).toHaveBeenCalledWith('inviteQrEnabled', true);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data).toEqual({ shareEnabled: true, qrEnabled: true });
  });

  it('管理后台关闭分享/二维码后对应开关为 false', async () => {
    settingsService.getBooleanSetting.mockResolvedValue(false);
    const res = mockRes();
    await getHandler('/invite')({}, res);

    expect(res.json.mock.calls[0][0].data).toEqual({ shareEnabled: false, qrEnabled: false });
  });
});

describe('GET /api/config/login 第三方登录开关', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('未配置/读取失败时两个开关都按开启返回', async () => {
    settingsService.getBooleanSetting.mockResolvedValue(true);
    const res = mockRes();
    await getHandler('/login')({}, res);

    expect(settingsService.getBooleanSetting).toHaveBeenCalledWith('wechatLoginEnabled', true);
    expect(settingsService.getBooleanSetting).toHaveBeenCalledWith('qqLoginEnabled', true);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data).toEqual({ wechatLoginEnabled: true, qqLoginEnabled: true });
  });

  it('管理后台关闭微信登录后 wechatLoginEnabled=false', async () => {
    settingsService.getBooleanSetting.mockImplementation(async (key) => key !== 'wechatLoginEnabled');
    const res = mockRes();
    await getHandler('/login')({}, res);

    expect(res.json.mock.calls[0][0].data).toEqual({ wechatLoginEnabled: false, qqLoginEnabled: true });
  });
});
