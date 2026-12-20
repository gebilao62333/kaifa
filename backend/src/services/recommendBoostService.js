/**
 * 推荐热门（上热门）：场景 × 1~12 小时的付费置顶。
 *
 * 计价口径：
 *   - 每小时单价由管理端「系统设置」维护，存 xn_system_settings 的
 *     recommend_boost_hour_prices（JSON：{ recommend, friend, offline, online }）；
 *   - 总价 = 每小时单价 × 小时数，只由服务端计算，前端展示值不参与扣款。
 *
 * 资金口径（与 vipService / mediaPayService 一致）：
 *   - 金币即 xn_user.money（DECIMAL(10,2)）；
 *   - 事务内条件扣减（WHERE money >= 总价）+ 影响行数判定，余额不足整笔回滚。
 *
 * 生效口径：
 *   - expire_time > now 的记录为进行中，gamesService 会把其用户置顶到对应场景推荐位；
 *   - 同场景已有进行中记录时，新购买从原到期时间顺延，避免覆盖用户已付费的剩余时长。
 */
const { Op } = require('sequelize');
const { User, SystemSettings, RecommendBoost } = require('../models');
const sequelize = require('../config/mysql');
const { getTimestamp, generateOrderNo } = require('../utils/helper');
const { CURRENCY_UNIT } = require('../utils/currency');
const { moneyMinus, affectedCount } = require('../utils/sql');

const SCENES = [
  { scene: 'recommend', label: '首页推荐' },
  { scene: 'friend', label: '交友推荐' },
  { scene: 'offline', label: '线下推荐' },
  { scene: 'online', label: '线上推荐' }
];

const DURATION_HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const PRICE_SETTING_KEY = 'recommend_boost_hour_prices';

// 管理端未配置时的兜底单价（金币/小时）
const DEFAULT_HOUR_PRICES = {
  recommend: 10,
  friend: 8,
  offline: 10,
  online: 6
};

const HOUR_SECONDS = 60 * 60;

const round2 = (n) => Math.round(Number(n) * 100) / 100;

const resolveScene = (scene) => SCENES.find(item => item.scene === scene) || null;

/**
 * 归一化每小时单价：接受对象或 JSON 字符串，非法/缺失项回落默认值。
 * 管理端保存与 C 端读取共用，保证入库与运行时口径一致。
 */
const normalizeHourPrices = (input) => {
  let source = input;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch { source = {}; }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) source = {};
  const prices = {};
  for (const { scene } of SCENES) {
    const num = Number(source[scene]);
    prices[scene] = Number.isFinite(num) && num > 0
      ? round2(num)
      : DEFAULT_HOUR_PRICES[scene];
  }
  return prices;
};

const getHourPrices = async () => {
  try {
    const row = await SystemSettings.findOne({ where: { key: PRICE_SETTING_KEY } });
    return normalizeHourPrices(row ? row.value : null);
  } catch (e) {
    return normalizeHourPrices(null);
  }
};

const mapActiveBoost = (row) => {
  const now = getTimestamp();
  const scene = resolveScene(row.scene);
  return {
    id: row.id,
    scene: row.scene,
    sceneLabel: scene ? scene.label : row.scene,
    hours: Number(row.hours) || 0,
    coins: Number(row.coins) || 0,
    startTime: Number(row.start_time) || 0,
    expireTime: Number(row.expire_time) || 0,
    remainSeconds: Math.max(0, (Number(row.expire_time) || 0) - now)
  };
};

/**
 * 购买页所需的全部数据：4 个场景 × 12 档价格、当前余额、进行中的记录。
 */
const getBoostOptions = async (userId) => {
  const prices = await getHourPrices();
  const now = getTimestamp();

  let balance = 0;
  const user = await User.findByPk(userId, { attributes: ['id', 'money'] });
  if (user) balance = Number(user.money) || 0;

  const activeRows = await RecommendBoost.findAll({
    where: { user_id: userId, status: 1, expire_time: { [Op.gt]: now } },
    order: [['create_time', 'DESC']]
  });

  return {
    scenes: SCENES.map(({ scene, label }) => {
      const perHourCoins = prices[scene];
      return {
        scene,
        label,
        perHourCoins,
        durations: DURATION_HOURS.map((hours) => ({
          hours,
          coins: round2(perHourCoins * hours)
        }))
      };
    }),
    durations: DURATION_HOURS,
    currencyUnit: CURRENCY_UNIT,
    balance,
    activeBoosts: activeRows.map(mapActiveBoost)
  };
};

/**
 * 购买上热门：服务端计价 → 条件扣金币 → 写生效记录。
 * 返回本次订单信息；余额不足 / 参数非法直接抛错（控制器转 422）。
 */
const createBoost = async (userId, { scene, hours } = {}) => {
  const sceneDef = resolveScene(scene);
  if (!sceneDef) throw new Error('不支持的推荐场景');

  const hoursNum = Number(hours);
  if (!Number.isInteger(hoursNum) || hoursNum < 1 || hoursNum > 12) {
    throw new Error('推荐时长必须为 1~12 小时的整数');
  }

  const prices = await getHourPrices();
  const coins = round2(prices[scene] * hoursNum);
  if (!(coins > 0)) throw new Error('该场景暂未开放上热门');

  const now = getTimestamp();
  const orderNo = generateOrderNo();
  const transaction = await sequelize.transaction();

  try {
    // 原子扣款：条件里带 money >= coins，并发下不会把余额扣成负数
    const result = await User.update(
      { money: moneyMinus('money', coins) },
      { where: { id: userId, money: { [Op.gte]: coins } }, transaction }
    );
    if (affectedCount(result) !== 1) {
      throw new Error('金币不足，请先充值');
    }

    // 同场景仍在进行中时从原到期时间顺延，不吞掉用户已付费的剩余时长
    const current = await RecommendBoost.findOne({
      where: { user_id: userId, scene, status: 1, expire_time: { [Op.gt]: now } },
      order: [['expire_time', 'DESC']],
      transaction
    });
    const baseTime = current ? Number(current.expire_time) : now;
    const expireTime = baseTime + hoursNum * HOUR_SECONDS;

    const row = await RecommendBoost.create({
      user_id: userId,
      scene,
      hours: hoursNum,
      coins,
      order_no: orderNo,
      start_time: now,
      expire_time: expireTime,
      status: 1,
      create_time: now
    }, { transaction });

    await transaction.commit();

    return {
      id: row.id,
      orderNo,
      scene,
      sceneLabel: sceneDef.label,
      hours: hoursNum,
      coins,
      currencyUnit: CURRENCY_UNIT,
      startTime: now,
      expireTime
    };
  } catch (error) {
    if (!transaction.finished) {
      try { await transaction.rollback(); } catch (e) { /* 已回滚，忽略 */ }
    }
    throw error;
  }
};

/**
 * 场景下进行中的上热门用户 ID（按到期时间倒序）。
 * 供 gamesService 合并到管理端配置的推荐位之前。
 */
const getActiveBoostUserIds = async (scene) => {
  if (!resolveScene(scene)) return [];
  const now = getTimestamp();
  const rows = await RecommendBoost.findAll({
    where: { scene, status: 1, expire_time: { [Op.gt]: now } },
    attributes: ['user_id'],
    order: [['expire_time', 'DESC'], ['create_time', 'ASC']]
  });
  const seen = new Set();
  const ids = [];
  for (const row of rows) {
    const uid = Number(row.user_id);
    if (!Number.isInteger(uid) || uid <= 0 || seen.has(uid)) continue;
    seen.add(uid);
    ids.push(uid);
  }
  return ids;
};

module.exports = {
  SCENES,
  DURATION_HOURS,
  PRICE_SETTING_KEY,
  DEFAULT_HOUR_PRICES,
  normalizeHourPrices,
  getHourPrices,
  getBoostOptions,
  createBoost,
  getActiveBoostUserIds
};
