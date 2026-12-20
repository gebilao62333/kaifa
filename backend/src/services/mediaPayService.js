/**
 * 图片/视频「付费查看」：解锁扣款、交易记录、发送方收益结算与订单查询。
 *
 * 资金口径完全对齐既有支付体系（见 giftService.sendGift / circleService.unlockPost）：
 *   - 金额单位是「金币」（DECIMAL(10,2)，CURRENCY_UNIT），只有微信/支付宝网关才转分；
 *   - 扣款一律用 moneyMinus 条件更新（where 带 money >= 金额），余额不足则整笔回滚；
 *   - 收益按系统设置 media_income_rate 分成入账（默认 0.7，与礼物默认比例一致）。
 *
 * 幂等：xn_media_unlock 的 (message_id, user_id) 唯一键是防重复扣款的数据库兜底，
 * 并发点击解锁时后到的请求撞唯一键，转成「已解锁」而不是二次扣费。
 */
const { ChatLog, User, MediaUnlock } = require('../models');
const { getTimestamp, generateOrderNo, parseQuery } = require('../utils/helper');
const { CURRENCY_UNIT } = require('../utils/currency');
const { moneyMinus } = require('../utils/sql');
const logger = require('../utils/logger');
const sequelize = require('../config/mysql');
const { Op } = require('sequelize');
const { getCommissionRate } = require('./settingsService');

// 发送方分成默认比例：系统设置 media_income_rate 缺省时使用
const MEDIA_INCOME_RATE = 0.7;
// 支持付费查看的消息类型：2=图片 3=视频
const PAID_MEDIA_TYPES = [2, 3];

const MEDIA_TYPE_LABEL = { 2: '图片', 3: '视频' };

const round2 = (n) => Math.round(Number(n) * 100) / 100;

/**
 * 支付解锁一条付费图片/视频消息。
 * 返回订单号与金额，供前端展示「支付成功」并即时解锁内容。
 */
const unlockMediaMessage = async (userId, messageId) => {
  const messageIdNum = Number(messageId);
  if (!Number.isInteger(messageIdNum) || messageIdNum <= 0) {
    throw new Error('消息不存在');
  }

  const message = await ChatLog.findByPk(messageIdNum);
  if (!message) {
    throw new Error('消息不存在');
  }
  if (!PAID_MEDIA_TYPES.includes(Number(message.type))) {
    throw new Error('仅图片/视频支持付费查看');
  }
  if (Number(message.toid) !== Number(userId)) {
    throw new Error('只能解锁发送给自己的内容');
  }
  const price = Number(message.pay_price) || 0;
  if (price <= 0) {
    throw new Error('该内容无需付费');
  }
  if (Number(message.is_del) === 1 || Number(message.is_revoked) === 1) {
    throw new Error('内容已失效，无法解锁');
  }
  if (Number(message.destroyed_at) > 0) {
    throw new Error('内容已销毁，无法解锁');
  }

  const existing = await MediaUnlock.findOne({
    where: { message_id: messageIdNum, user_id: userId, status: 1 }
  });
  if (existing) {
    throw new Error('已解锁过该内容');
  }

  const authorId = Number(message.fromid);
  if (authorId === Number(userId)) {
    throw new Error('无需解锁自己发送的内容');
  }
  const author = await User.findByPk(authorId);
  if (!author) {
    throw new Error('内容发布者不存在');
  }

  const now = getTimestamp();
  const orderNo = generateOrderNo();
  let income;

  const transaction = await sequelize.transaction();
  try {
    // 分成比例在事务内读取，与扣款/入账保持同一快照
    const rate = await getCommissionRate('media_income_rate', MEDIA_INCOME_RATE, transaction);
    income = round2(price * rate);

    // 先写解锁记录：唯一键 (message_id, user_id) 拦截并发重复解锁
    await MediaUnlock.create({
      order_no: orderNo,
      message_id: messageIdNum,
      user_id: userId,
      author_id: authorId,
      media_type: Number(message.type),
      price,
      income,
      status: 1,
      create_time: now,
      pay_time: now
    }, { transaction });

    // 原子扣款：余额不足则不扣，连同解锁记录一起回滚
    const [affected] = await User.update(
      { money: moneyMinus('money', price) },
      { where: { id: userId, money: { [Op.gte]: price } }, transaction }
    );
    if (!affected) {
      throw new Error('余额不足，请先充值');
    }

    // 发送方收益结算：与礼物一致，只入 money（可提现部分另由 gift_money 体系管理）
    await User.increment('money', { by: income, where: { id: authorId }, transaction });

    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) {
      try { await transaction.rollback(); } catch (e) { /* 已回滚，忽略 */ }
    }
    if (error.name === 'SequelizeUniqueConstraintError' || /duplicate|ER_DUP_ENTRY/i.test(error.message || '')) {
      throw new Error('已解锁过该内容');
    }
    throw error;
  }

  logger.info(`[付费查看] 用户 ${userId} 解锁消息 ${messageIdNum}，支付 ${price} ${CURRENCY_UNIT}，发送方 ${authorId} 到手 ${income}`);

  return {
    orderNo,
    messageId: messageIdNum,
    price,
    income,
    currencyUnit: CURRENCY_UNIT,
    mediaType: Number(message.type),
    payTime: now,
    // 解锁后才把原文与媒体地址下发给付款方：未解锁时读接口与 socket 都不下发，
    // 这里已确认扣款成功，回传地址让前端无需二次拉历史即可立即渲染。
    content: message.content || '',
    mediaUrl: message.vod_url || '',
    duration: Number(message.sec) || 0
  };
};

/**
 * 判断接收方是否已解锁（供读接口/推送复用，避免各处重复查表）。
 */
const isUnlocked = async (userId, messageId) => {
  const row = await MediaUnlock.findOne({
    where: { message_id: Number(messageId), user_id: userId, status: 1 },
    attributes: ['id']
  });
  return !!row;
};

const mapOrder = (row, role) => ({
  id: row.id,
  orderNo: row.order_no,
  messageId: Number(row.message_id),
  role,
  mediaType: Number(row.media_type),
  mediaLabel: MEDIA_TYPE_LABEL[Number(row.media_type)] || '媒体',
  price: Number(row.price) || 0,
  income: Number(row.income) || 0,
  counterpartId: role === 'paid' ? Number(row.author_id) : Number(row.user_id),
  status: Number(row.status) || 1,
  createTime: Number(row.create_time) || 0,
  payTime: Number(row.pay_time) || 0,
  currencyUnit: CURRENCY_UNIT
});

/**
 * 订单查询：role=paid（我付钱解锁的）/ income（我卖出内容的收益）/ all。
 * 两个来源各自分页后合并排序，窗口上限 200 条（与红包历史一致，避免合并分页退化成全表扫描）。
 */
const ORDER_WINDOW_MAX = 200;

const getMediaOrders = async (userId, { role = 'all', page = 1, pageSize = 20 } = {}) => {
  const { page: safePage, pageSize: safePageSize, offset } = parseQuery({ page, pageSize });
  const window = Math.min(offset + safePageSize, ORDER_WINDOW_MAX);
  const results = [];
  let total = 0;

  if (role === 'all' || role === 'paid') {
    const { count, rows } = await MediaUnlock.findAndCountAll({
      where: { user_id: userId, status: 1 },
      order: [['create_time', 'DESC']],
      limit: window,
      offset: 0
    });
    total += Number(count) || 0;
    results.push(...rows.map((r) => mapOrder(r, 'paid')));
  }

  if (role === 'all' || role === 'income') {
    const { count, rows } = await MediaUnlock.findAndCountAll({
      where: { author_id: userId, status: 1 },
      order: [['create_time', 'DESC']],
      limit: window,
      offset: 0
    });
    total += Number(count) || 0;
    results.push(...rows.map((r) => mapOrder(r, 'income')));
  }

  results.sort((a, b) => b.createTime - a.createTime);

  return {
    list: results.slice(offset, offset + safePageSize),
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages: Math.ceil(total / safePageSize) || 0
    }
  };
};

/**
 * 收益结算概览：付费内容累计收入 / 今日收入 / 成交笔数 / 平均单价。
 */
const getMediaIncomeSummary = async (userId) => {
  const rows = await MediaUnlock.findAll({
    where: { author_id: userId, status: 1 },
    attributes: ['id', 'price', 'income', 'create_time']
  });

  let totalIncome = 0;
  let totalAmount = 0;
  let todayIncome = 0;
  const startOfToday = new Date().setHours(0, 0, 0, 0) / 1000;

  for (const r of rows) {
    const income = Number(r.income) || 0;
    totalIncome += income;
    totalAmount += Number(r.price) || 0;
    if (Number(r.create_time) >= startOfToday) todayIncome += income;
  }

  return {
    count: rows.length,
    totalAmount: round2(totalAmount),
    totalIncome: round2(totalIncome),
    todayIncome: round2(todayIncome),
    avgPrice: rows.length ? round2(totalAmount / rows.length) : 0,
    incomeRate: await getCommissionRate('media_income_rate', MEDIA_INCOME_RATE),
    currencyUnit: CURRENCY_UNIT
  };
};

module.exports = {
  unlockMediaMessage,
  isUnlocked,
  getMediaOrders,
  getMediaIncomeSummary,
  MEDIA_INCOME_RATE,
  MEDIA_TYPE_LABEL
};
