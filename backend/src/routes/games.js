const express = require('express');
const router = express.Router();
const gamesController = require('../controllers/games');
const recommendBoostController = require('../controllers/recommendBoost');
const { authMiddleware, optionalAuth, validate, validateQuery, LIMITS } = require('../middlewares');

// P3-01：公开搜索原先对 keyword 无长度上限，2000 字符也会直接进 LIKE 查询并落日志。
// 在入口按 50 字符拦截（正常搜索词远小于该值），避免超长输入放大查询与日志开销。
const searchCompanionsQuerySchema = {
  fields: {
    keyword: { type: 'string', maxLength: 50 }
  }
};

// 《未完成事项清单》B-13：搭子订单/服务写接口统一入参校验
const orderIdSchema = {
  required: ['orderId'],
  fields: { orderId: { type: 'integer', min: 1, max: LIMITS.ID_MAX } }
};
const rejectOrderSchema = {
  required: ['orderId'],
  fields: {
    orderId: { type: 'integer', min: 1, max: LIMITS.ID_MAX },
    reason: { type: 'string', maxLength: 200 }
  }
};
const cancelOrderSchema = {
  required: ['orderId'],
  fields: {
    orderId: { type: 'integer', min: 1, max: LIMITS.ID_MAX },
    role: { type: 'string', enum: ['user', 'companion'], maxLength: 16 },
    reason: { type: 'string', maxLength: 200 }
  }
};
const applyCompanionSchema = {
  required: ['gameId', 'price'],
  fields: {
    gameId: { type: 'integer', min: 1, max: LIMITS.ID_MAX },
    price: { type: 'number', min: 0.01, max: LIMITS.MONEY_MAX },
    tags: { type: 'string', maxLength: 255 },
    description: { type: 'string', maxLength: 1000 },
    icon: { type: 'string', maxLength: 512 },
    voiceIntro: { type: 'string', maxLength: 512 },
    voiceTime: { type: 'integer', min: 0, max: 600 },
    serviceType: { type: 'string', maxLength: 32 },
    // P1-9 入驻资料 5 字段（长度与 xn_companion_profile 列宽一致）
    city: { type: 'string', maxLength: 50 },
    skillLevel: { type: 'string', maxLength: 20 },
    zone: { type: 'string', maxLength: 50 },
    position: { type: 'string', maxLength: 50 },
    playType: { type: 'string', maxLength: 20 }
  }
};
const evaluateOrderSchema = {
  required: ['orderId', 'rating'],
  fields: {
    orderId: { type: 'integer', min: 1, max: LIMITS.ID_MAX },
    rating: { type: 'integer', min: 1, max: 5 },
    comment: { type: 'string', maxLength: 500 }
  }
};
const appealOrderSchema = {
  required: ['orderId'],
  fields: {
    orderId: { type: 'integer', min: 1, max: LIMITS.ID_MAX },
    reason: { type: 'string', maxLength: 500 }
  }
};
const serviceIdSchema = {
  required: ['serviceId'],
  fields: { serviceId: { type: 'integer', min: 1, max: LIMITS.ID_MAX } }
};
// 推荐热门：场景只接受四个固定值，时长只接受 1~12 小时整数
const recommendBoostSchema = {
  required: ['scene', 'hours'],
  fields: {
    scene: { type: 'string', enum: ['recommend', 'friend', 'offline', 'online'], maxLength: 16 },
    hours: { type: 'integer', min: 1, max: 12 }
  }
};

router.get('/categories', gamesController.getCategories);
// U-18：线下服务目录（真实 gameId）
router.get('/offline-services', gamesController.getOfflineServices);
// 首页公开搭子列表（不依赖登录态，供未登录用户浏览）
router.get('/companions', gamesController.getCompanions);
// 公开搜索：未登录可搜搭子，服务层仍按隐私开关过滤
router.get('/search', optionalAuth, validateQuery(searchCompanionsQuerySchema), gamesController.searchCompanions);
// 派单大厅：待抢悬赏单
router.get('/pool', authMiddleware, gamesController.getPool);
router.post('/grab', authMiddleware, validate(orderIdSchema), gamesController.grabOrder);
// 指定搭子订单：接单 / 拒单（拒单全额退款）
router.post('/accept', authMiddleware, validate(orderIdSchema), gamesController.acceptOrder);
router.post('/reject', authMiddleware, validate(rejectOrderSchema), gamesController.rejectOrder);
// 搭子端「我的服务」
router.get('/my-services', authMiddleware, gamesController.getMyServices);
router.post('/toggle-service', authMiddleware, validate(serviceIdSchema), gamesController.toggleServiceStatus);
router.post('/abandon-service', authMiddleware, validate(serviceIdSchema), gamesController.abandonService);
router.post('/start', authMiddleware, validate(orderIdSchema), gamesController.startOrder);
router.post('/complete', authMiddleware, validate(orderIdSchema), gamesController.completeOrder);
router.post('/cancel', authMiddleware, validate(cancelOrderSchema), gamesController.cancelOrder);
router.get('/orders', authMiddleware, gamesController.getOrders);
router.post('/apply', authMiddleware, validate(applyCompanionSchema), gamesController.applyAsCompanion);
router.get('/apply/status', authMiddleware, gamesController.getApplyStatus);
router.get('/companions/:companionId', authMiddleware, gamesController.getCompanionDetail);
router.post('/evaluate', authMiddleware, validate(evaluateOrderSchema), gamesController.evaluateOrder);
router.post('/appeal', authMiddleware, validate(appealOrderSchema), gamesController.appealOrder);
router.get('/order-detail', authMiddleware, gamesController.getOrderDetail);
router.get('/statistics', authMiddleware, gamesController.getStatistics);
// 推荐热门（上热门）：购买页价格与进行中记录 / 确认购买扣金币
router.get('/recommend-boost/options', authMiddleware, recommendBoostController.getOptions);
router.post('/recommend-boost', authMiddleware, validate(recommendBoostSchema), recommendBoostController.create);

module.exports = router;
