const { Demand } = require('../models');
const { computeDemandWindow, getDemandWindow, formatMinuteTime } = require('../utils/demandTime');

// 今天的日期字符串（服务器本地时区，YYYY-MM-DD）
const todayDateString = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// 预算上限与 xn_demand.budget 列（DECIMAL(10,2)）可存范围一致，避免溢出写库失败
const BUDGET_MAX = 99999999.99;

// 统一出参：时间窗与时长由服务端按 date + 起止时间精确计算（分钟级），
// duration 为小时数（保留 2 位小数），durationMinutes 为精确分钟数，
// startTimestamp / endTimestamp 为毫秒时间戳。
const toDemandView = (demand) => {
  const window = getDemandWindow(demand);
  return {
    demandId: demand.id,
    userId: demand.user_id,
    serviceType: demand.service_type,
    gameId: demand.game_id,
    game: demand.game_name,
    date: window.startDate,
    endDate: window.endDate,
    startTime: formatMinuteTime(demand.start_time),
    endTime: formatMinuteTime(demand.end_time),
    duration: window.durationHours === null ? demand.duration : window.durationHours,
    durationMinutes: window.durationMinutes,
    startTimestamp: window.startTimestamp,
    endTimestamp: window.endTimestamp,
    budget: demand.budget,
    remark: demand.remark,
    offlineLocation: demand.offline_location,
    status: demand.status,
    createTime: demand.create_time
  };
};

const createDemand = async (userId, serviceType, game, date, endDate, startTime, endTime, budget, remark = '', offlineLocation = '') => {
  // 时长以服务端计算为准，忽略客户端传入的 duration；支持跨天单（date 开始 → endDate 结束）
  const window = computeDemandWindow(date, startTime, endDate, endTime);
  const nowSeconds = Math.floor(Date.now() / 1000);

  // BUG-04：不允许发布过去日期的需求（前端已拦截，服务端必须同口径兜底）
  if (window.startDate < todayDateString()) {
    throw new Error('不可发布过去日期的需求');
  }

  // BUG-05：预算必须为正数且在列容量范围内（0/负数此前可直接落库）
  const budgetValue = Number(budget);
  if (!Number.isFinite(budgetValue) || budgetValue <= 0) {
    throw new Error('预算金额必须大于0');
  }
  if (budgetValue > BUDGET_MAX) {
    throw new Error('预算金额超出允许范围');
  }

  // BUG-06：线下需求必须填写服务地址（与线下履约流程一致）
  const location = String(offlineLocation === undefined || offlineLocation === null ? '' : offlineLocation).trim();
  if (String(serviceType).toLowerCase() === 'offline' && !location) {
    throw new Error('线下需求必须填写服务地点');
  }

  const demand = await Demand.create({
    user_id: userId,
    service_type: serviceType,
    game_name: game,
    date: window.startDate,
    end_date: window.endDate,
    start_time: startTime,
    end_time: endTime,
    duration: window.durationHours,
    budget,
    remark,
    offline_location: location,
    status: 'active',
    create_time: nowSeconds,
    update_time: nowSeconds
  });

  return toDemandView(demand);
};

const getDemandList = async (userId, page, pageSize) => {
  const offset = (page - 1) * pageSize;
  
  const { rows: demands, count: total } = await Demand.findAndCountAll({
    where: { user_id: userId },
    order: [['create_time', 'DESC']],
    limit: pageSize,
    offset
  });
  
  return {
    list: demands.map(toDemandView),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize)
    }
  };
};

// 审计 B-14：需求本身是公开的撮合信息，但 line/线下地址属于隐私，
// 非发布者不可见（原实现无条件返回 offline_location）。
const getDemandDetail = async (demandId, requesterId) => {
  const demand = await Demand.findByPk(demandId);
  
  if (!demand) {
    throw new Error('需求不存在');
  }

  const isOwner = requesterId !== undefined && requesterId !== null
    && Number(demand.user_id) === Number(requesterId);
  
  return {
    ...toDemandView(demand),
    // 审计 B-14：线下地址属隐私，仅发布者可见
    offlineLocation: isOwner ? demand.offline_location : '',
    gender: demand.gender,
    ageStart: demand.age_start,
    ageEnd: demand.age_end,
    tags: demand.tags ? JSON.parse(demand.tags) : [],
    updateTime: demand.update_time
  };
};

const cancelDemand = async (userId, demandId) => {
  const demand = await Demand.findOne({
    where: {
      id: demandId,
      user_id: userId
    }
  });
  
  if (!demand) {
    throw new Error('需求不存在或无权操作');
  }
  
  if (demand.status !== 'active') {
    throw new Error('该需求状态不允许取消');
  }
  
  await demand.update({
    status: 'cancelled',
    update_time: Math.floor(Date.now() / 1000)
  });
  
  return {
    demandId: demand.id,
    status: 'cancelled'
  };
};

module.exports = {
  createDemand,
  getDemandList,
  getDemandDetail,
  cancelDemand
};
