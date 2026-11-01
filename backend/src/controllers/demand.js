const { demandService } = require('../services');
const response = require('../utils/response');
const logger = require('../utils/logger');

const createDemand = async (req, res) => {
  try {
    // duration 不再由客户端传入，服务端按 date + 起止时间按分钟精确计算
    // endDate 可选：多选日期生成跨天单时传最后一天，不传视为与 date 同一天
    const { serviceType, game, date, endDate, startTime, endTime, budget, remark, offlineLocation } = req.body;

    if (!serviceType || !game || !date || !startTime || !endTime || !budget) {
      return response.badRequest(res, '必填字段不能为空');
    }

    const result = await demandService.createDemand(
      req.userId,
      serviceType,
      game,
      date,
      endDate,
      startTime,
      endTime,
      budget,
      remark,
      offlineLocation
    );
    response.created(res, result, '需求发布成功');
  } catch (error) {
    logger.error('发布需求错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const getDemandList = async (req, res) => {
  try {
    const { page = 1, pageSize = 10 } = req.query;
    
    const result = await demandService.getDemandList(req.userId, parseInt(page), parseInt(pageSize));
    response.success(res, result);
  } catch (error) {
    logger.error('获取需求列表错误:', error);
    response.error(res, error.message);
  }
};

const getDemandDetail = async (req, res) => {
  try {
    const { demandId } = req.query;
    
    if (!demandId) {
      return response.badRequest(res, '需求ID不能为空');
    }

    const result = await demandService.getDemandDetail(parseInt(demandId), req.userId);
    response.success(res, result);
  } catch (error) {
    logger.error('获取需求详情错误:', error);
    // BUG-07：业务错误「需求不存在」此前落在 500，按语义映射为 404
    if (error.message === '需求不存在') {
      return response.notFound(res, error.message);
    }
    if (String(error.message).startsWith('无权')) {
      return response.forbidden(res, error.message);
    }
    response.error(res, error.message);
  }
};

const cancelDemand = async (req, res) => {
  try {
    const { demandId } = req.body;
    
    if (!demandId) {
      return response.badRequest(res, '需求ID不能为空');
    }

    await demandService.cancelDemand(req.userId, parseInt(demandId));
    response.success(res, {}, '已取消需求');
  } catch (error) {
    logger.error('取消需求错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

module.exports = {
  createDemand,
  getDemandList,
  getDemandDetail,
  cancelDemand
};
