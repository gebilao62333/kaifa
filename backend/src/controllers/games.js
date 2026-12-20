const { gamesService } = require('../services');
const response = require('../utils/response');
const logger = require('../utils/logger');

const getCategories = async (req, res) => {
  try {
    const result = await gamesService.getCategories();
    response.success(res, result);
  } catch (error) {
    logger.error('获取游戏分类错误:', error);
    response.error(res, error.message);
  }
};

// U-18：线下服务目录（真实 gameId）
const getOfflineServices = async (req, res) => {
  try {
    const result = await gamesService.getOfflineServices();
    response.success(res, { list: result, total: result.length });
  } catch (error) {
    logger.error('获取线下服务错误:', error);
    response.error(res, error.message);
  }
};

// 推荐位未配置（configured=false）时，把「上热门」进行中的卡片去重后插到回落列表最前。
// 只在第一页插入，避免翻页时重复出现同一批热门用户。
const mergeBoostedCompanions = async (scene, page, payload) => {
  if (Number(page) !== 1) return payload;
  const boosted = await gamesService.getActiveBoostCompanions(scene);
  if (!boosted.length) return payload;
  const existing = new Set((payload.list || []).map(item => Number(item.userId)));
  const extra = boosted.filter(item => !existing.has(Number(item.userId)));
  if (!extra.length) return payload;
  return {
    ...payload,
    list: [...extra, ...(payload.list || [])],
    total: (Number(payload.total) || 0) + extra.length,
    boosted: true
  };
};

const getCompanions = async (req, res) => {
  try {
    const { gameId, page = 1, pageSize = 20, serviceType, sort, scene } = req.query;
    // 交友页热榜：选好「交友口号」的用户与审核通过的搭子合并，
    // 按粉丝数+获赞数综合热度取前 15（与 gameId/serviceType 的分类浏览模式互斥）
    if (scene === 'hot') {
      const result = await gamesService.getHotRecommendCompanions();
      return response.success(res, result);
    }
    // 运营推荐位（recommend=首页热门推荐，friend=交友页推荐，offline/online=线下/线上搭子）：
    // 管理端「推荐管理」已配置时按配置下发（上热门用户已在服务层置顶）；
    // 未配置（configured=false）按场景回落默认数据源，并补插上热门卡片
    if (scene === 'recommend' || scene === 'friend' || scene === 'offline' || scene === 'online') {
      const result = await gamesService.getSceneRecommendCompanions(scene, parseInt(page), parseInt(pageSize));
      if (result.configured) {
        return response.success(res, result);
      }
      // 交友页回落热榜（固定 Top15，不分页）；线下/线上回落对应 serviceType 的默认搭子列表
      if (scene === 'friend') {
        const hot = await gamesService.getHotRecommendCompanions();
        const merged = await mergeBoostedCompanions(scene, page, { ...hot, configured: false });
        return response.success(res, merged);
      }
      const fallbackOptions = (scene === 'offline' || scene === 'online') ? { serviceType: scene } : {};
      const fallback = await gamesService.getCompanions(null, parseInt(page), parseInt(pageSize), fallbackOptions);
      const merged = await mergeBoostedCompanions(scene, page, { ...fallback, configured: false });
      return response.success(res, merged);
    }
    const result = await gamesService.getCompanions(
      gameId ? parseInt(gameId) : null,
      parseInt(page),
      parseInt(pageSize),
      { serviceType, sort }
    );
    response.success(res, result);
  } catch (error) {
    logger.error('获取搭子列表错误:', error);
    response.error(res, error.message);
  }
};

const grabOrder = async (req, res) => {
  try {
    const { orderId } = req.body;
    
    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }
    
    const result = await gamesService.grabOrder(req.userId, parseInt(orderId));
    response.success(res, result, '抢单成功');
  } catch (error) {
    logger.error('抢单错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const acceptOrder = async (req, res) => {
  try {
    const { orderId } = req.body;

    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }

    await gamesService.acceptOrder(req.userId, parseInt(orderId));
    response.success(res, {}, '已接单');
  } catch (error) {
    logger.error('接单错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const rejectOrder = async (req, res) => {
  try {
    const { orderId, reason } = req.body;

    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }

    const result = await gamesService.rejectOrder(req.userId, parseInt(orderId), reason);
    response.success(res, result, '已拒单，用户支付金额已全额退回');
  } catch (error) {
    logger.error('拒单错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const startOrder = async (req, res) => {  try {
    const { orderId } = req.body;
    
    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }
    
    await gamesService.startOrder(req.userId, parseInt(orderId));
    response.success(res, {}, '已开始搭子');
  } catch (error) {
    logger.error('开始搭子错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const completeOrder = async (req, res) => {
  try {
    const { orderId } = req.body;
    
    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }
    
    await gamesService.completeOrder(req.userId, parseInt(orderId));
    response.success(res, {}, '已完成搭子');
  } catch (error) {
    logger.error('完成订单错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const cancelOrder = async (req, res) => {
  try {
    const { orderId, role } = req.body;
    
    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }
    
    await gamesService.cancelOrder(req.userId, parseInt(orderId), role);
    response.success(res, {}, '取消成功');
  } catch (error) {
    logger.error('取消订单错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const getOrders = async (req, res) => {
  try {
    const { role, status, page = 1, pageSize = 20 } = req.query;
    
    const result = await gamesService.getOrders(
      req.userId,
      role || 'user',
      status !== undefined ? parseInt(status) : undefined,
      parseInt(page),
      parseInt(pageSize)
    );
    response.success(res, result);
  } catch (error) {
    logger.error('获取订单列表错误:', error);
    response.error(res, error.message);
  }
};

const applyAsCompanion = async (req, res) => {
  try {
    const { gameId, price, tags, description, icon, voiceIntro, voiceTime, serviceType, edit,
      city, skillLevel, zone, position, playType } = req.body;
    
    if (!gameId || !price) {
      return response.badRequest(res, '游戏ID和价格不能为空');
    }
    
    await gamesService.applyAsCompanion(
      req.userId,
      parseInt(gameId),
      parseFloat(price),
      tags,
      {
        description,
        icon,
        voiceIntro,
        voiceTime,
        serviceType,
        // P1-9：入驻资料 5 字段透传给服务层落库
        city,
        skillLevel,
        zone,
        position,
        playType,
        ...((edit === true || edit === 'true') ? { edit: true } : {})
      }
    );
    response.success(res, {}, (edit === true || edit === 'true') ? '服务信息已更新' : '申请已提交，等待审核');
  } catch (error) {
    logger.error('申请搭子错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const getApplyStatus = async (req, res) => {
  try {
    // serviceType 可选：指定后只查该业务类型的档案（线上/线下各自独立审核）
    const result = await gamesService.getApplyStatus(req.userId, req.query.serviceType);
    response.success(res, result);
  } catch (error) {
    logger.error('获取申请状态错误:', error);
    response.error(res, error.message);
  }
};

const searchCompanions = async (req, res) => {
  try {
    const { keyword, gameId, page = 1, pageSize = 20 } = req.query;
    const result = await gamesService.searchCompanions(
      keyword || null,
      gameId ? parseInt(gameId) : null,
      parseInt(page),
      parseInt(pageSize)
    );
    response.success(res, result);
  } catch (error) {
    logger.error('搜索搭子错误:', error);
    response.error(res, error.message);
  }
};

const getCompanionDetail = async (req, res) => {
  try {
    const { companionId } = req.params;
    if (!companionId) {
      return response.badRequest(res, '搭子ID不能为空');
    }

    const companion = await gamesService.getCompanionDetail(parseInt(companionId));
    response.success(res, companion);
  } catch (error) {
    logger.error('获取搭子详情错误:', error);
    if (error.message === '搭子不存在') {
      response.notFound(res, error.message);
    } else {
      response.error(res, error.message);
    }
  }
};

const evaluateOrder = async (req, res) => {
  try {
    const { orderId, rating, comment } = req.body;
    if (!orderId || !rating) {
      return response.badRequest(res, '订单ID和评分不能为空');
    }

    const result = await gamesService.evaluateOrder(req.userId, parseInt(orderId), parseInt(rating), comment);
    response.success(res, result, '评价成功');
  } catch (error) {
    logger.error('评价订单错误:', error);
    // 审计 B-14：此前除 404/403 外的业务错误（「订单尚未完成」「该订单已评价」
    // 「评分需在 1-5 之间」）全部落到 500，状态码语义不统一。这里按业务含义分流：
    //   404 资源不存在 / 403 越权 / 409 状态冲突（未完成、已评价）/ 400 参数非法/
    //   其余未知错误仍是 500，避免把真实故障伪装成业务错误。
    if (error.message === '订单不存在') {
      response.notFound(res, error.message);
    } else if (error.message === '无权评价他人订单') {
      response.forbidden(res, error.message);
    } else if (error.message === '订单尚未完成' || error.message === '该订单已评价') {
      response.conflict(res, error.message);
    } else if (error.message === '评分需在 1-5 之间') {
      response.badRequest(res, error.message);
    } else {
      response.error(res, error.message);
    }
  }
};

const getOrderDetail = async (req, res) => {
  try {
    const { orderId } = req.query;
    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }

    const order = await gamesService.getOrderDetail(parseInt(orderId), req.userId);
    response.success(res, order);
  } catch (error) {
    logger.error('获取订单详情错误:', error);
    if (error.message === '订单不存在') {
      response.notFound(res, error.message);
    } else if (String(error.message).startsWith('无权')) {
      // 审计 B-11：越权访问应返回 403，而不是 500
      response.forbidden(res, error.message);
    } else {
      response.error(res, error.message);
    }
  }
};

const getStatistics = async (req, res) => {
  try {
    const statistics = await gamesService.getStatistics(req.userId);
    response.success(res, statistics);
  } catch (error) {
    logger.error('获取统计数据错误:', error);
    response.error(res, error.message);
  }
};

// 派单大厅：待抢悬赏单列表
const getPool = async (req, res) => {
  try {
    const { gameId, page = 1, pageSize = 20 } = req.query;
    const result = await gamesService.getPool(
      req.userId,
      gameId ? parseInt(gameId) : null,
      parseInt(page),
      parseInt(pageSize)
    );
    response.success(res, result);
  } catch (error) {
    logger.error('获取派单池错误:', error);
    response.error(res, error.message);
  }
};

// 我的服务（搭子端）
const getMyServices = async (req, res) => {
  try {
    const result = await gamesService.getMyServices(req.userId);
    response.success(res, result);
  } catch (error) {
    logger.error('获取我的服务错误:', error);
    response.error(res, error.message);
  }
};

// 服务上下线切换
const toggleServiceStatus = async (req, res) => {
  try {
    const { serviceId } = req.body;

    if (!serviceId) {
      return response.badRequest(res, '服务ID不能为空');
    }

    const result = await gamesService.toggleServiceStatus(req.userId, parseInt(serviceId));
    response.success(res, result, result.status === 2 ? '已开启接单' : '已暂停接单');
  } catch (error) {
    logger.error('切换服务状态错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

// 放弃被拒的服务档案
const abandonService = async (req, res) => {
  try {
    const { serviceId } = req.body;

    if (!serviceId) {
      return response.badRequest(res, '服务ID不能为空');
    }

    const result = await gamesService.abandonService(req.userId, parseInt(serviceId));
    response.success(res, result, '已放弃该服务');
  } catch (error) {
    logger.error('放弃服务错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const appealOrder = async (req, res) => {
  try {
    const { orderId, reason } = req.body;
    if (!orderId) {
      return response.badRequest(res, '订单ID不能为空');
    }
    await gamesService.appealOrder(req.userId, parseInt(orderId), reason || '');
    response.success(res, {}, '申诉已提交');
  } catch (error) {
    logger.error('订单申诉错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

module.exports = {
  getCategories,
  getOfflineServices,
  getCompanions,
  searchCompanions,
  getPool,
  grabOrder,
  acceptOrder,
  rejectOrder,
  startOrder,
  completeOrder,
  cancelOrder,
  getOrders,
  applyAsCompanion,
  getApplyStatus,
  getMyServices,
  toggleServiceStatus,
  abandonService,
  getCompanionDetail,
  evaluateOrder,
  getOrderDetail,
  getStatistics,
  appealOrder
};
