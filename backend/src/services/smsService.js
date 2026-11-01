const crypto = require('crypto');
const { getRedisClient } = require('../config/redis');
const config = require('../config');
const logger = require('../utils/logger');

// 日志脱敏：138****8000
const maskMobile = (mobile) => String(mobile || '').replace(/^(\d{3})\d+(\d{4})$/, '$1****$2');

const SMS_COOLDOWN = 60;
const SMS_EXPIRE = 300;
// 同一手机号在不同场景（登录/注册/重置密码/换绑手机号）各自独立成码：
// 历史实现三类共用一个 key，登录验证码可直接当重置密码码用（跨场景复用）。
// P1-8：换绑手机号拆成 bind_old（发到当前号）/ bind_new（发到新号）两个场景，
// 旧号的码绝不能拿去校验新号，反之亦然。
const SMS_SCENES = ['login', 'register', 'reset', 'bind_old', 'bind_new'];
// 单个验证码允许的失败次数，超限即作废，必须重新获取（防 5 分钟内穷举 6 位码）
const SMS_MAX_ATTEMPTS = 5;

const requireScene = (scene) => {
  if (!SMS_SCENES.includes(scene)) {
    throw new Error('不支持的短信场景: ' + scene);
  }
  return scene;
};

// 定长摘要后比较，避免逐字符比较带来的时序侧信道
const codeEquals = (stored, input) => {
  const a = crypto.createHash('sha256').update(String(stored)).digest();
  const b = crypto.createHash('sha256').update(String(input ?? '')).digest();
  return crypto.timingSafeEqual(a, b);
};

// 短信模板号必须显式配置。历史实现在缺失时回落到 '123456' / '123457' 这类假模板号，
// 结果是腾讯云返回"模板不存在"，排查困难。这里改为快速失败并给出可操作的提示。
const requireSmsTemplate = (templateId, envKey, scene) => {
  if (!templateId) {
    throw new Error('短信服务未配置完整：缺少 ' + envKey + '（' + scene + '模板）');
  }
  return templateId;
};

// Redis 命令超时兜底：Redis 卡顿/断连时最多等待 2 秒，绝不挂死业务
const withRedisTimeout = (promise, ms = 2000) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

// 真实短信通道是否配置完整：三个凭据齐全才走真实发送；只配了部分视为「配置不完整」，
// 生产环境直接报错，避免半配置静默回退成回传验证码、掩盖配置错误。
const isSmsCredentialComplete = () =>
  Boolean(config.sms.appId && config.sms.secretId && config.sms.secretKey);

const hasAnySmsCredential = () =>
  Boolean(config.sms.appId || config.sms.secretId || config.sms.secretKey);

const sendSMS = async (mobile, scene = 'login') => {
  requireScene(scene);
  const redis = getRedisClient();
  
  if (!redis) {
    throw new Error('短信服务不可用');
  }
  
  const cooldownKey = `sms:cooldown:${scene}:${mobile}`;
  const exists = await withRedisTimeout(redis.get(cooldownKey));
  
  if (exists) {
    throw new Error('发送过于频繁，请稍后再试');
  }
  
  // 验证码必须用密码学安全随机数：Math.random 可被预测/枚举
  const code = String(crypto.randomInt(100000, 1000000));
  const codeKey = `sms:code:${scene}:${mobile}`;
  const failKey = `sms:fail:${scene}:${mobile}`;
  
  await withRedisTimeout(redis.setEx(codeKey, SMS_EXPIRE, code));
  await withRedisTimeout(redis.setEx(cooldownKey, SMS_COOLDOWN, '1'));
  await withRedisTimeout(redis.del(failKey));
  
  // 验证码不得写入日志（日志会被采集/展示给运维）；非生产环境也只打印掩码
  logger.info(`[SMS] ${scene} 验证码已发送至 ${maskMobile(mobile)}`);

  // 1) 显式测试模式：即使已配置真实短信，也按开关回传验证码（内测/联调专用）。
  // 默认关闭；SMS_TEST_PHONES 非空时只允许白名单手机号，留空表示全部手机号。
  if (config.sms.testMode && (config.sms.testPhones.length === 0 || config.sms.testPhones.includes(mobile))) {
    logger.warn(`[SMS] 测试模式：${scene} 验证码直接回传（${config.sms.testPhones.length ? '白名单' : '全量手机号'}）`);
    return { success: true, code, fallback: 'test_mode' };
  }

  // 2) 生产环境：配置了真实短信通道就优先真实发送
  if (config.nodeEnv === 'production') {
    if (isSmsCredentialComplete()) {
      return await sendViaTencentCloud(mobile, code);
    }
    if (hasAnySmsCredential()) {
      throw new Error('短信通道配置不完整：SMS_APP_ID / SMS_SECRET_ID / SMS_SECRET_KEY 需同时配置');
    }
    // 3) 生产环境未配置短信通道：由后台回传本次随机验证码兜底，保证注册/登录可用；
    // 一旦补上真实短信凭据，会自动切换为真实发送（无需改开关）。
    logger.warn(`[SMS] 未配置短信通道，${scene} 验证码回传调用方（配置 SMS_APP_ID/SMS_SECRET_ID/SMS_SECRET_KEY 后自动切换真实短信）`);
    return { success: true, code, fallback: 'sms_not_configured' };
  }

  // 4) 非生产环境：只有「显式声明的 NODE_ENV」才回传验证码（审计 M-5）。
  // NODE_ENV 未设置时 nodeEnv 静默回落 'development'，若只看 nodeEnv，漏配的生产机器
  // 会把验证码直接交给调用方；此时宁可显式失败，也不留下账号接管入口。
  if (config.sms.returnCodeInDev) {
    return { success: true, code, fallback: 'dev' };
  }

  throw new Error('短信服务未配置，请联系管理员');
};

const sendViaTencentCloud = async (mobile, code) => {
  const tencentCloud = require('tencentcloud-sdk-nodejs');
  const SmsClient = tencentCloud.sms.v20210111.Client;
  
  const client = new SmsClient({
    credential: {
      secretId: config.sms.secretId,
      secretKey: config.sms.secretKey
    },
    region: 'ap-guangzhou',
    profile: {
      httpProfile: {
        endpoint: 'sms.tencentcloudapi.com'
      }
    }
  });
  
  const params = {
    PhoneNumberSet: [`+86${mobile}`],
    SmsSdkAppId: config.sms.appId,
    SignName: config.sms.sign,
    TemplateId: requireSmsTemplate(config.sms.templateId, 'SMS_TEMPLATE_ID', '验证码'),
    TemplateParamSet: [code, '5']
  };
  
  try {
    const result = await client.SendSms(params);
    if (result.SendStatusSet && result.SendStatusSet[0].Code === 'Ok') {
      return { success: true, message: '短信发送成功' };
    } else {
      throw new Error(result.SendStatusSet[0].Message || '短信发送失败');
    }
  } catch (error) {
    logger.error('[SMS] 腾讯云短信发送失败:', error);
    throw new Error('短信发送失败，请稍后重试');
  }
};

const verifyCode = async (mobile, code, scene = 'login') => {
  requireScene(scene);
  const redis = getRedisClient();
  
  if (!redis) {
    throw new Error('短信服务不可用');
  }
  
  if (!code) {
    throw new Error('验证码不能为空');
  }
  
  const codeKey = `sms:code:${scene}:${mobile}`;
  const failKey = `sms:fail:${scene}:${mobile}`;
  const storedCode = await withRedisTimeout(redis.get(codeKey));
  
  if (!storedCode) {
    throw new Error('验证码已过期');
  }
  
  if (!codeEquals(storedCode, code)) {
    // 失败计数用 INCR + 首次 EXPIRE；Redis 不可用时（超时返回 null）保守地直接拒绝本次校验
    const fails = await withRedisTimeout(redis.incr(failKey));
    if (fails === 1) {
      await withRedisTimeout(redis.expire(failKey, SMS_EXPIRE));
    }
    if (fails === null || Number(fails) >= SMS_MAX_ATTEMPTS) {
      await withRedisTimeout(redis.del(codeKey, failKey));
      throw new Error('验证码错误次数过多，请重新获取');
    }
    throw new Error('验证码错误');
  }
  
  await withRedisTimeout(redis.del(codeKey, failKey));
  
  return true;
};

const sendNotification = async (mobile, message) => {
  const redis = getRedisClient();
  
  if (!redis) {
    throw new Error('短信服务不可用');
  }
  
  if (config.nodeEnv === 'production' && config.sms.appId) {
    return await sendNotificationViaTencentCloud(mobile, message);
  }
  
  logger.info(`[SMS] 通知已发送至 ${maskMobile(mobile)}: ${message}`);
  return { success: true };
};

const sendNotificationViaTencentCloud = async (mobile, message) => {
  const tencentCloud = require('tencentcloud-sdk-nodejs');
  const SmsClient = tencentCloud.sms.v20210111.Client;
  
  const client = new SmsClient({
    credential: {
      secretId: config.sms.secretId,
      secretKey: config.sms.secretKey
    },
    region: 'ap-guangzhou',
    profile: {
      httpProfile: {
        endpoint: 'sms.tencentcloudapi.com'
      }
    }
  });
  
  const params = {
    PhoneNumberSet: [`+86${mobile}`],
    SmsSdkAppId: config.sms.appId,
    SignName: config.sms.sign,
    TemplateId: requireSmsTemplate(config.sms.notifyTemplateId, 'SMS_NOTIFY_TEMPLATE_ID', '通知'),
    TemplateParamSet: [message]
  };
  
  try {
    const result = await client.SendSms(params);
    if (result.SendStatusSet && result.SendStatusSet[0].Code === 'Ok') {
      return { success: true, message: '通知发送成功' };
    } else {
      throw new Error(result.SendStatusSet[0].Message || '通知发送失败');
    }
  } catch (error) {
    logger.error('[SMS] 腾讯云通知发送失败:', error);
    throw new Error('通知发送失败，请稍后重试');
  }
};

module.exports = {
  SMS_SCENES,
  // 审计 M-8：手机号日志脱敏工具统一由此导出，供其它模块（如 controllers/user.js）复用
  maskMobile,
  sendSMS,
  verifyCode,
  sendNotification
};