const { reserveService } = require('../services');
const response = require('../utils/response');
const logger = require('../utils/logger');

const createReserve = async (req, res) => {
  try {
    const { companionId, gameId, date, time, endTime, duration, price, remark, serviceType, offlineLocation } = req.body;
    
    if (!companionId || !date || !time) {
      return response.badRequest(res, '搭子ID、日期和时间不能为空');
    }
    
    const result = await reserveService.createReserve(
      req.userId,
      parseInt(companionId),
      gameId ? parseInt(gameId) : 0,
      date,
      time,
      { duration, price, remark, serviceType, endTime, offlineLocation }
    );
    response.created(res, result, '预约成功');
  } catch (error) {
    logger.error('创建预约错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const confirmReserve = async (req, res) => {
  try {
    const { reserveId } = req.body;
    
    if (!reserveId) {
      return response.badRequest(res, '预约ID不能为空');
    }
    
    await reserveService.confirmReserve(req.userId, parseInt(reserveId));
    response.success(res, {}, '已确认预约');
  } catch (error) {
    logger.error('确认预约错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const rejectReserve = async (req, res) => {
  try {
    const { reserveId, reason } = req.body;
    
    if (!reserveId) {
      return response.badRequest(res, '预约ID不能为空');
    }
    
    const result = await reserveService.rejectReserve(req.userId, parseInt(reserveId), reason);
    response.success(res, result, '已拒绝预约，用户支付金额已全额退回');
  } catch (error) {
    logger.error('拒绝预约错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const cancelReserve = async (req, res) => {
  try {
    const { reserveId } = req.body;
    
    if (!reserveId) {
      return response.badRequest(res, '预约ID不能为空');
    }
    
    const result = await reserveService.cancelReserve(req.userId, parseInt(reserveId));
    response.success(res, result, '已取消预约');
  } catch (error) {
    logger.error('取消预约错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const getReserveList = async (req, res) => {
  try {
    const { role, status, page = 1, pageSize = 20 } = req.query;

    const result = await reserveService.getReserveList(
      req.userId,
      role || 'user',
      status,
      parseInt(page),
      parseInt(pageSize)
    );
    response.success(res, result);
  } catch (error) {
    logger.error('获取预约列表错误:', error);
    response.error(res, error.message);
  }
};

const completeReserve = async (req, res) => {
  try {
    const { reserveId } = req.body;

    if (!reserveId) {
      return response.badRequest(res, '预约ID不能为空');
    }

    await reserveService.completeReserve(req.userId, parseInt(reserveId));
    response.success(res, {}, '预约已完成');
  } catch (error) {
    logger.error('完成预约错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const getReserveDetail = async (req, res) => {
  try {
    const { reserveId } = req.query;
    if (!reserveId) {
      return response.badRequest(res, '预约ID不能为空');
    }

    const reserve = await reserveService.getReserveDetail(parseInt(reserveId), req.userId);
    response.success(res, reserve);
  } catch (error) {
    logger.error('获取预约详情错误:', error);
    if (error.message === '预约不存在') {
      response.notFound(res, error.message);
    } else if (String(error.message).startsWith('无权')) {
      // 审计 B-13：越权访问返回 403
      response.forbidden(res, error.message);
    } else {
      response.error(res, error.message);
    }
  }
};

module.exports = {
  createReserve,
  confirmReserve,
  rejectReserve,
  cancelReserve,
  completeReserve,
  getReserveList,
  getReserveDetail
};
