const { Reserve, User, Game, CompanionProfile } = require('../models');
const { getTimestamp, parseQuery } = require('../utils/helper');
const { Op } = require('sequelize');
const sequelize = require('../config/mysql');
const { getCommissionRate } = require('./settingsService');
const { moneyMinus } = require('../utils/sql');
const notificationCenterService = require('./notificationCenterService');

// 预约完成结算分成（搭子占比）默认值：系统设置 reserve_commission_rate 缺省时使用（全额给搭子）
const RESERVE_COMMISSION_DEFAULT = 1;
// 待确认预约超时：超过 24h 未确认自动取消并全额退款，避免用户预付款被长期冻结
const RESERVE_PENDING_TTL = 24 * 60 * 60;

// 今天的日期字符串（服务器本地时区，YYYY-MM-DD）
const todayDateString = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// 解析 'HH:00' / 'HH:00:00' 为整点小时；非整点或非法格式返回 -1
const parseStartHour = (time) => {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(time || '').trim());
  if (!m) return -1;
  const hour = parseInt(m[1], 10);
  if (hour < 0 || hour > 23 || parseInt(m[2], 10) !== 0) return -1;
  return hour;
};

// 由开始整点 + 时长推导一次预约占用的全部整点时段（MySQL TIME 标准格式 'HH:00:00'）
const buildOccupyTimes = (startHour, duration) => {
  const times = [];
  for (let i = 0; i < duration; i++) {
    const hour = startHour + i;
    if (hour > 23) break;
    times.push(`${String(hour).padStart(2, '0')}:00:00`);
  }
  return times;
};

const createReserve = async (userId, companionId, gameId, date, time, extra = {}) => {
  // 不能预约自己
  if (Number(userId) === Number(companionId)) {
    throw new Error('不能预约自己');
  }

  // 只允许预约今天及以后的日期
  const todayStr = todayDateString();
  const dateStr = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || dateStr < todayStr) {
    throw new Error('不可预约过去的日期');
  }

  // 时段按整点切分：开始时刻必须是合法整点，今日已过去的整点不可约
  const startHour = parseStartHour(time);
  if (startHour < 0) {
    throw new Error('预约时间格式不正确');
  }
  if (dateStr === todayStr && startHour <= new Date().getHours()) {
    throw new Error('该时间段已过去，不可预约');
  }

  // P0：预约价格由服务端按搭子定价计算，绝不信任客户端传入的 price。
  // duration 表示小时数；线上按「小时单价 × 时长」，线下按「每次单价」（线下服务本身按次计价）。
  // 档案按 (user_id, service_type) 唯一：必须按预约的业务类型取对应档案的定价。
  const serviceType = extra.serviceType === 'offline' ? 'offline' : 'online';

  // BUG-08：线下预约必须提供服务地址（此前缺地址仍可创建并扣款，履约地点无从确认）。
  // 校验放在扣款之前，避免白扣一笔钱再因信息缺失无法履约。
  const offlineLocation = String(extra.offlineLocation === undefined || extra.offlineLocation === null ? '' : extra.offlineLocation).trim();
  if (serviceType === 'offline' && !offlineLocation) {
    throw new Error('线下预约必须填写服务地点');
  }

  const profile = await CompanionProfile.findOne({
    where: { user_id: companionId, status: 2, service_type: serviceType }
  });

  if (!profile) {
    throw new Error('搭子不存在或暂不可预约');
  }

  const duration = Math.min(24, Math.max(1, parseInt(extra.duration, 10) || 1));
  const unitPrice = Number(profile.price) || 0;
  const price = Math.round((serviceType === 'offline' ? unitPrice : unitPrice * duration) * 100) / 100;

  // P0-1：一次预约跨 duration 个连续整点时段，必须一次性全部原子占用；
  // 只占用开始时段会让中间时段仍显示可约，被第二人重复预约。
  const targetGameId = Number(gameId) || 0;
  const occupyTimes = buildOccupyTimes(startHour, duration);
  if (occupyTimes.length < duration) {
    throw new Error('该时间段不可预约');
  }

  // 事务内：原子占用时段 + 扣款 + 建预约单，避免并发重复预约与并发超扣
  const transaction = await sequelize.transaction();
  try {
    // 时段冲突校验：同一搭子同一天内已有（待确认/已确认）预约与本次时间区间重叠时拒绝
    const existingReserves = await Reserve.findAll({
      where: {
        target_user_id: companionId,
        reserve_date: dateStr,
        status: { [Op.in]: [0, 1] }
      },
      transaction
    });

    const conflict = existingReserves.some(r => {
      const otherStart = parseStartHour(r.reserve_time);
      if (otherStart < 0) return false;
      const otherDuration = Math.min(24, Math.max(1, parseInt(r.duration, 10) || 1));
      return otherStart < startHour + duration && startHour < otherStart + otherDuration;
    });

    if (conflict) {
      throw new Error('该时间段已被预约');
    }

    // 收费预约：下单即原子扣款（仅当余额充足时）
    if (price > 0) {
      const [affected] = await User.update(
        { money: moneyMinus('money', price) },
        { where: { id: userId, money: { [Op.gte]: price } }, transaction }
      );
      if (!affected) {
        throw new Error('余额不足');
      }
    }

    const reserve = await Reserve.create({
      user_id: userId,
      target_user_id: companionId,
      game_id: targetGameId,
      reserve_date: dateStr,
      reserve_time: occupyTimes[0],
      duration,
      price,
      remark: extra.remark || '',
      service_type: serviceType,
      // 线下预约保存服务地点（P0-3：此前该字段在提交时被静默丢弃）
      offline_location: serviceType === 'offline' ? offlineLocation.slice(0, 255) : '',
      status: 0,
      create_time: getTimestamp()
    }, { transaction });

    await transaction.commit();

    try {
      await notificationCenterService.create(
        companionId,
        'reserve',
        '收到新预约',
        `${date} ${time} 的预约待确认，金额 ${price} 金币，请在 24 小时内处理`,
        { reserveId: Number(reserve.id), amount: price }
      );
    } catch (e) { /* 通知失败降级 */ }

    return {
      reserveId: reserve.id,
      price,
      unitPrice,
      duration,
      serviceType
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const confirmReserve = async (companionId, reserveId) => {
  const reserve = await Reserve.findByPk(reserveId);

  if (!reserve) {
    throw new Error('预约不存在');
  }

  if (reserve.target_user_id !== companionId) {
    throw new Error('无权操作此预约');
  }

  if (reserve.status !== 0) {
    throw new Error('预约状态不正确');
  }

  // 审计 H-7：状态迁移改为条件更新（WHERE status=0），并发确认只会有一次生效，
  // 后续状态（拒绝/取消）不会与被本次覆盖的写入交错。
  const [claimed] = await Reserve.update(
    { status: 1, update_time: getTimestamp() },
    { where: { id: reserveId, target_user_id: companionId, status: 0 } }
  );

  if (!claimed) {
    throw new Error('预约状态不正确');
  }

  try {
    await notificationCenterService.create(
      reserve.user_id,
      'reserve',
      '预约已确认',
      `${reserve.reserve_date} ${reserve.reserve_time} 的预约已确认`,
      { reserveId: Number(reserve.id) }
    );
  } catch (e) { /* 通知失败降级 */ }

  return true;
};

const rejectReserve = async (companionId, reserveId, reason = '') => {
  const reserve = await Reserve.findByPk(reserveId);

  if (!reserve) {
    throw new Error('预约不存在');
  }

  if (reserve.target_user_id !== companionId) {
    throw new Error('无权操作此预约');
  }

  if (reserve.status !== 0) {
    throw new Error('预约状态不正确');
  }

  // 审计 H-7：拒绝涉及「预约单状态 + 时间槽释放」两处写入，必须同事务且先占位再释放。
  // P0：预约创建时已从用户余额扣款，拒绝必须同事务全额退款，否则用户预付款凭空消失。
  const refundAmount = Number(reserve.price) || 0;
  const transaction = await sequelize.transaction();

  try {
    const [claimed] = await Reserve.update(
      { status: 2, update_time: getTimestamp() },
      { where: { id: reserveId, target_user_id: companionId, status: 0 }, transaction }
    );

    if (!claimed) {
      throw new Error('预约状态不正确');
    }

    if (refundAmount > 0) {
      await User.increment('money', {
        by: refundAmount,
        where: { id: reserve.user_id },
        transaction
      });
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  try {
    const reasonText = reason ? `（原因：${String(reason).slice(0, 100)}）` : '';
    await notificationCenterService.create(
      reserve.user_id,
      'reserve',
      '预约已被拒绝',
      `${reserve.reserve_date} ${reserve.reserve_time} 的预约已被拒绝${reasonText}，${refundAmount} 金币已原路退回余额`,
      { reserveId: Number(reserve.id), refundAmount }
    );
  } catch (e) { /* 通知失败降级 */ }

  return { refundAmount };
};

const cancelReserve = async (userId, reserveId) => {
  const reserve = await Reserve.findByPk(reserveId);

  if (!reserve) {
    throw new Error('预约不存在');
  }

  if (reserve.user_id !== userId) {
    throw new Error('无权操作此预约');
  }

  if (reserve.status !== 0 && reserve.status !== 1) {
    throw new Error('预约无法取消');
  }

  // 按距预约开始时间计算退款比例：>=24h 全退，>=12h 退 50%，否则不退
  const reserveDateTime = new Date(`${reserve.reserve_date} ${reserve.reserve_time}`).getTime();
  const hoursUntilReserve = (reserveDateTime - Date.now()) / (1000 * 60 * 60);
  let refundRate = 0;
  if (hoursUntilReserve >= 24) {
    refundRate = 1;
  } else if (hoursUntilReserve >= 12) {
    refundRate = 0.5;
  }

  const price = Number(reserve.price) || 0;
  const refundAmount = Math.round(price * refundRate * 100) / 100;

  const transaction = await sequelize.transaction();
  try {
    // 审计 H-7：退款前先抢占状态迁移（WHERE status IN (0,1)），
    // 两个并发取消只有一个能进入退款分支，重复退款从根上不可能；
    // 同项目 cancelOrder 早已是这个写法，此处属遗漏。
    const [claimed] = await Reserve.update(
      { status: 4, update_time: getTimestamp() },
      {
        where: {
          id: reserveId,
          user_id: userId,
          status: { [Op.in]: [0, 1] }
        },
        transaction
      }
    );

    if (!claimed) {
      throw new Error('预约无法取消');
    }

    // 退款入账（按比例）
    if (refundAmount > 0) {
      await User.increment('money', {
        by: refundAmount,
        where: { id: reserve.user_id },
        transaction
      });
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  return { success: true, refundRate, refundAmount, price };
};

const completeReserve = async (userId, reserveId) => {
  const reserve = await Reserve.findByPk(reserveId);

  if (!reserve) {
    throw new Error('预约不存在');
  }

  if (reserve.user_id !== userId && reserve.target_user_id !== userId) {
    throw new Error('无权操作此预约');
  }

  if (reserve.status !== 1) {
    throw new Error('预约状态不正确，仅可完成已确认的预约');
  }

  const price = Number(reserve.price) || 0;
  const companionUserId = reserve.target_user_id;

  const transaction = await sequelize.transaction();
  try {
    // 审计 H-7：分成比例必须在事务内读取，且先抢占状态迁移再打款——
    // 改造前「findByPk 判 status=1 → update(status=3) → increment(gift_money)」，
    // 两个并发完成请求会各自通过校验并各分一次账（重复分账）。
    const rate = await getCommissionRate('reserve_commission_rate', RESERVE_COMMISSION_DEFAULT, transaction);
    const companionIncome = Math.round(price * rate * 100) / 100;

    const [claimed] = await Reserve.update(
      { status: 3, update_time: getTimestamp() },
      {
        where: {
          id: reserveId,
          status: 1,
          [Op.or]: [
            { user_id: userId },
            { target_user_id: userId }
          ]
        },
        transaction
      }
    );

    if (!claimed) {
      throw new Error('预约状态不正确，仅可完成已确认的预约');
    }

    // 完成结算：按系统设置比例把预约金额计入搭子可提现收入
    if (companionIncome > 0 && companionUserId) {
      await User.increment('gift_money', {
        by: companionIncome,
        where: { id: companionUserId },
        transaction
      });
      await User.increment('gift_money_zong', {
        by: companionIncome,
        where: { id: companionUserId },
        transaction
      });
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  return true;
};

const getReserveList = async (userId, role, status, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });

  const where = role === 'companion'
    ? { target_user_id: userId }
    : { user_id: userId };

  if (status !== undefined && status !== null && status !== '') {
    where.status = Number(status);
  }

  const { count, rows } = await Reserve.findAndCountAll({
    where,
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });

  // 批量查询对方用户与游戏后内存组装，替代逐行 findByPk 的 N+1
  const otherUserIds = [...new Set(rows.map(r => Number(role === 'companion' ? r.user_id : r.target_user_id)).filter(Boolean))];
  const gameIds = [...new Set(rows.map(r => Number(r.game_id)).filter(id => id > 0))];

  const [userRows, gameRows] = await Promise.all([
    otherUserIds.length ? User.findAll({ where: { id: { [Op.in]: otherUserIds } } }) : Promise.resolve([]),
    gameIds.length ? Game.findAll({ where: { id: { [Op.in]: gameIds } } }) : Promise.resolve([])
  ]);

  const userMap = new Map(userRows.map(u => [Number(u.id), u]));
  const gameMap = new Map(gameRows.map(g => [Number(g.id), g]));

  const reserves = rows.map((reserve) => {
    const otherUserId = role === 'companion' ? reserve.user_id : reserve.target_user_id;
    const otherUser = userMap.get(Number(otherUserId));
    const game = gameMap.get(Number(reserve.game_id));

    return {
      reserveId: reserve.id,
      userId: reserve.user_id,
      companionId: reserve.target_user_id,
      companionName: otherUser?.nickname || '',
      companionAvatar: otherUser?.avatar || '',
      gameId: reserve.game_id,
      gameName: game?.name || '',
      date: reserve.reserve_date,
      time: reserve.reserve_time,
      duration: reserve.duration || 0,
      price: Number(reserve.price) || 0,
      serviceType: reserve.service_type || 'online',
      offlineLocation: reserve.offline_location || '',
      status: reserve.status,
      createTime: reserve.create_time
    };
  });

  return {
    total: count,
    list: reserves
  };
};

// 审计 B-13：原实现不校验归属，任何登录用户都能按 reserveId 查看任意预约详情（IDOR）。
const getReserveDetail = async (reserveId, requesterId) => {
  const reserve = await Reserve.findByPk(reserveId);
  if (!reserve) {
    throw new Error('预约不存在');
  }

  if (requesterId !== undefined && requesterId !== null) {
    const isOwner = Number(reserve.user_id) === Number(requesterId);
    const isCompanion = Number(reserve.target_user_id) === Number(requesterId);
    if (!isOwner && !isCompanion) {
      throw new Error('无权查看此预约');
    }
  }

  const user = await User.findByPk(reserve.user_id);
  const companion = await User.findByPk(reserve.target_user_id);
  const game = await Game.findByPk(reserve.game_id);

  return {
    reserveId: reserve.id,
    user: {
      userId: user?.id,
      nickname: user?.nickname || '',
      avatar: user?.avatar || ''
    },
    companion: {
      userId: companion?.id,
      nickname: companion?.nickname || '',
      avatar: companion?.avatar || ''
    },
    gameId: reserve.game_id,
    gameName: game?.name || '',
    date: reserve.reserve_date,
    time: reserve.reserve_time,
    duration: reserve.duration || 0,
    price: Number(reserve.price) || 0,
    serviceType: reserve.service_type || 'online',
    offlineLocation: reserve.offline_location || '',
    status: reserve.status,
    createTime: reserve.create_time,
    updateTime: reserve.update_time
  };
};

// 待确认预约超时自动取消：全额退款 + 释放时段，避免用户预付款被长期占用
const expirePendingReserves = async ({ now = getTimestamp(), ttl = RESERVE_PENDING_TTL } = {}) => {
  const rows = await Reserve.findAll({
    where: { status: 0, create_time: { [Op.lt]: now - ttl } }
  });

  let expired = 0;
  for (const reserve of Array.isArray(rows) ? rows : []) {
    const refundAmount = Number(reserve.price) || 0;
    const transaction = await sequelize.transaction();
    try {
      const [claimed] = await Reserve.update(
        { status: 4, update_time: now },
        { where: { id: reserve.id, status: 0 }, transaction }
      );
      if (!claimed) {
        await transaction.rollback();
        continue;
      }

      if (refundAmount > 0) {
        await User.increment('money', {
          by: refundAmount,
          where: { id: reserve.user_id },
          transaction
        });
      }

      await transaction.commit();
      expired++;
    } catch (e) {
      if (!transaction.finished) {
        try { await transaction.rollback(); } catch (err) { /* 已回滚 */ }
      }
      continue;
    }

    try {
      await notificationCenterService.create(
        reserve.user_id,
        'reserve',
        '预约超时已取消',
        `${reserve.reserve_date} ${reserve.reserve_time} 的预约长时间未确认，已取消并退回 ${refundAmount} 金币`,
        { reserveId: Number(reserve.id), refundAmount }
      );
    } catch (e) { /* 通知失败降级 */ }
  }

  return expired;
};

module.exports = {
  createReserve,
  confirmReserve,
  rejectReserve,
  cancelReserve,
  completeReserve,
  expirePendingReserves,
  getReserveList,
  getReserveDetail
};
