const { recommendBoostService } = require('../services');
const response = require('../utils/response');
const logger = require('../utils/logger');

// C 端「推荐热门」购买页数据：4 场景 × 1~12 小时价格、余额、进行中记录
const getOptions = async (req, res) => {
  try {
    const data = await recommendBoostService.getBoostOptions(req.userId);
    response.success(res, data);
  } catch (error) {
    logger.error('获取推荐热门选项错误:', error);
    response.error(res, error.message);
  }
};

// 确认上热门：服务端计价并扣金币，成功后返回本次生效期
const create = async (req, res) => {
  try {
    const { scene, hours } = req.body;
    const data = await recommendBoostService.createBoost(req.userId, { scene, hours });
    response.success(res, data, '上热门成功');
  } catch (error) {
    logger.error('购买推荐热门错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

module.exports = {
  getOptions,
  create
};
