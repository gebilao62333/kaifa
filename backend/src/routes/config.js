const express = require('express');
const router = express.Router();
const response = require('../utils/response');
const logger = require('../utils/logger');
const { authMiddleware } = require('../middlewares');
const callConfigService = require('../services/callConfigService');
const settingsService = require('../services/settingsService');
const { User } = require('../models');

// 首页 / 全局配置
router.get('/home', (req, res) => {
  try {
    response.success(res, {
      appName: 'eu搭子',
      hotline: '400-888-8888',
      customerService: { wechat: 'eudazi_kf', qq: '800888888' },
      contact: { email: 'support@eudazi.com' },
      about: 'eu搭子 - 专业游戏搭子与社交平台',
      rules: '请文明搭子，禁止欺诈与违规内容。',
      features: {
        rechargeOpen: true,
        withdrawOpen: true,
        vipOpen: true,
        publishOpen: true
      }
    });
  } catch (error) {
    logger.error('获取首页配置错误:', error);
    response.error(res, error.message);
  }
});

// 登录页公开配置：第三方登录开关（管理后台「系统设置」可开关）。
// 读取失败/未配置时按开启处理，避免设置表异常导致登录页错误地隐藏登录方式。
router.get('/login', async (req, res) => {
  try {
    const [wechatLoginEnabled, qqLoginEnabled] = await Promise.all([
      settingsService.getBooleanSetting('wechatLoginEnabled', true),
      settingsService.getBooleanSetting('qqLoginEnabled', true)
    ]);
    response.success(res, { wechatLoginEnabled, qqLoginEnabled });
  } catch (error) {
    logger.error('获取登录配置错误:', error);
    response.success(res, { wechatLoginEnabled: true, qqLoginEnabled: true });
  }
});

// 充值支付方式开关（管理后台「系统设置 → 功能开关」可开关）。
// 读取失败/未配置时按开启处理，避免设置表异常导致用户端无法充值。
router.get('/payment', async (req, res) => {
  try {
    const [alipayEnabled, wechatPayEnabled] = await Promise.all([
      settingsService.getBooleanSetting('alipayEnabled', true),
      settingsService.getBooleanSetting('wechatPayEnabled', true)
    ]);
    response.success(res, { alipayEnabled, wechatPayEnabled });
  } catch (error) {
    logger.error('获取支付方式开关错误:', error);
    response.success(res, { alipayEnabled: true, wechatPayEnabled: true });
  }
});

// 业务申请暂停开关（管理后台「搭子申请 → 暂停业务申请」控制）。
// 读取失败/未配置时按未暂停处理，避免设置表异常导致用户端无法申请。
router.get('/companion-apply', async (req, res) => {
  try {
    const paused = await settingsService.getBooleanSetting('companionAllPaused', false);
    response.success(res, { paused });
  } catch (error) {
    logger.error('获取业务申请开关错误:', error);
    response.success(res, { paused: false });
  }
});

// 邀请有礼：分享入口与二维码入口开关（管理后台「系统设置 → 分享功能开关」控制分享）。
// 二维码开关缺省为开启；读取失败时同样按开启处理，避免邀请页因配置异常隐藏入口。
router.get('/invite', async (req, res) => {
  try {
    const [shareEnabled, qrEnabled] = await Promise.all([
      settingsService.getBooleanSetting('shareEnabled', true),
      settingsService.getBooleanSetting('inviteQrEnabled', true)
    ]);
    response.success(res, { shareEnabled, qrEnabled });
  } catch (error) {
    logger.error('获取邀请配置错误:', error);
    response.success(res, { shareEnabled: true, qrEnabled: true });
  }
});

// 通话配置：通道策略 + ICE 服务器（含临时 TURN 凭据）
// 需登录：TURN 临时凭据与用户绑定，便于溯源与限速
router.get('/call', authMiddleware, (req, res) => {
  try {
    response.success(res, callConfigService.getCallConfig(req.userId));
  } catch (error) {
    logger.error('获取通话配置错误:', error);
    response.error(res, error.message);
  }
});

// 在线客服：从环境变量读取真实客服账号（逗号分隔），未配置时明确告知前端，
// 不再由客户端硬编码 1001-1005 这类不存在的用户 ID（点进去必然会话加载失败）。
router.get('/support', authMiddleware, async (req, res) => {
  try {
    const ids = String(process.env.CUSTOMER_SERVICE_USER_IDS || process.env.CUSTOMER_SERVICE_USER_ID || '')
      .split(',')
      .map((id) => parseInt(id, 10))
      .filter((id) => Number.isSafeInteger(id) && id > 0);
    if (ids.length === 0) {
      return response.success(res, { configured: false, agents: [] }, '客服未配置');
    }
    const users = await User.findAll({
      where: { id: ids, status: 1 },
      attributes: ['id', 'nickname', 'avatar']
    });
    const byId = new Map(users.map((u) => [Number(u.id), u]));
    const agents = ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((u) => ({ userId: Number(u.id), nickname: u.nickname || '', avatar: u.avatar || '' }));
    response.success(res, { configured: agents.length > 0, agents });
  } catch (error) {
    logger.error('获取客服账号错误:', error);
    response.error(res, error.message);
  }
});

module.exports = router;
