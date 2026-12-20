const { Game, CompanionProfile, GameOrder, User, SystemSettings, UserPref } = require('../models');
const { getTimestamp, parseQuery } = require('../utils/helper');
const { normalizeRecommendEntries } = require('../utils/recommendConfig');
const { affectedCount } = require('../utils/sql');
const { Op } = require('sequelize');
const sequelize = require('../config/mysql');
const { getCommissionRate } = require('./settingsService');
const { getPrivacyPrefsForUsers, getPriorityUserIds } = require('../utils/privacyPrefs');
const { getPublicOnlineMap } = require('../utils/presence');
const notificationCenterService = require('./notificationCenterService');
const { isVipActive } = require('../utils/vipStatus');
const { PROFILE_EXTRA_KEY, parsePrefData } = require('./userPrefService');
const recommendBoostService = require('./recommendBoostService');
const logger = require('../utils/logger');

// 订单分账比例（搭子分成）默认值：系统设置 order_commission_rate 缺省时使用
const ORDER_COMMISSION_DEFAULT = 0.7;

const getCategories = async () => {
  const games = await Game.findAll({
    where: { status: 1 },
    order: [['sort', 'ASC'], ['id', 'ASC']]
  });
  
  return games.map(game => ({
    gameId: game.id,
    gameName: game.name,
    // C 端「选择游戏」按 serviceType 分线上/线下展示（管理端「服务分类」维护）
    serviceType: game.service_type || 'online',
    icon: game.image || '',
    image: game.image,
    backgroundImage: game.image_bg
  }));
};

const getCompanions = async (gameId, page, pageSize, options = {}) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  const { serviceType, sort } = options;
  
  const where = {
    status: 2
  };
  
  if (gameId) {
    where.game_id = gameId;
  }
  // 线上/线下筛选：service_type 由入驻表单写入（缺省 online）
  if (serviceType === 'online' || serviceType === 'offline') {
    where.service_type = serviceType;
  }

  const orderMap = {
    hot: [['order_num', 'DESC'], ['star', 'DESC']],
    new: [['create_time', 'DESC'], ['id', 'DESC']]
  };
  const order = orderMap[sort] || [['star', 'DESC'], ['order_num', 'DESC']];

  let count;
  let rows;
  if (!gameId) {
    // 默认列表按用户去重：一个用户可有多份搭子档案（多游戏/线上+线下），
    // 直接按档案分页会把同一用户重复下发。先取全量有序 user_id 去重分页，
    // 再为当页每个用户取排序最优的一份档案
    const idRows = await CompanionProfile.findAll({ where, attributes: ['user_id'], order, raw: true });
    const seen = new Set();
    const orderedUserIds = [];
    for (const r of idRows) {
      const uid = Number(r.user_id);
      if (!seen.has(uid)) { seen.add(uid); orderedUserIds.push(uid); }
    }
    count = orderedUserIds.length;
    const pageUserIds = orderedUserIds.slice(offset, offset + limit);
    rows = (await Promise.all(pageUserIds.map(uid =>
      CompanionProfile.findOne({ where: { ...where, user_id: uid }, order })
    ))).filter(Boolean);
  } else {
    ({ count, rows } = await CompanionProfile.findAndCountAll({
      where,
      include: [{
        model: User,
        as: 'user',
        attributes: ['id', 'nickname', 'avatar', 'city', 'fans_num']
      }],
      offset,
      limit,
      order
    }));
  }
  
  // U-20：优先匹配（VIP priorityPush）在当页内优先展示
  const priorityIds = await getPriorityUserIds(rows.map(profile => profile.user_id));
  // 在线状态：批量取当页搭子的可见在线标记（隐私开关关闭/隐身按离线）
  const onlineMap = await getPublicOnlineMap(rows.map(profile => profile.user_id));
  const orderedRows = [...rows].sort((a, b) => Number(priorityIds.has(Number(b.user_id))) - Number(priorityIds.has(Number(a.user_id))));
  const companions = await Promise.all(orderedRows.map(async (profile) => {
    const user = await User.findByPk(profile.user_id);
    return {
      userId: profile.user_id,
      priority: priorityIds.has(Number(profile.user_id)),
      nickname: user?.nickname || '',
      avatar: user?.avatar || '',
      city: user?.city || profile.city || '',
      fansCount: user?.fans_num || 0,
      // 在线状态：C 端搭子卡片据此显示「在线/离线」（隐私开关关闭或隐身时为 false）
      online: onlineMap[Number(profile.user_id)] === true,
      // 前端 ChatUsers 性别筛选依赖 sex（0=未设置 1=男 2=女），与详情页 gender 字段并行保留
      sex: user?.sex || 0,
      // VIP 标识：按全站唯一口径 isVipActive（vip=1 且未过期）判定，
      // 只看标志位会把过期 VIP 误标成有效 VIP
      vip: isVipActive(user),
      gameId: profile.game_id,
      // 服务类型（线上/线下）：C 端搭子卡片按它显示「线上搭子 / 线下搭子」，
      // 详情接口 DTO 已有该字段，列表此前漏发导致卡片一律回落成「线上/线下」
      serviceType: profile.service_type || 'online',
      servicePrice: Number(profile.price),
      tags: profile.tags ? profile.tags.split(',') : [],
      voiceIntro: profile.voice_intro,
      voiceDuration: profile.voice_time,
      // P1-9：入驻资料字段（历史数据/缺列统一回落空串，保持 DTO 稳定）
      skillLevel: profile.skill_level || '',
      zone: profile.zone || '',
      position: profile.position || '',
      playType: profile.play_type || '',
      totalOrders: profile.order_num,
      rating: Number(profile.star),
      ratingCount: profile.pingjia_num
    };
  }));
  
  return {
    total: count,
    list: companions
  };
};

// 交友页热榜固定返回条数：按综合热度取前 15
const HOT_RECOMMEND_LIMIT = 15;

// 搭子卡片 DTO 组装：交友页热榜与首页「猜你喜欢」运营推荐位共用。
// users 为 xn_user 行（需含 id/nickname/avatar/city/sex/fans_num/vip/vip_expire_time，可带 heat），
// 传入顺序即返回顺序；有搭子档案(status=2)的带出服务卡片字段（线上/线下多份档案优先线上），
// 普通用户按空档案回落（tags 展示其交友口号、servicePrice=0），保持 DTO 与 getCompanions 同形。
const buildCompanionCards = async (users) => {
  const userIds = users.map(u => Number(u.id));
  if (userIds.length === 0) return [];

  const profiles = await CompanionProfile.findAll({
    where: { user_id: { [Op.in]: userIds }, status: 2 }
  });
  const profileMap = new Map();
  for (const profile of profiles) {
    const key = Number(profile.user_id);
    const existing = profileMap.get(key);
    if (!existing || (existing.service_type !== 'online' && profile.service_type === 'online')) {
      profileMap.set(key, profile);
    }
  }

  // 交友口号：普通用户卡片标签位展示口号（搭子沿用其服务标签）
  const prefRows = await UserPref.findAll({
    where: { user_id: { [Op.in]: userIds } },
    attributes: ['user_id', 'data']
  });
  const slogansMap = new Map();
  for (const prefRow of prefRows) {
    const extra = parsePrefData(prefRow)[PROFILE_EXTRA_KEY];
    const slogans = Array.isArray(extra && extra.slogans)
      ? extra.slogans.filter(s => typeof s === 'string' && s.trim())
      : [];
    if (slogans.length) slogansMap.set(Number(prefRow.user_id), slogans);
  }

  const onlineMap = await getPublicOnlineMap(userIds);

  return users.map((u) => {
    const userId = Number(u.id);
    const profile = profileMap.get(userId);
    const slogans = slogansMap.get(userId) || [];
    return {
      userId,
      nickname: u.nickname || '',
      avatar: u.avatar || '',
      city: u.city || (profile && profile.city) || '',
      fansCount: Number(u.fans_num) || 0,
      online: onlineMap[userId] === true,
      sex: Number(u.sex) || 0,
      vip: isVipActive(u),
      gameId: profile ? profile.game_id : null,
      serviceType: profile ? (profile.service_type || 'online') : 'online',
      servicePrice: profile ? Number(profile.price) : 0,
      tags: profile ? (profile.tags ? profile.tags.split(',') : []) : slogans,
      voiceIntro: profile ? profile.voice_intro : null,
      voiceDuration: profile ? profile.voice_time : null,
      skillLevel: profile ? (profile.skill_level || '') : '',
      zone: profile ? (profile.zone || '') : '',
      position: profile ? (profile.position || '') : '',
      playType: profile ? (profile.play_type || '') : '',
      totalOrders: profile ? profile.order_num : 0,
      rating: profile ? Number(profile.star) : 0,
      ratingCount: profile ? profile.pingjia_num : 0,
      slogans,
      heat: Number(u.heat) || 0
    };
  });
};

// 交友页（ChatUsers）热榜推荐：
//   推荐池 = 编辑资料页选好「交友口号」(profileExtra.slogans 非空) 的用户 ∪ 审核通过的搭子(status=2)，
//   热度 = 粉丝数(xn_user.fans_num) + 获赞数(Σ xn_post.thumb_num)，降序取前 HOT_RECOMMEND_LIMIT。
const getHotRecommendCompanions = async () => {
  const [rows] = await sequelize.query(`
    SELECT u.id, u.nickname, u.avatar, u.city, u.sex, u.fans_num, u.vip, u.vip_expire_time,
           (u.fans_num + COALESCE(pl.likes, 0)) AS heat
    FROM xn_user u
    LEFT JOIN (
      SELECT user_id, SUM(thumb_num) AS likes FROM xn_post GROUP BY user_id
    ) pl ON pl.user_id = u.id
    WHERE u.status = 1 AND u.id IN (
      SELECT p.user_id FROM xn_user_pref p
      WHERE p.data LIKE '%"slogans"%' AND JSON_VALID(p.data)
        AND JSON_LENGTH(JSON_EXTRACT(p.data, '$."${PROFILE_EXTRA_KEY}".slogans')) > 0
      UNION
      SELECT cp.user_id FROM xn_companion_profile cp WHERE cp.status = 2
    )
    ORDER BY heat DESC, u.id DESC
    LIMIT :limit
  `, { replacements: { limit: HOT_RECOMMEND_LIMIT } });

  const list = await buildCompanionCards(rows);
  return { total: list.length, list };
};

// 运营推荐位存储键（xn_system_settings 存 JSON 用户ID数组，数组顺序即展示顺序）：
// recommend=首页「热门推荐」，friend=交友页「推荐」，offline/online=线下/线上搭子列表
const HOME_RECOMMEND_KEY = 'home_recommend_users';
const FRIEND_RECOMMEND_KEY = 'friend_recommend_users';
const OFFLINE_RECOMMEND_KEY = 'offline_recommend_users';
const ONLINE_RECOMMEND_KEY = 'online_recommend_users';
const RECOMMEND_SCENE_KEYS = {
  recommend: HOME_RECOMMEND_KEY,
  friend: FRIEND_RECOMMEND_KEY,
  offline: OFFLINE_RECOMMEND_KEY,
  online: ONLINE_RECOMMEND_KEY
};

// 运营推荐位：优先返回管理端手动配置的推荐用户（按配置顺序分页，过期的自动剔除）；
// 用户购买「上热门」的用户排在其后（运营手动推荐优先于付费权益），未配置时 configured=false，
// 由控制器按场景回落默认数据源，前端据此区分是否重置分页。
const getSceneRecommendCompanions = async (scene, page = 1, pageSize = 6) => {
  const key = RECOMMEND_SCENE_KEYS[scene];
  if (!key) return { configured: false, total: 0, list: [] };
  const row = await SystemSettings.findOne({ where: { key } });
  // 支持 {userId, expireTime} 新格式与纯数字历史格式，并剔除已到期的运营推荐位
  const ids = normalizeRecommendEntries(row && row.value).map(item => item.userId);

  // 手动推荐在前，付费上热门在后，去重后保持各自原有顺序
  const boostIds = await recommendBoostService.getActiveBoostUserIds(scene);
  const mergedIds = [...new Set([...ids, ...boostIds])];
  if (mergedIds.length === 0) {
    return { configured: false, total: 0, list: [] };
  }

  const { offset, limit } = parseQuery({ page, pageSize });
  // 已注销/封禁用户不下发
  const users = await User.findAll({ where: { id: { [Op.in]: mergedIds }, status: 1 }, raw: true });
  const orderMap = new Map(mergedIds.map((id, idx) => [id, idx]));
  users.sort((a, b) => orderMap.get(Number(a.id)) - orderMap.get(Number(b.id)));

  const list = await buildCompanionCards(users.slice(offset, offset + limit));
  // configured 仍只反映「管理端是否配置过推荐位」，用于控制器决定是否回落
  return { configured: ids.length > 0, total: users.length, list };
};

// 首页「热门推荐」推荐位（scene=recommend）：getSceneRecommendCompanions 的便捷入口
const getHomeRecommendCompanions = async (page = 1, pageSize = 6) =>
  getSceneRecommendCompanions('recommend', page, pageSize);

// 管理端未配置该场景推荐位时的兜底置顶：把上热门进行中的用户卡片按到期顺序返回，
// 由控制器去重后插到默认列表最前，保证付费权益在回落数据源下同样生效。
const getActiveBoostCompanions = async (scene, limit = 6) => {
  const ids = await recommendBoostService.getActiveBoostUserIds(scene);
  if (ids.length === 0) return [];
  const targetIds = ids.slice(0, limit);
  const users = await User.findAll({ where: { id: { [Op.in]: targetIds }, status: 1 }, raw: true });
  const orderMap = new Map(targetIds.map((id, idx) => [id, idx]));
  users.sort((a, b) => orderMap.get(Number(a.id)) - orderMap.get(Number(b.id)));
  return buildCompanionCards(users);
};

// 派单大厅：列出待抢的悬赏单（target_user_id=0，不含自己发布的）
const getPool = async (userId, gameId, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });

  const where = { status: 0, target_user_id: 0 };
  if (gameId) {
    where.game_id = gameId;
  }
  if (userId) {
    where.user_id = { [Op.ne]: userId };
  }

  const { count, rows } = await GameOrder.findAndCountAll({
    where,
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });

  const list = await Promise.all(rows.map(async (order) => {
    const publisher = await User.findByPk(order.user_id);
    return {
      orderId: order.id,
      orderNo: order.order_no,
      userId: order.user_id,
      nickName: publisher?.nickname || '',
      avatar: publisher?.avatar || '',
      gameId: order.game_id,
      gameName: order.game_name,
      price: Number(order.price),
      num: order.num,
      totalPrice: Number(order.total_price),
      remark: order.remark || '',
      createTime: order.create_time
    };
  }));

  return { total: count, list };
};

const grabOrder = async (companionId, orderId) => {
  const order = await GameOrder.findByPk(orderId);
  
  if (!order) {
    throw new Error('订单不存在');
  }

  if (order.user_id === companionId) {
    throw new Error('不能接自己发布的订单');
  }

  // 指定搭子订单（target_user_id>0）只能由该搭子「接单」，不能从派单大厅抢走，
  // 否则知道 orderId 的其他搭子可以截胡别人的直单。
  if (Number(order.target_user_id) !== 0) {
    throw new Error('该订单已指定搭子，不可抢单');
  }
  
  // 抢单要求搭子在「订单业务类型」下已通过审核（线上/线下档案各自独立）
  const orderGame = await Game.findByPk(order.game_id).catch(() => null);
  const orderServiceType = orderGame && orderGame.name === '线下服务' ? 'offline' : 'online';
  const profile = await CompanionProfile.findOne({
    where: { user_id: companionId, service_type: orderServiceType }
  });

  if (!profile || profile.status !== 2) {
    throw new Error('您不是在线接单的搭子');
  }

  const companion = await User.findByPk(companionId);
  
  // 原子抢单：仅当订单仍为待接单(0)时才更新，避免并发被两名搭子同时抢单
  const [affected] = await GameOrder.update({
    status: 1,
    target_user_id: companionId,
    companion_id: companionId,
    companion_name: companion?.nickname || '',
    add_time: getTimestamp()
  }, {
    where: { id: orderId, status: 0, target_user_id: 0 }
  });
  
  if (!affected) {
    throw new Error('订单已被抢或已取消');
  }

  try {
    await notificationCenterService.create(
      order.user_id,
      'order',
      '订单已被接单',
      `订单 ${order.order_no || order.id} 已被搭子接单`,
      { orderId: Number(order.id) }
    );
  } catch (e) { /* 通知失败降级 */ }

  return {
    orderId: order.id,
    orderNo: order.order_no
  };
};

// 指定搭子订单：搭子接单（status 0 -> 1）。直单必须显式接单，不能依赖派单大厅抢单。
const acceptOrder = async (companionId, orderId) => {
  const order = await GameOrder.findByPk(orderId);

  if (!order) {
    throw new Error('订单不存在');
  }

  if (Number(order.target_user_id) !== Number(companionId)) {
    throw new Error('无权操作此订单');
  }

  if (order.status !== 0) {
    throw new Error('订单状态不正确');
  }

  const [affected] = await GameOrder.update(
    { status: 1, add_time: getTimestamp() },
    { where: { id: orderId, target_user_id: companionId, status: 0 } }
  );

  if (!affected) {
    throw new Error('订单状态不正确');
  }

  try {
    await notificationCenterService.create(
      order.user_id,
      'order',
      '搭子已接单',
      `订单 ${order.order_no || order.id} 已被接单，可随时开始服务`,
      { orderId: Number(order.id) }
    );
  } catch (e) { /* 通知失败降级 */ }

  return true;
};

// 指定搭子订单：搭子拒单（status 0 -> 4），用户已支付金额全额退回
const rejectOrder = async (companionId, orderId, reason = '') => {
  const order = await GameOrder.findByPk(orderId);

  if (!order) {
    throw new Error('订单不存在');
  }

  if (Number(order.target_user_id) !== Number(companionId)) {
    throw new Error('无权操作此订单');
  }

  if (order.status !== 0) {
    throw new Error('订单状态不正确');
  }

  const totalPrice = Number(order.total_price) || 0;
  const transaction = await User.sequelize.transaction();

  try {
    const [claimed] = await GameOrder.update(
      { status: 4, end_time: getTimestamp(), reject_reason: String(reason || '').trim().slice(0, 255) },
      { where: { id: orderId, target_user_id: companionId, status: 0 }, transaction }
    );

    if (!claimed) {
      await transaction.rollback();
      throw new Error('订单状态不正确');
    }

    if (totalPrice > 0) {
      await User.increment('money', {
        by: totalPrice,
        where: { id: order.user_id },
        transaction
      });
    }

    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) {
      try { await transaction.rollback(); } catch (e) { /* 已回滚 */ }
    }
    throw error;
  }

  try {
    const reasonText = reason ? `（原因：${String(reason).slice(0, 100)}）` : '';
    await notificationCenterService.create(
      order.user_id,
      'order',
      '搭子已拒单',
      `订单 ${order.order_no || order.id} 已被拒单${reasonText}，${totalPrice} 金币已原路退回余额`,
      { orderId: Number(order.id), refundAmount: totalPrice }
    );
  } catch (e) { /* 通知失败降级 */ }

  return { refundAmount: totalPrice };
};

const startOrder = async (companionId, orderId) => {
  const order = await GameOrder.findByPk(orderId);
  
  if (!order) {
    throw new Error('订单不存在');
  }
  
  if (order.target_user_id !== companionId) {
    throw new Error('无权操作此订单');
  }
  
  if (order.status !== 1) {
    throw new Error('订单状态不正确');
  }
  
  // 审计 H-7：条件更新占位（WHERE status=1），并发「开始 / 取消 / 申诉」不会互相覆盖状态。
  const [affected] = await GameOrder.update(
    { status: 2 },
    { where: { id: orderId, target_user_id: companionId, status: 1 } }
  );

  if (!affected) {
    throw new Error('订单状态不正确');
  }
  
  return true;
};

const completeOrder = async (userId, orderId) => {
  const order = await GameOrder.findByPk(orderId);
  
  if (!order) {
    throw new Error('订单不存在');
  }
  
  if (order.user_id !== userId) {
    throw new Error('无权操作此订单');
  }
  
  if (order.status !== 2) {
    throw new Error('订单状态不正确');
  }
  
  const companionUserId = order.target_user_id || order.companion_id;
  const totalPrice = Number(order.total_price) || 0;
  
  // 完成订单：给搭子分账 + 累加其资料（收入/单量），全部在同一事务内保证一致
  const transaction = await User.sequelize.transaction();
  
  try {
    // 审计 H-7：分账比例在事务内读取，并先抢占状态迁移（WHERE status=2）再打款——
    // 改造前「findByPk 判 status=2 → update(status=3) → increment(gift_money)」，
    // 两个并发完成请求会各自通过校验并各分一次账（重复分账），同项目 cancelOrder 早已是条件更新写法。
    const rate = await getCommissionRate('order_commission_rate', ORDER_COMMISSION_DEFAULT, transaction);
    const companionIncome = Math.round(totalPrice * rate * 100) / 100;

    const [claimed] = await GameOrder.update({
      status: 3,
      // 复用 amount 列记录搭子实际到手收入，供钱包收入聚合
      amount: companionIncome,
      user_time: getTimestamp(),
      end_time: getTimestamp()
    }, {
      where: { id: orderId, user_id: userId, status: 2 },
      transaction
    });

    if (!claimed) {
      throw new Error('订单状态不正确');
    }
    
    if (companionUserId && companionIncome > 0) {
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
    
    // 锁住搭子资料行：income_total/order_num 是「读旧值再写新值」，
    // 不加锁时并发完成两单会丢掉其中一单的累加（同 skinService 的处理）。
    const lock = transaction.LOCK ? transaction.LOCK.UPDATE : undefined;
    // 收入/单量累加到「订单业务类型」对应的档案（线上/线下各自独立统计）
    const orderGame = await Game.findByPk(order.game_id, { transaction }).catch(() => null);
    const orderServiceType = orderGame && orderGame.name === '线下服务' ? 'offline' : 'online';
    const profile = await CompanionProfile.findOne({
      where: { user_id: companionUserId, service_type: orderServiceType },
      transaction,
      lock
    });
    if (profile) {
      await profile.update({
        income_total: Number(profile.income_total) + companionIncome,
        order_num: (profile.order_num || 0) + 1,
        update_time: getTimestamp()
      }, { transaction });
    }
    
    await transaction.commit();
    // U-12：订单完成通知接单方（失败不影响订单）
    try {
      if (companionUserId && Number(companionUserId) > 0) {
        await notificationCenterService.create(
          companionUserId,
          'order',
          '订单已完成',
          `订单 ${order.order_no || order.id} 已完成，收入 ${companionIncome} 金币`,
          { orderId: Number(order.id), amount: companionIncome }
        );
      }
    } catch (e) { /* 通知失败降级 */ }
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  return true;
};

const appealOrder = async (userId, orderId, reason = '') => {
  const order = await GameOrder.findByPk(orderId);

  if (!order) {
    throw new Error('订单不存在');
  }

  if (order.user_id !== userId) {
    throw new Error('无权操作此订单');
  }

  if (![1, 2, 3].includes(order.status)) {
    throw new Error('当前订单状态不可申诉');
  }

  // B-21：申诉即冲正。改造前只置 status=5，已分账订单的搭子收入原样保留（资损缺口）。
  // 冲正口径按抢占前状态分两类：
  //   - 未完成单（1=已接单 / 2=服务中）：平台仍托管用户实付 total_price，全额退回用户 money；
  //   - 已完成单（3）：completeOrder 已把搭子到手分成记入 amount 列并打入 gift_money，
  //     事务内**条件扣回**搭子 gift_money（where 带余额下限，防负余额），再把用户实付退回。
  // 状态抢占（WHERE status IN (1,2,3)）与资金冲正在同一事务内：重复申诉/并发状态迁移
  // 抢占落败时整笔回滚，不会重复退款或重复扣回（无流水表下的幂等兜底）。
  // 已知限制：无分账流水表，若完成时 amount 未记录（历史单）则跳过扣回、平台承担差额，需人工对账。
  const prevStatus = order.status;
  const totalPrice = Number(order.total_price) || 0;
  const companionUserId = Number(order.target_user_id) || Number(order.companion_id) || 0;
  const companionIncome = Number(order.amount) || 0;

  const transaction = await User.sequelize.transaction();

  try {
    const [claimed] = await GameOrder.update(
      {
        status: 5,
        appeal_reason: reason || '',
        appeal_time: getTimestamp()
      },
      { where: { id: orderId, user_id: userId, status: { [Op.in]: [1, 2, 3] } }, transaction }
    );

    if (!claimed) {
      throw new Error('当前订单状态不可申诉');
    }

    if (prevStatus === 3 && companionUserId > 0 && companionIncome > 0) {
      const clawback = await User.decrement('gift_money', {
        by: companionIncome,
        where: { id: companionUserId, gift_money: { [Op.gte]: companionIncome } },
        transaction
      });
      if (affectedCount(clawback) !== 1) {
        throw new Error('搭子账户余额不足，无法自动冲正，请联系客服处理');
      }
    }

    if (totalPrice > 0) {
      await User.increment('money', {
        by: totalPrice,
        where: { id: order.user_id },
        transaction
      });
    }

    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) {
      try { await transaction.rollback(); } catch (e) { /* 已回滚 */ }
    }
    throw error;
  }

  return true;
};

const cancelOrder = async (userId, orderId, role) => {
  const order = await GameOrder.findByPk(orderId);
  
  if (!order) {
    throw new Error('订单不存在');
  }
  
  if (role === 'user' && order.user_id !== userId) {
    throw new Error('无权操作此订单');
  }
  
  if (role === 'companion' && order.target_user_id !== userId) {
    throw new Error('无权操作此订单');
  }
  
  if (order.status !== 0 && order.status !== 1) {
    throw new Error('订单无法取消');
  }
  
  // 取消订单时退回已扣款项
  // 审计 B-02：状态校验原本在事务外，两个并发取消请求会各自通过校验并各退一次款。
  // 改为事务内**条件更新**：只有仍处于 0/1（可取消）状态时更新才成功，成功者才退款。
  const transaction = await User.sequelize.transaction();
  
  try {
    const [affected] = await GameOrder.update(
      { status: 4, end_time: getTimestamp() },
      { where: { id: order.id, status: { [Op.in]: [0, 1] } }, transaction }
    );

    if (!affected) {
      await transaction.rollback();
      throw new Error('订单无法取消');
    }

    await User.increment('money', {
      by: Number(order.total_price) || 0,
      where: { id: order.user_id },
      transaction
    });
    
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  
  return true;
};

const getOrders = async (userId, role, status, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  
  const where = role === 'companion' 
    ? { target_user_id: userId }
    : { user_id: userId };
  
  if (status !== undefined && status !== null) {
    where.status = status;
  }
  
  const { count, rows } = await GameOrder.findAndCountAll({
    where,
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });
  
  const orders = await Promise.all(rows.map(async (order) => {
    const otherUserId = role === 'companion' ? order.user_id : order.target_user_id;
    const otherUser = await User.findByPk(otherUserId);
    
    return {
      orderId: order.id,
      orderNo: order.order_no,
      userId: order.user_id,
      targetUserId: order.target_user_id,
      targetNickName: otherUser?.nickname || '',
      targetAvatar: otherUser?.avatar || '',
      gameId: order.game_id,
      gameName: order.game_name,
      price: Number(order.price),
      num: order.num,
      totalPrice: Number(order.total_price),
      status: order.status,
      // 审计 B-15：列表接口此前不返回评价态，前端只能用「不存在的 item.rated」判断，
      // 刷新后「已评价」状态丢失、可重复进入评价页。这里补权威字段：
      // pingjiaStatus=1 表示已评价，rated 为兼容前端的布尔投影。
      pingjiaStatus: Number(order.pingjia_status) || 0,
      rated: Number(order.pingjia_status) === 1,
      star: Number(order.star) || 0,
      createTime: order.create_time
    };
  }));
  
  return {
    total: count,
    list: orders
  };
};

// P1-9：入驻表单 5 字段归一化——去空白、空串存 NULL、按列宽截断（列已在迁移中补齐）
const normalizeApplyField = (value, maxLength) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.slice(0, maxLength);
};

const applyAsCompanion = async (userId, gameId, price, tags, profile = {}) => {
  // 档案按 (user_id, service_type, game_id) 三维唯一：
  // - 同一用户对同一游戏在同一类型下只能有一条档案（拦截重复提交/编辑）
  // - 同一用户可在同类型下拥有多条不同游戏的档案（如王者荣耀+英雄联盟）
  // - 同一用户可在不同类型下同时拥有档案（线上+线下）
  // 请求显式带类型时按类型定位档案；旧客户端/编辑请求未带类型时沿用该用户最新档案的类型，无档案默认 online。
  let serviceType = ['online', 'offline'].includes(profile.serviceType) ? profile.serviceType : null;
  let existing;
  if (serviceType) {
    // 同用户 + 同类型 + 同 gameId 视为同一条档案（编辑/重复提交拦截）
    // 同用户 + 同类型 + 不同 gameId 允许多条共存（如「线上搭子·王者荣耀」+「线上搭子·英雄联盟」）
    existing = await CompanionProfile.findOne({
      where: { user_id: userId, service_type: serviceType, game_id: gameId }
    });
  } else {
    existing = await CompanionProfile.findOne({
      where: { user_id: userId, game_id: gameId },
      order: [['update_time', 'DESC'], ['id', 'DESC']]
    });
    serviceType = existing?.service_type || 'online';
  }

  // 仅写入模型实际存在的列，避免 Unknown column
  const hasOwn = (key) => Object.prototype.hasOwnProperty.call(profile, key);
  const extraFields = {
    icon: profile.icon || null,
    description: profile.description || null,
    voice_intro: profile.voiceIntro || null,
    voice_time: parseInt(profile.voiceTime) || 0,
    service_type: serviceType
  };
  // P1-9：5 个入驻字段只在请求体显式携带时写入；旧客户端/局部编辑未传时沿用既有值，
  // 避免「编辑服务一次就把已填的城市/等级等清空」。显式传空串表示清空（写 NULL）。
  const applyFieldMap = [
    ['city', 'city', 50],
    ['skillLevel', 'skill_level', 20],
    ['zone', 'zone', 50],
    ['position', 'position', 50],
    ['playType', 'play_type', 20]
  ];
  for (const [requestKey, column, maxLength] of applyFieldMap) {
    if (hasOwn(requestKey)) extraFields[column] = normalizeApplyField(profile[requestKey], maxLength);
    else if (existing) extraFields[column] = existing[column] == null ? null : existing[column];
    else extraFields[column] = null;
  }

  const isEdit = !!profile.edit;
  // 后台「暂停业务申请」只拦截新的入驻申请与被拒后重新提交；
  // 已上架服务的编辑（edit=true）不受影响，已通过搭子照常接单。
  if (!isEdit) {
    const pauseSetting = await SystemSettings.findOne({ where: { key: 'companionAllPaused' } }).catch(() => null);
    if (String(pauseSetting?.value) === 'true') {
      throw new Error('业务申请已暂停，请稍后再试');
    }
  }
  if (existing) {
    // 编辑已上架服务（MyServices）保存后直接生效，不触发复审：
    // 已通过(2)/已暂停(3)保留原状态，审核中(1)/被拒(0)的编辑仍回到审核中(1)。
    // 新申请/重新提交仍要求未在审核且未认证。
    if (!isEdit && existing.status === 1) {
      throw new Error('申请正在审核中');
    }
    if (!isEdit && existing.status === 2) {
      throw new Error('您已经是认证搭子');
    }

    await existing.update({
      game_id: gameId,
      price,
      tags,
      ...extraFields,
      // 产品口径：已上架服务的编辑免审核即时生效；只有新申请/被拒重提才进入审核中(1)
      status: (isEdit && (existing.status === 2 || existing.status === 3)) ? existing.status : 1,
      update_time: getTimestamp()
    });
  } else {
    await CompanionProfile.create({
      user_id: userId,
      game_id: gameId,
      price,
      tags,
      ...extraFields,
      status: 1,
      create_time: getTimestamp(),
      update_time: getTimestamp()
    });
  }
  
  return true;
};

const getApplyStatus = async (userId, serviceType) => {
  // 一个用户在同一业务类型下可拥有多条档案（按 game_id 区分）；
  // 指定类型时返回该类型下所有档案（数组）；未指定时返回该用户所有档案。
  const where = { user_id: userId };
  if (serviceType === 'online' || serviceType === 'offline') where.service_type = serviceType;
  const profiles = await CompanionProfile.findAll({
    where,
    order: [['update_time', 'DESC'], ['id', 'DESC']]
  });

  if (!profiles || profiles.length === 0) {
    return { status: 0, hasApplied: false, list: [] };
  }

  // 业务名拼接：线上查 xn_game.name；线下所有档案共用同一 game_id（占位「线下服务」），
  // 真实服务名从 tags 首项取
  const gameIds = [...new Set(profiles.map(p => p.game_id).filter(Boolean))];
  const games = gameIds.length
    ? await Game.findAll({ where: { id: gameIds }, attributes: ['id', 'name'] }).catch(() => [])
    : [];
  const gameMap = new Map(games.map(g => [g.id, g.name]));

  const list = profiles.map(profile => {
    let gameName = '';
    if (profile.service_type === 'offline') {
      gameName = (profile.tags || '').split(',').map(t => t.trim()).filter(Boolean)[0] || '';
    } else if (profile.game_id) {
      gameName = gameMap.get(profile.game_id) || '';
    }
    return {
      id: profile.id,
      status: profile.status,
      hasApplied: true,
      gameId: profile.game_id,
      gameName,
      price: Number(profile.price),
      tags: profile.tags ? profile.tags.split(',') : [],
      serviceType: profile.service_type || 'online',
      rejectReason: profile.reject_reason || '',
      approveTime: profile.approve_time || null
    };
  });

  // 兼容旧客户端：顶层 status/gameId/... 仍取最新一条；新客户端读 list 数组
  const latest = list[0];
  return {
    status: latest.status,
    hasApplied: true,
    gameId: latest.gameId,
    gameName: latest.gameName,
    price: latest.price,
    tags: latest.tags,
    serviceType: latest.serviceType,
    rejectReason: latest.rejectReason,
    approveTime: latest.approveTime,
    list
  };
};

// U-18：线下服务目录统一挂到真实 xn_game「线下服务」记录下，
// 不再把 201-304 这类前端假 id 当 gameId 落库。
const OFFLINE_SERVICES = [
  { serviceId: 201, name: '逛街购物', icon: '🛍️', price: 150, desc: '陪同逛街购物', bgColor: 'var(--gradient-primary)' },
  { serviceId: 202, name: '看电影', icon: '🎬', price: 200, desc: '陪同观看电影', bgColor: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)' },
  { serviceId: 203, name: '美食探店', icon: '🍽️', price: 180, desc: '陪同品尝美食', bgColor: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' },
  { serviceId: 204, name: '密室逃脱', icon: '🔐', price: 160, desc: '组队密室挑战', bgColor: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' },
  { serviceId: 301, name: '运动健身', icon: '💪', price: 120, desc: '陪同健身指导', bgColor: 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)' },
  { serviceId: 302, name: '羽毛球', icon: '🏸', price: 100, desc: '双人羽毛球对打', bgColor: 'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)' },
  { serviceId: 303, name: '跑步陪练', icon: '🏃', price: 80, desc: '户外跑步陪伴', bgColor: 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)' },
  { serviceId: 304, name: '篮球', icon: '🏀', price: 150, desc: '组队篮球比赛', bgColor: 'linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%)' }
];

const getOfflineServices = async () => {
  // 每个线下服务在 xn_game 表都有自己的记录（按 name 区分），
  // 这样 (user_id, service_type, game_id) 唯一索引可以真正区分「逛街购物」「看电影」等不同档案
  // 同时保留服务目录的元数据（图标/价格/渐变色）由后端 OFFLINE_SERVICES 常量统一维护
  const result = [];
  for (const item of OFFLINE_SERVICES) {
    let game = await Game.findOne({ where: { name: item.name } });
    if (!game) {
      game = await Game.create({
        name: item.name,
        service_type: 'offline',
        status: 1,
        sort: 100 + item.serviceId,
        image: '',
        create_time: getTimestamp()
      });
    }
    result.push({ ...item, gameId: Number(game.id) });
  }
  return result;
};

const searchCompanions = async (keyword, gameId, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });

  const where = { status: 2 };
  if (gameId) {
    where.game_id = gameId;
  }
  if (keyword) {
    where[Op.or] = [
      { tags: { [Op.like]: `%${keyword}%` } },
      { '$user.nickname$': { [Op.like]: `%${keyword}%` } }
    ];
  }

  const { count, rows } = await CompanionProfile.findAndCountAll({
    where,
    include: [{
      model: User,
      as: 'user',
      attributes: ['id', 'nickname', 'avatar', 'city', 'fans_num', 'sex']
    }],
    offset,
    limit,
    order: [['star', 'DESC'], ['order_num', 'DESC']]
  });

  // C-9：allowSearch —— 关闭「允许被搜索」的搭子不返回；批量读取偏好避免 N+1
  const prefsMap = await getPrivacyPrefsForUsers(rows.map(profile => profile.user_id));
  const visibleRows = rows.filter(profile => prefsMap[profile.user_id]?.allowSearch !== false);

  const searchPriorityIds = await getPriorityUserIds(visibleRows.map(profile => profile.user_id));
  const orderedVisibleRows = [...visibleRows].sort((a, b) => Number(searchPriorityIds.has(Number(b.user_id))) - Number(searchPriorityIds.has(Number(a.user_id))));
  const companions = await Promise.all(orderedVisibleRows.map(async (profile) => {
    const user = profile.user || await User.findByPk(profile.user_id);
    return {
      userId: profile.user_id,
      priority: searchPriorityIds.has(Number(profile.user_id)),
      nickname: user?.nickname || '',
      avatar: user?.avatar || '',
      city: user?.city || profile.city || '',
      fansCount: user?.fans_num || 0,
      // 与列表保持一致：前端性别筛选统一读 sex（0=未设置 1=男 2=女）
      sex: user?.sex || 0,
      gameId: profile.game_id,
      servicePrice: Number(profile.price),
      tags: profile.tags ? profile.tags.split(',') : [],
      voiceIntro: profile.voice_intro,
      voiceDuration: profile.voice_time,
      // P1-9：与 getCompanions 保持同一套入驻资料字段
      skillLevel: profile.skill_level || '',
      zone: profile.zone || '',
      position: profile.position || '',
      playType: profile.play_type || '',
      totalOrders: profile.order_num,
      rating: Number(profile.star),
      ratingCount: profile.pingjia_num
    };
  }));

  // 受隐私开关影响，当前页条数可能少于 count；total 按过滤后的可见数对当前页做修正
  const hidden = rows.length - visibleRows.length;
  return { total: Math.max(0, count - hidden), list: companions };
};

const getCompanionDetail = async (companionId) => {
  // 一个用户可能同时有线上/线下两条档案：取最新更新的一条展示
  const profile = await CompanionProfile.findOne({
    where: { user_id: companionId, status: 2 },
    order: [['update_time', 'DESC'], ['id', 'DESC']],
    include: [{
      model: User,
      as: 'user',
      attributes: ['id', 'nickname', 'avatar', 'city', 'fans_num', 'sex', 'dec']
    }]
  });

  if (!profile) {
    throw new Error('搭子不存在');
  }

  const user = profile.user || await User.findByPk(profile.user_id);
  return {
    userId: profile.user_id,
    nickname: user?.nickname || '',
    avatar: user?.avatar || '',
    city: user?.city || profile.city || '',
    fansCount: user?.fans_num || 0,
    signature: user?.dec || '',
    // gender 为历史字段名保持不动，新增 sex 供列表/筛选统一消费
    gender: user?.sex || 0,
    sex: user?.sex || 0,
    age: null,
    gameId: profile.game_id,
    // 前端 UserProfile 据此区分线上/线下服务状态（历史数据缺省为线上）
    serviceType: profile.service_type || 'online',
    servicePrice: Number(profile.price),
    tags: profile.tags ? profile.tags.split(',') : [],
    voiceIntro: profile.voice_intro,
    voiceDuration: profile.voice_time,
    // P1-9：入驻资料字段（历史数据回落空串）
    skillLevel: profile.skill_level || '',
    zone: profile.zone || '',
    position: profile.position || '',
    playType: profile.play_type || '',
    totalOrders: profile.order_num,
    rating: Number(profile.star),
    ratingCount: profile.pingjia_num
  };
};

const evaluateOrder = async (userId, orderId, rating, comment) => {
  const order = await GameOrder.findByPk(orderId);
  if (!order) {
    throw new Error('订单不存在');
  }
  if (order.user_id !== userId) {
    throw new Error('无权评价他人订单');
  }
  if (order.status !== 3) {
    throw new Error('订单尚未完成');
  }
  if (order.pingjia_status === 1) {
    throw new Error('该订单已评价');
  }

  const score = Number(rating);
  if (!Number.isFinite(score) || score < 1 || score > 5) {
    throw new Error('评分需在 1-5 之间');
  }

  const companionUserId = order.target_user_id || order.companion_id;

  // 评价：写订单并回写搭子滚动平均分与评价数，事务内完成避免半更新
  const transaction = await User.sequelize.transaction();
  try {
    const lock = transaction.LOCK ? transaction.LOCK.UPDATE : undefined;

    // 审计 H-7：锁住订单行后重读，两个并发评价只有一个能落库；
    // 否则同一单会被计两次，搭子的滚动平均分与评价数一并虚增。
    const freshOrder = await GameOrder.findByPk(orderId, { transaction, lock });
    if (!freshOrder || freshOrder.status !== 3 || freshOrder.user_id !== userId) {
      throw new Error('订单尚未完成');
    }
    if (freshOrder.pingjia_status === 1) {
      throw new Error('该订单已评价');
    }

    await freshOrder.update({
      star: score,
      content: comment || '',
      pingjia_status: 1,
      pingjia_time: getTimestamp()
    }, { transaction });

    // 平均分同样是「读旧值再写新值」，锁住资料行才能让并发评价串行累加。
    const profile = await CompanionProfile.findOne({
      where: { user_id: companionUserId },
      transaction,
      lock
    });
    if (profile) {
      const count = profile.pingjia_num || 0;
      const oldAvg = Number(profile.star) || 0;
      const newAvg = Math.round(((oldAvg * count + score) / (count + 1)) * 100) / 100;
      await profile.update({
        star: newAvg,
        pingjia_num: count + 1,
        update_time: getTimestamp()
      }, { transaction });
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  return {
    orderId: order.id,
    orderNo: order.order_no,
    rating: score,
    comment
  };
};

// 审计 B-11：原实现不校验归属，任何登录用户都能按 orderId 查看任意订单详情（IDOR）。
const getOrderDetail = async (orderId, requesterId) => {
  const order = await GameOrder.findByPk(orderId);
  if (!order) {
    throw new Error('订单不存在');
  }

  if (requesterId !== undefined && requesterId !== null) {
    const isBuyer = Number(order.user_id) === Number(requesterId);
    const isCompanion = Number(order.target_user_id) === Number(requesterId);
    if (!isBuyer && !isCompanion) {
      throw new Error('无权查看此订单');
    }
  }

  const user = await User.findByPk(order.user_id);
  const targetUser = await User.findByPk(order.target_user_id);

  return {
    orderId: order.id,
    orderNo: order.order_no,
    user: {
      userId: user?.id,
      nickname: user?.nickname || '',
      avatar: user?.avatar || ''
    },
    targetUser: {
      userId: targetUser?.id,
      nickname: targetUser?.nickname || '',
      avatar: targetUser?.avatar || ''
    },
    gameId: order.game_id,
    gameName: order.game_name,
    price: Number(order.price),
    num: order.num,
    totalPrice: Number(order.total_price),
    status: order.status,
    star: order.star,
    content: order.content,
    createTime: order.create_time,
    addTime: order.add_time,
    endTime: order.end_time
  };
};

const getStatistics = async (userId) => {
  const totalOrders = await GameOrder.count({
    where: { user_id: userId }
  });

  const completedOrders = await GameOrder.count({
    where: { user_id: userId, status: 3 }
  });

  const totalSpent = await GameOrder.sum('total_price', {
    where: { user_id: userId, status: 3 }
  });

  const ratedOrders = await GameOrder.findAll({
    where: { user_id: userId, status: 3, star: { [Op.gt]: 0 } },
    attributes: ['star']
  });

  const avgRating = ratedOrders.length > 0
    ? (ratedOrders.reduce((sum, o) => sum + o.star, 0) / ratedOrders.length).toFixed(1)
    : 0;

  return {
    totalOrders,
    completedOrders,
    totalSpent: Number(totalSpent) || 0,
    avgRating
  };
};

// 我的服务（搭子端）：CompanionProfile 每用户一行，携带游戏名与接单状态
const getMyServices = async (userId) => {
  const profiles = await CompanionProfile.findAll({
    where: { user_id: userId },
    order: [['update_time', 'DESC']]
  });

  const list = await Promise.all(profiles.map(async (profile) => {
    const game = await Game.findByPk(profile.game_id);
    return {
      serviceId: profile.id,
      gameId: profile.game_id,
      gameName: game?.name || '',
      image: game?.image || '',
      price: Number(profile.price),
      serviceType: profile.service_type || 'online',
      serviceIcon: profile.icon || '',
      voiceIntro: profile.voice_intro || '',
      voiceTime: profile.voice_time || 0,
      tags: profile.tags ? profile.tags.split(',') : [],
      // P1-9：编辑弹窗回填所需的入驻资料字段
      city: profile.city || '',
      // 统一请求/其它 DTO 的命名；level 保留一版兼容旧前端
      skillLevel: profile.skill_level || '',
      level: profile.skill_level || '',
      zone: profile.zone || '',
      position: profile.position || '',
      playType: profile.play_type || '',
      // status: 0=不通过 1=审核中 2=接单中 3=已暂停
      status: profile.status,
      rejectReason: profile.reject_reason || '',
      orderCount: profile.order_num || 0,
      incomeTotal: Number(profile.income_total) || 0,
      rating: Number(profile.star) || 0,
      ratingCount: profile.pingjia_num || 0
    };
  }));

  return { total: list.length, list };
};

// 上下线切换：接单中(2) <-> 已暂停(3)
// 审计 B-20：原来是「查出来→内存取反→写回」，两个并发请求读到同一旧值，
// 会把「开→关→开」坍缩成一次写入（连点两下上下线，结果停在错误的一侧）。
// 改成条件 UPDATE 抢占：先按「2→3」、再按「3→2」，命中即生效；
// 两次都没命中说明不存在/无权/状态被并发改走，回读只为分类错误文案，不参与写入决策。
const toggleServiceStatus = async (userId, serviceId) => {
  const attempt = async (from, to) => {
    const result = await CompanionProfile.update(
      { status: to, update_time: getTimestamp() },
      { where: { id: serviceId, user_id: userId, status: from } }
    );
    return affectedCount(result);
  };

  if (await attempt(2, 3) === 1) {
    return { serviceId, status: 3 };
  }
  if (await attempt(3, 2) === 1) {
    return { serviceId, status: 2 };
  }

  const profile = await CompanionProfile.findByPk(serviceId);
  if (!profile || profile.user_id !== userId) {
    throw new Error('服务不存在');
  }
  throw new Error('当前状态不可切换');
};

// 放弃被拒档案：仅 status=0（不通过）可删除，审核中/已上架的服务不允许从这里误删
const abandonService = async (userId, serviceId) => {
  const profile = await CompanionProfile.findByPk(serviceId);

  if (!profile || profile.user_id !== userId) {
    throw new Error('服务不存在');
  }

  if (profile.status !== 0) {
    throw new Error('当前状态不可放弃');
  }

  await profile.destroy();
  return { serviceId: profile.id };
};

// 待接单超时自动取消：直单 30 分钟、悬赏单 24 小时；取消时把已扣款全额退回用户
const DIRECT_ORDER_PENDING_TTL = 30 * 60;
const POOL_ORDER_PENDING_TTL = 24 * 60 * 60;

const expirePendingOrders = async ({
  now = getTimestamp(),
  directTtl = DIRECT_ORDER_PENDING_TTL,
  poolTtl = POOL_ORDER_PENDING_TTL
} = {}) => {
  const rows = await GameOrder.findAll({
    where: {
      status: 0,
      [Op.or]: [
        { target_user_id: { [Op.ne]: 0 }, create_time: { [Op.lt]: now - directTtl } },
        { target_user_id: 0, create_time: { [Op.lt]: now - poolTtl } }
      ]
    }
  });

  let expired = 0;
  for (const order of Array.isArray(rows) ? rows : []) {
    const totalPrice = Number(order.total_price) || 0;
    const transaction = await User.sequelize.transaction();
    try {
      const [claimed] = await GameOrder.update(
        { status: 4, end_time: now },
        { where: { id: order.id, status: 0 }, transaction }
      );
      if (!claimed) {
        await transaction.rollback();
        continue;
      }
      if (totalPrice > 0) {
        await User.increment('money', {
          by: totalPrice,
          where: { id: order.user_id },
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
        order.user_id,
        'order',
        '订单超时已取消',
        `订单 ${order.order_no || order.id} 长时间无人接单，已取消并退回 ${totalPrice} 金币`,
        { orderId: Number(order.id), refundAmount: totalPrice }
      );
    } catch (e) { /* 通知失败降级 */ }
  }

  return expired;
};

module.exports = {
  getCategories,
  getOfflineServices,
  getCompanions,
  getHotRecommendCompanions,
  getHomeRecommendCompanions,
  getSceneRecommendCompanions,
  getActiveBoostCompanions,
  HOME_RECOMMEND_KEY,
  FRIEND_RECOMMEND_KEY,
  OFFLINE_RECOMMEND_KEY,
  ONLINE_RECOMMEND_KEY,
  RECOMMEND_SCENE_KEYS,
  searchCompanions,
  getPool,
  grabOrder,
  acceptOrder,
  rejectOrder,
  startOrder,
  completeOrder,
  cancelOrder,
  expirePendingOrders,
  getOrders,
  applyAsCompanion,
  getApplyStatus,
  getMyServices,
  abandonService,
  toggleServiceStatus,
  getCompanionDetail,
  evaluateOrder,
  getOrderDetail,
  getStatistics,
  appealOrder
};
