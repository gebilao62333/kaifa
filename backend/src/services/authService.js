const crypto = require('crypto');
const axios = require('axios');
const { generateTokenPair, verifyToken, refreshAccessToken, TOKEN_TYPES } = require('../config/jwt');
const { User, UserFollow } = require('../models');
const bcrypt = require('bcryptjs');
const smsService = require('./smsService');
const inviteService = require('./inviteService');
// 《未完成事项清单》B-7：手机号加密 + 盲索引
const { mobileFields, buildMobileWhere, hashMobile, decryptMobile } = require('../utils/mobile');
const tokenRevocation = require('./tokenRevocation');
// C-9：隐私开关的服务端消费
const { getPrivacyPrefs } = require('../utils/privacyPrefs');
const { getTimestamp } = require('../utils/helper');
const notificationCenterService = require('./notificationCenterService');
// P2-7：编辑资料的扩展字段存 xn_user_pref.data.profileExtra（不新增迁移）
const userPrefService = require('./userPrefService');
const { Op } = require('sequelize');

const USER_ID_THRESHOLD = 11000

const ensureUserIdValid = async (user) => {
  if (user.id < USER_ID_THRESHOLD) {
    await user.destroy()
    throw new Error('注册失败：当前仅支持 ID 11000 后的用户注册，如有疑问请联系管理员')
  }
}

const register = async (mobile, password, nickname, code, platform = 'app', inviteCode = '') => {
  // 仅允许邀请码注册：邀请码由已有用户在邀请页生成（Redis 反向索引，7 天有效）。
  // 放在短信校验之前，避免无效邀请码白白消耗一次性短信验证码。
  const invite = await inviteService.verifyInviteCode(inviteCode);
  if (!invite) {
    throw new Error('邀请码无效或已过期，请向好友索取有效邀请码');
  }

  // 安全：注册必须先通过短信验证码，否则任何人拿任意手机号即可批量占位注册。
  // 验证码由 sendSMS 写入 Redis（非生产环境由接口回传给调用方，生产走真实短信通道）。
  await smsService.verifyCode(mobile, code, 'register');

  const existingUser = await User.findOne({ where: buildMobileWhere(mobile) });
  
  if (existingUser) {
    throw new Error('该手机号已注册');
  }
  
  const hashedPassword = await bcrypt.hash(password, 10);
  
  const user = await User.create({
    ...mobileFields(mobile),
    password: hashedPassword,
    nickname: nickname || `用户${mobile.slice(-4)}`,
    platform,
    create_time: getTimestamp(),
    last_login_time: getTimestamp()
  });
  
  await ensureUserIdValid(user)
  
  const tokens = generateTokenPair({ userId: user.id });
  
  return {
    userId: user.id,
    ...tokens,
    nickname: user.nickname
  };
};

const loginWithMobile = async (mobile, code, deviceId, platform = 'app') => {
  // 审计 C-1：历史实现收下 code 却从不校验，任何人凭任意手机号即可登录（并可自动注册）
  // 任意账号 —— 完整账户接管。校验放在查库之前，避免"先建号再验码"留下垃圾账号。
  await smsService.verifyCode(mobile, code, 'login');

  const user = await User.findOne({ where: buildMobileWhere(mobile) });

  if (!user) {
    // 仅允许邀请码注册：短信登录不再自动建号，否则可绕过邀请码门禁直接开号
    throw new Error('该手机号未注册，请先使用邀请码注册账号');
  }

  // 管理后台禁用（status!==1）的账号不得通过短信登录换发新令牌
  if (Number(user.status) !== 1) {
    throw new Error('账号已被禁用');
  }

  await user.update({
    last_login_time: getTimestamp()
  });

  const tokens = generateTokenPair({ userId: user.id });

  return {
    userId: user.id,
    ...tokens,
    nickname: user.nickname,
    vip: user.vip,
    vipExpireTime: user.vip_expire_time || 0
  };
};

// ==================== 第三方登录校验 ====================
// 安全要求：授权码必须由服务端向第三方平台换取真实身份标识（openId/unionid/sub），
// 绝不允把客户端传来的 code 直接当作 openId —— 那等于允许任意人冒充任意账号登录。

const verifyWechatCode = async (code) => {
  const appid = process.env.WECHAT_APPID;
  const secret = process.env.WECHAT_APPSECRET || process.env.WECHAT_APP_SECRET;

  if (!appid || !secret) {
    throw new Error('微信登录未配置（缺少 WECHAT_APPID / WECHAT_APPSECRET），暂不可用');
  }

  const { data } = await axios.get('https://api.weixin.qq.com/sns/jscode2session', {
    params: { appid, secret, js_code: code, grant_type: 'authorization_code' },
    timeout: 8000
  });

  if (!data || data.errcode || !(data.openid || data.unionid)) {
    throw new Error('微信授权码校验失败: ' + ((data && data.errmsg) || '无效响应'));
  }

  return { openId: data.openid || data.unionid, unionId: data.unionid || data.openid };
};

const appleKeyCache = { keys: null, fetchedAt: 0 };

const fetchAppleKeys = async () => {
  if (appleKeyCache.keys && Date.now() - appleKeyCache.fetchedAt < 3600 * 1000) {
    return appleKeyCache.keys;
  }
  const { data } = await axios.get('https://appleid.apple.com/auth/keys', { timeout: 8000 });
  appleKeyCache.keys = (data && data.keys) || [];
  appleKeyCache.fetchedAt = Date.now();
  return appleKeyCache.keys;
};

// Apple Sign In：identityToken 是 Apple 用 RS256 签名的 JWT，必须验签 + 校验 iss/aud/exp
const verifyAppleIdentityToken = async (identityToken) => {
  if (!identityToken || String(identityToken).split('.').length !== 3) {
    throw new Error('Apple 登录需要有效的 identityToken');
  }

  const jwt = require('jsonwebtoken');
  const decoded = jwt.decode(identityToken, { complete: true });
  if (!decoded || !decoded.header || !decoded.payload) {
    throw new Error('Apple 身份令牌格式错误');
  }

  const keys = await fetchAppleKeys();
  const jwk = keys.find((k) => k.kid === decoded.header.kid);
  if (!jwk) {
    throw new Error('Apple 公钥不匹配');
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const payload = jwt.verify(identityToken, publicKey, {
    algorithms: ['RS256'],
    issuer: 'https://appleid.apple.com'
  });

  const expectedAud = process.env.APPLE_CLIENT_ID;
  if (expectedAud && payload.aud !== expectedAud) {
    throw new Error('Apple 令牌受众不匹配');
  }

  return { openId: payload.sub, unionId: payload.sub };
};

const loginWithThird = async (type, code) => {
  let identity;

  if (type === 'wechat') {
    identity = await verifyWechatCode(code);
  } else if (type === 'apple') {
    identity = await verifyAppleIdentityToken(code);
  } else {
    throw new Error('不支持的第三方登录类型');
  }

  let user = await User.findOne({
    where: type === 'wechat' ? { open_id: identity.openId } : { unionid: identity.openId }
  });

  let isNewUser = false

  if (!user) {
    user = await User.create({
      open_id: type === 'wechat' ? identity.openId : null,
      unionid: type !== 'wechat' ? identity.openId : null,
      nickname: type + '用户',
      platform: type,
      create_time: getTimestamp(),
      last_login_time: getTimestamp()
    });
    isNewUser = true
  } else {
    await user.update({
      last_login_time: getTimestamp()
    });
  }

  if (isNewUser) {
    await ensureUserIdValid(user)
  }

  // 管理后台禁用（status!==1）的账号不得通过第三方登录换发新令牌
  // （新注册实例尚未回读数据库默认值 status=1，只对存量账号校验）
  if (!isNewUser && Number(user.status) !== 1) {
    throw new Error('账号已被禁用');
  }

  const tokens = generateTokenPair({ userId: user.id });

  return {
    userId: user.id,
    ...tokens,
    vip: user.vip,
    vipExpireTime: user.vip_expire_time || 0
  };
};

const verifyPassword = async (password, hashedPassword) => {
  return bcrypt.compare(password, hashedPassword);
};

const changePassword = async (userId, oldPassword, newPassword) => {
  // 审计 M-8：User 默认作用域排除 password，需显式 withPassword 才能取回口令哈希
  const user = await User.scope('withPassword').findByPk(userId);
  
  if (!user || !user.password) {
    throw new Error('用户不存在或未设置密码');
  }
  
  const isValid = await verifyPassword(oldPassword, user.password);
  
  if (!isValid) {
    throw new Error('原密码错误');
  }
  
  // 审计 H-5（补口）：改密与重置密码同一取向——先确认旧会话可被吊销，再写库。
  // 否则「密码已改、旧令牌仍有效」的窗口会一直留到令牌自然过期。
  const revoked = await tokenRevocation.revokeAllUserTokens(userId);
  if (!revoked.verifiable && tokenRevocation.revocationFailMode() === 'closed') {
    throw new Error('REVOCATION_UNAVAILABLE');
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  await user.update({ password: hashedPassword });

  return { devicesRevoked: revoked.ok };
};

const loginWithPassword = async (username, password) => {
  // 审计 M-8：User 默认作用域排除 password，需显式 withPassword 才能取回口令哈希
  const user = await User.scope('withPassword').findOne({
    where: {
      [Op.or]: [
        { username: username },
        // B-7：手机号登录走盲索引（username 不是手机号时哈希不会命中，等价于只按 username 查）
        { mobile_hash: hashMobile(username) }
      ]
    }
  });

  if (!user) {
    throw new Error('用户不存在');
  }

  if (!user.password) {
    throw new Error('该用户未设置密码');
  }

  const isValid = await verifyPassword(password, user.password);

  if (!isValid) {
    throw new Error('密码错误');
  }

  // 审计 BUG-01：禁用/封禁（status!==1）的账号此前仍能正常登录换发令牌，
  // 导致管理端「禁用用户」只对已登录会话生效、登录入口完全绕过。此处与 authMiddleware 口径一致。
  if (Number(user.status) !== 1) {
    throw new Error('账号已被禁用');
  }

  await user.update({ last_login_time: getTimestamp() });

  const tokens = generateTokenPair({ userId: user.id });

  return {
    userId: user.id,
    ...tokens,
    nickname: user.nickname,
    avatar: user.avatar,
    vip: user.vip,
    vipExpireTime: user.vip_expire_time || 0,
    balance: user.money,
    fansCount: user.fans_num
  };
};

const refreshToken = async (refreshTokenStr) => {
  if (!refreshTokenStr) {
    throw new Error('refresh token不能为空');
  }

  // 审计 H-5：刷新链路也要查吊销。水位线键的 TTL 按 refresh 寿命设置正是为了覆盖这里——
  // 否则「全端下线」7 天后键自动清理，一枚 30 天期的被盗 refresh 又能重新换取 access 令牌。
  const decodedRefresh = verifyToken(refreshTokenStr, [TOKEN_TYPES.REFRESH]);
  if (!decodedRefresh) {
    throw new Error('无效的refresh token');
  }

  const revocation = await tokenRevocation.checkRevocation(refreshTokenStr, decodedRefresh);
  if (revocation.revoked) {
    throw new Error('REFRESH_REVOKED');
  }
  if (!revocation.verifiable && tokenRevocation.revocationFailMode() === 'closed') {
    throw new Error('REVOCATION_UNAVAILABLE');
  }

  const newTokens = refreshAccessToken(refreshTokenStr);
  
  const decoded = verifyToken(newTokens.accessToken, [TOKEN_TYPES.ACCESS]);
  if (!decoded) {
    throw new Error('生成的token无效');
  }
  
  const user = await User.findByPk(decoded.userId);
  if (!user) {
    throw new Error('用户不存在');
  }

  // OBS-04：refresh 轮换——旧 refresh 换取新对后立即拉黑，避免同一枚长效令牌被反复复用。
  // 与登出/管理端刷新同一取向：生产无法确认旧 refresh 已作废时不签发新令牌。
  const revoked = await tokenRevocation.revokeToken(refreshTokenStr);
  if (!revoked.verifiable && tokenRevocation.revocationFailMode() === 'closed') {
    throw new Error('REVOCATION_UNAVAILABLE');
  }

  return {
    ...newTokens,
    userId: user.id,
    nickname: user.nickname,
    avatar: user.avatar
  };
};

const followUser = async (userId, targetUserId, action = 1) => {
  if (userId === targetUserId) {
    throw new Error('不能关注自己');
  }

  const targetUser = await User.findByPk(targetUserId);
  if (!targetUser) {
    throw new Error('目标用户不存在');
  }

  const existingFollow = await UserFollow.findOne({
    where: { follower_id: userId, following_id: targetUserId }
  });

  // action: 1=关注 0=取消关注；幂等，避免重复点击造成反复关注/取关
  // 审计 M4：关注记录与粉丝数必须同一事务，否则中途失败会出现"记录了关注但粉丝数没加"的脏数据
  if (action === 0) {
    if (existingFollow) {
      const sequelize = require('../config/mysql');
      const transaction = await sequelize.transaction();
      try {
        await existingFollow.destroy({ transaction });
        await User.decrement('fans_num', { where: { id: targetUserId }, transaction });
        await transaction.commit();
      } catch (e) {
        await transaction.rollback();
        throw e;
      }
    }
    return { isFollow: false };
  }

  if (existingFollow) {
    return { isFollow: true };
  }

  const sequelize = require('../config/mysql');
  const transaction = await sequelize.transaction();
  try {
    await UserFollow.create({
      follower_id: userId,
      following_id: targetUserId,
      create_time: getTimestamp()
    }, { transaction });

    await User.increment('fans_num', { where: { id: targetUserId }, transaction });
    await transaction.commit();
    // U-12：新粉丝通知（失败不影响关注）
    try {
      const follower = await User.findByPk(userId);
      await notificationCenterService.create(
        targetUserId,
        'follow',
        '新粉丝',
        `${follower?.nickname || '有人'} 关注了你`,
        { userId: Number(userId) }
      );
    } catch (e) { /* 通知失败降级 */ }
  } catch (e) {
    await transaction.rollback();
    throw e;
  }

  return { isFollow: true };
};

const getUserInfo = async (userId, targetUserId) => {
  const user = await User.findByPk(targetUserId);
  
  if (!user) {
    throw new Error('用户不存在');
  }
  
  let isFollow = false;
  
  if (userId) {
    const follow = await UserFollow.findOne({
      where: { follower_id: userId, following_id: targetUserId }
    });
    isFollow = !!follow;
  }
  
  const info = {
    userId: user.id,
    nickname: user.nickname,
    avatar: user.avatar,
    city: user.city,
    vip: user.vip,
    vipExpireTime: user.vip_expire_time || 0,
    fansCount: user.fans_num,
    isFollow,
    description: user.dec,
    sex: user.sex
  };

  // 余额/礼物流水只对本人可见：历史实现无条件返回，
  // 任何登录用户只要带上 ?userId=别人ID 就能查到对方余额。
  if (Number(userId) === Number(targetUserId)) {
    info.balance = user.money;
    info.giftBalance = user.gift_money;
    // 仅本人可见脱敏手机号；客户端设置页此前写死 138****8888，与真实绑定号不符。
    try {
      const plain = decryptMobile(user.mobile);
      if (plain) info.mobile = String(plain).replace(/^(\d{3})\d+(\d{4})$/, '$1****$2');
    } catch (e) { /* 解密切换期失败时不暴露任何手机号 */ }
  }

  // P2-7：扩展资料（生日/身高/职业/爱好/擅长游戏/价格/背景图/标签）存偏好 JSON。
  // 公开字段所有查看者可见；wechat/email 属联系方式，只在本人查看自己时下发。
  const profileExtra = await userPrefService.getProfileExtra(targetUserId);
  info.profileExtra = userPrefService.profileExtraForViewer(
    profileExtra,
    Number(userId) === Number(targetUserId)
  );

  return info;
};

const updateUserInfo = async (userId, updateData) => {
  const payload = updateData && typeof updateData === 'object' ? updateData : {};
  const allowedFields = ['nickname', 'avatar', 'city', 'sex', 'dec'];
  
  const filteredData = {};
  for (const key of allowedFields) {
    if (payload[key] !== undefined) {
      const dbKey = key === 'nickname' ? 'nickname' : 
                   key === 'avatar' ? 'avatar' :
                   key === 'city' ? 'city' :
                   key === 'sex' ? 'sex' : 'dec';
      filteredData[dbKey] = payload[key];
    }
  }
  
  // 空对象不再执行 UPDATE（只提交 profileExtra 的请求不应触发一次空更新）
  if (Object.keys(filteredData).length > 0) {
    await User.update(filteredData, { where: { id: userId } });
  }

  // P2-7：扩展字段与基础字段分开落库（基础字段在 xn_user，扩展字段在 xn_user_pref.data.profileExtra）。
  // 兼容提交 JSON 字符串的旧客户端；非对象/空对象不触发偏好写入，避免无意义地建 pref 行。
  let profileExtra = payload.profileExtra;
  if (typeof profileExtra === 'string') {
    try { profileExtra = JSON.parse(profileExtra); } catch (e) { profileExtra = null; }
  }
  if (profileExtra && typeof profileExtra === 'object' && !Array.isArray(profileExtra)) {
    await userPrefService.saveProfileExtra(userId, profileExtra);
  }
  
  return true;
};

module.exports = {
  register,
  loginWithMobile,
  loginWithThird,
  loginWithPassword,
  verifyPassword,
  changePassword,
  followUser,
  getUserInfo,
  updateUserInfo,
  refreshToken
};
