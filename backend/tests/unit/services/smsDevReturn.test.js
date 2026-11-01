// 短信验证码「回传 / 真实发送」策略回归：
//   1) 显式测试模式（SMS_TEST_MODE）→ 回传验证码（白名单或全量）；
//   2) 生产环境凭据齐全 → 走真实短信通道；
//   3) 生产环境未配置凭据 → 由后端回传验证码兜底（上线配置真实短信后自动切换）；
//   4) 生产环境半配置（只配部分凭据）→ 显式报错，绝不静默回退；
//   5) 非生产环境仍要求显式声明 NODE_ENV 才回传（审计 M-5 口径）。

const makeRedisMock = (store) => ({
  get: async (key) => (store.has(key) ? store.get(key) : null),
  setEx: async (key, ttl, value) => {
    store.set(key, value);
    return 'OK';
  },
  del: async (...keys) => keys.filter((k) => store.delete(k)).length,
  incr: async (key) => {
    const next = Number(store.get(key) || 0) + 1;
    store.set(key, String(next));
    return next;
  },
  expire: async () => 1
});

const loadServiceWith = (configMock, options = {}) => {
  const loggerMock = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const sendSmsMock = jest.fn().mockResolvedValue({ SendStatusSet: [{ Code: 'Ok' }] });
  let service;
  jest.isolateModules(() => {
    const store = new Map();
    jest.doMock('../../../src/config/redis', () => ({ getRedisClient: () => makeRedisMock(store) }));
    jest.doMock('../../../src/config', () => configMock);
    jest.doMock('../../../src/utils/logger', () => loggerMock);
    if (options.withTencent !== false) {
      jest.doMock('tencentcloud-sdk-nodejs', () => ({
        sms: {
          v20210111: {
            Client: function Client() {
              this.SendSms = sendSmsMock;
            }
          }
        }
      }));
    }
    service = require('../../../src/services/smsService');
  });
  return { service, loggerMock, sendSmsMock };
};

const completeCreds = {
  appId: 'app-id',
  secretId: 'secret-id',
  secretKey: 'secret-key',
  sign: '测试签名',
  templateId: 'template-id',
  notifyTemplateId: 'notify-id'
};

describe('smsService 验证码回传策略', () => {
  afterEach(() => jest.resetModules());

  it('显式非生产且 returnCodeInDev=true：回传 6 位验证码供联调自动回填', async () => {
    const { service } = loadServiceWith({
      nodeEnv: 'development',
      sms: { appId: '', returnCodeInDev: true }
    });
    const result = await service.sendSMS('13800000000', 'login');
    expect(result).toMatchObject({ success: true, fallback: 'dev' });
    expect(result.code).toMatch(/^\d{6}$/);
  });

  it('NODE_ENV 未显式声明（returnCodeInDev=false）：不回传验证码，且显式失败而非静默成功', async () => {
    const { service } = loadServiceWith({
      nodeEnv: 'development',
      sms: { appId: '', returnCodeInDev: false }
    });
    await expect(service.sendSMS('13800000000', 'login')).rejects.toThrow('短信服务未配置，请联系管理员');
  });

  it('生产环境未配置短信通道：由后端回传验证码兜底，并打印告警', async () => {
    const { service, loggerMock } = loadServiceWith({
      nodeEnv: 'production',
      sms: { appId: '', secretId: '', secretKey: '', returnCodeInDev: false }
    });
    const result = await service.sendSMS('13800000000', 'login');
    expect(result).toMatchObject({ success: true, fallback: 'sms_not_configured' });
    expect(result.code).toMatch(/^\d{6}$/);
    expect(loggerMock.warn).toHaveBeenCalledWith(expect.stringContaining('未配置短信通道'));
  });

  it('生产环境只配了部分凭据：显式报错，不静默回退成回传验证码', async () => {
    const { service } = loadServiceWith({
      nodeEnv: 'production',
      sms: { appId: 'app-id', secretId: '', secretKey: '', returnCodeInDev: false }
    });
    await expect(service.sendSMS('13800000000', 'login')).rejects.toThrow('短信通道配置不完整');
  });

  it('生产环境凭据齐全：优先走真实短信通道，不回传验证码', async () => {
    const { service, sendSmsMock } = loadServiceWith({
      nodeEnv: 'production',
      sms: { ...completeCreds, returnCodeInDev: false }
    });
    const result = await service.sendSMS('13800000000', 'login');
    expect(result).toEqual({ success: true, message: '短信发送成功' });
    expect(result.code).toBeUndefined();
    expect(sendSmsMock).toHaveBeenCalledTimes(1);
  });

  it('生产环境显式测试模式（全量手机号）：即使凭据齐全也回传验证码', async () => {
    const { service, sendSmsMock } = loadServiceWith({
      nodeEnv: 'production',
      sms: { ...completeCreds, returnCodeInDev: false, testMode: true, testPhones: [] }
    });
    const result = await service.sendSMS('13800000000', 'login');
    expect(result).toMatchObject({ success: true, fallback: 'test_mode' });
    expect(result.code).toMatch(/^\d{6}$/);
    expect(sendSmsMock).not.toHaveBeenCalled();
  });
});
