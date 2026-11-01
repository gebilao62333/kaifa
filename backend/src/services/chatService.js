const { ChatLog, User, VirtualUser, ChatSession, UserPref, MediaUnlock } = require('../models');

// 时间自动撤回上限（秒）：与前端设置页选项上限一致（5 分钟），超出按上限截断
const MAX_AUTO_RECALL_SECONDS = 300;
// 已读自动销毁上限（秒）：与前端档位上限一致（60 秒），超出的历史值按上限截断
const MAX_AUTO_DESTROY_SECONDS = 60;
const { getTimestamp, parseQuery } = require('../utils/helper');
const logger = require('../utils/logger');
const { Op } = require('sequelize');

// 支持「阅后即焚 / 付费查看」的消息类型：2=图片 3=视频（语音不做，长按播放体验不成立）
const MEDIA_MESSAGE_TYPES = [2, 3];
// 付费查看价格区间（金币）：下限避免 0 元白嫖走付费链路，上限防止误输入巨额
const MIN_PAY_PRICE = 0.01;
const MAX_PAY_PRICE = 9999;
// 阅后即焚消息未被查看时的最长留存（秒）：到期即销毁，避免无人查看的内容永久躺在存储里
const BURN_UNVIEWED_TTL_SECONDS = 7 * 24 * 3600;
// 媒体元数据列宽上限（xn_chat_log.media_meta VARCHAR(255)）
const MEDIA_META_MAX_LENGTH = 255;

const isMediaMessageType = (type) => MEDIA_MESSAGE_TYPES.includes(Number(type));

/**
 * 归一化发送侧的媒体扩展参数（阅后即焚 / 付费查看 / 原图元数据）。
 * 只接受图片(2)、视频(3)；其余类型一律清零，避免文本消息被塞进付费/焚毁语义。
 * 任何非法值都退回安全默认（不焚毁、不收费、无元数据），不阻断发送。
 */
const normalizeMediaExtra = (type, extra = {}) => {
  const safe = {
    burnAfterRead: 0,
    payPrice: 0,
    fileSize: 0,
    mediaMeta: ''
  };
  if (!isMediaMessageType(type)) return safe;

  const burn = Number(extra.burnAfterRead);
  const price = Number(extra.payPrice);
  // 阅后即焚与付费查看互斥：焚毁内容不可退款，付费内容必须可重复查看才成立
  const wantBurn = burn === 1 || extra.burnAfterRead === true;
  const wantPay = Number.isFinite(price) && price > 0;
  if (wantBurn && wantPay) {
    throw new Error('阅后即焚与付费查看不能同时开启');
  }

  if (wantBurn) safe.burnAfterRead = 1;
  if (wantPay) {
    if (price < MIN_PAY_PRICE || price > MAX_PAY_PRICE) {
      throw new Error(`付费价格需在 ${MIN_PAY_PRICE} ~ ${MAX_PAY_PRICE} 金币之间`);
    }
    // 价格落到分：DECIMAL(10,2) 存两位小数，避免 0.1+0.2 这类浮点尾巴进库
    safe.payPrice = Math.round(price * 100) / 100;
  }

  const size = Number(extra.fileSize);
  if (Number.isFinite(size) && size > 0) safe.fileSize = Math.floor(size);

  const meta = extra.mediaMeta;
  if (meta && typeof meta === 'object') {
    try {
      const text = JSON.stringify(meta);
      safe.mediaMeta = text.length > MEDIA_META_MAX_LENGTH ? '' : text;
    } catch (e) { safe.mediaMeta = ''; }
  } else if (typeof meta === 'string' && meta.length <= MEDIA_META_MAX_LENGTH) {
    safe.mediaMeta = meta;
  }
  return safe;
};

const parseMediaMeta = (raw) => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
};

// 会话列表只展示一行预览；礼物/红包的 content 是结构化 JSON（气泡还原用），
// 直接写进 last_message 会让消息列表暴露原始报文，这里转成可读文案。
// 图片/视频的 content 就是媒体直链：付费/阅后即焚消息必须脱敏，
// 否则接收方不必进会话、不必付费就能从会话列表拿到 URL（等于绕过付费/焚毁）。
const buildSessionPreview = (type, content, extra = {}) => {
  if (type === 6 || type === 7) {
    try {
      const payload = JSON.parse(content) || {};
      if (type === 6) {
        const name = payload.name || '礼物';
        const count = Number(payload.count) || 1;
        return count > 1 ? `[礼物] ${name} x${count}` : `[礼物] ${name}`;
      }
      return `[红包] ${payload.message || '恭喜发财，大吉大利'}`;
    } catch (e) {
      return type === 6 ? '[礼物]' : '[红包]';
    }
  }
  if (isMediaMessageType(type)) {
    const label = Number(type) === 2 ? '图片' : '视频';
    if (extra.burnAfterRead) return `[阅后即焚${label}]`;
    if (extra.payPrice > 0) return `[付费${label}] ${extra.payPrice}金币`;
    return `[${label}]`;
  }
  return content;
};

const getChatList = async (userId, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  
  // 会话存于 MySQL xn_chat_room 表（user_id <-> virtual_user_id），对端是虚拟用户
  const { count, rows } = await ChatSession.findAndCountAll({
    where: { user_id: userId },
    offset,
    limit,
    order: [['update_time', 'DESC']]
  });
  
  const list = await Promise.all(rows.map(async (session) => {
    // 白名单只查真实存在的列，避免模型定义与表结构不一致导致 Unknown column
    const peerUser = await VirtualUser.findByPk(session.virtual_user_id, {
      attributes: ['id', 'name', 'avatar', 'status']
    });
    
    return {
      id: session.id,
      fromId: session.virtual_user_id,
      toId: userId,
      nickname: peerUser?.name || peerUser?.nickname || '',
      avatar: peerUser?.avatar || '',
      content: session.last_message,
      sendTime: session.last_message_time,
      unreadCount: session.unread_count,
      vip: 0
    };
  }));
  
  return {
    total: count,
    list
  };
};

const getChatMessages = async (userId, targetUserId, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  
  // 预取双方头像（User.findByPk 返回 Promise，直接在 map 里取值会导致 avatar 永远为空）
  const [myUser, targetUser] = await Promise.all([
    User.findByPk(userId),
    (async () => {
      let t = await VirtualUser.findByPk(targetUserId, {
        attributes: ['id', 'name', 'avatar', 'status']
      });
      if (!t) t = await User.findByPk(targetUserId);
      return t;
    })()
  ]);
  const myAvatar = myUser?.avatar || '';
  const targetAvatar = targetUser?.avatar || '';
  
  const now = getTimestamp();
  const { count, rows } = await ChatLog.findAndCountAll({
    where: {
      is_del: 0,
      [Op.and]: [
        {
          [Op.or]: [
            { fromid: userId, toid: targetUserId },
            { fromid: targetUserId, toid: userId }
          ]
        },
        // 已读自动销毁：到期即不再返回（不依赖清理器是否已落库）
        { [Op.or]: [{ destroy_at: 0 }, { destroy_at: { [Op.gt]: now } }] },
        // 阅后即焚已销毁：接收方只能看 1 次，看完这条对它彻底消失；
        // 发送方保留该行（内容已清空）用于展示「已查看」标记。
        {
          [Op.or]: [
            { destroyed_at: 0 },
            { destroyed_at: { [Op.gt]: 0 }, burn_after_read: 1, fromid: userId }
          ]
        }
      ]
    },
    offset,
    limit,
    order: [['time', 'DESC']]
  });

  // 付费查看：一次性取出「我付过费」与「别人付给我的」解锁记录，避免逐条查库
  const paidIds = rows.filter((m) => Number(m.pay_price) > 0).map((m) => Number(m.id));
  const unlockedByMe = new Set();
  const unlockedByPeer = new Set();
  if (paidIds.length > 0) {
    try {
      const unlocks = await MediaUnlock.findAll({
        where: { message_id: paidIds, status: 1 },
        attributes: ['message_id', 'user_id', 'author_id']
      });
      for (const u of unlocks) {
        if (Number(u.user_id) === Number(userId)) unlockedByMe.add(Number(u.message_id));
        if (Number(u.author_id) === Number(userId)) unlockedByPeer.add(Number(u.message_id));
      }
    } catch (e) {
      logger.error('[聊天] 查询付费解锁记录失败:', e.message);
    }
  }

  const messages = rows.map(msg => {
    const expireAt = Number(msg.expire_at) || 0;
    // 到期未扫到的消息在读取侧也按已撤回处理：即使清理器还没跑到，也不会把原文下发
    const revoked = msg.is_revoked === 1 || (expireAt > 0 && expireAt <= now);
    const isSelf = Number(msg.fromid) === Number(userId);
    const destroyed = Number(msg.destroyed_at) > 0;
    const payPrice = Number(msg.pay_price) || 0;
    // 付费未解锁：接收方拿不到原文与媒体地址（会话列表也已脱敏，见 buildSessionPreview）
    const locked = payPrice > 0 && !isSelf && !unlockedByMe.has(Number(msg.id));
    const hidden = revoked || destroyed || locked;
    return {
      id: msg.id,
      fromId: msg.fromid,
      toId: msg.toid,
      // 已撤回/已销毁/未解锁的消息都不下发原文与媒体地址：历史消息接口是刷新后唯一的真相来源
      content: hidden ? '' : msg.content,
      type: msg.type,
      mediaUrl: hidden ? null : msg.vod_url,
      duration: msg.sec,
      sendTime: msg.time,
      isSelf,
      avatar: isSelf ? myAvatar : targetAvatar,
      isRevoked: revoked,
      expireAt: revoked ? 0 : expireAt,
      readAt: Number(msg.read_at) || 0,
      // 已到期（清理器未扫到）时直接置 0，客户端不必再挂销毁倒计时
      destroyAt: (Number(msg.destroy_at) || 0) > now ? Number(msg.destroy_at) : 0,
      isRead: msg.isread === 1,
      // 媒体发送：原图/原视频元数据（体积、宽高、格式、是否原图）
      fileSize: Number(msg.file_size) || 0,
      mediaMeta: parseMediaMeta(msg.media_meta),
      // 阅后即焚
      burnAfterRead: Number(msg.burn_after_read) === 1,
      burnViewed: destroyed,
      burnViewedAt: destroyed ? (Number(msg.read_at) || Number(msg.destroyed_at) || 0) : 0,
      // 付费查看：payPrice=0 表示普通媒体消息
      payPrice,
      locked,
      paidUnlocked: payPrice > 0 && (isSelf ? unlockedByPeer.has(Number(msg.id)) : unlockedByMe.has(Number(msg.id)))
    };
  });
  
  return {
    total: count,
    list: messages.reverse()
  };
};

/**
 * 读取发送者的「时间自动撤回」秒数（0=关闭）。
 * 设置由 Settings 页写入 xn_user_pref.data.privacy.autoRecall（跨设备生效）；
 * 这里做容错与上限截断，任何异常都退回 0（不自动撤回），不能因为偏好表读失败而阻断发消息。
 */
const getAutoRecallSeconds = async (userId) => {
  try {
    const row = await UserPref.findOne({ where: { user_id: userId } });
    if (!row || !row.data) return 0;
    const pref = JSON.parse(row.data) || {};
    const seconds = Number(pref.privacy && pref.privacy.autoRecall);
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    return Math.min(Math.floor(seconds), MAX_AUTO_RECALL_SECONDS);
  } catch (e) {
    logger.error('[聊天] 读取自动撤回设置失败:', e.message);
    return 0;
  }
};

/**
 * 读取「发送者」的已读自动销毁秒数（0=关闭）。
 * 语义：我发出的消息，被对方读了之后 N 秒销毁（双方都消失），期限由发送方决定。
 */
const getAutoDestroySeconds = async (userId) => {
  try {
    const row = await UserPref.findOne({ where: { user_id: userId } });
    if (!row || !row.data) return 0;
    const pref = JSON.parse(row.data) || {};
    const seconds = Number(pref.privacy && pref.privacy.autoDestroy);
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    return Math.min(Math.floor(seconds), MAX_AUTO_DESTROY_SECONDS);
  } catch (e) {
    logger.error('[聊天] 读取自动销毁设置失败:', e.message);
    return 0;
  }
};

const sendMessage = async (fromId, toId, content, type = 0, mediaUrl, duration, extra = {}) => {
  // 媒体扩展参数（阅后即焚 / 付费查看 / 原图元数据）：非法组合直接抛错，由控制器转成 422
  const mediaExtra = normalizeMediaExtra(type, extra);
  const fromUser = await User.findByPk(fromId);
  // 对端优先按虚拟用户查询（聊天场景对端是 xn_virtual_user），兼容真实用户
  let toUser = await VirtualUser.findByPk(toId, {
    attributes: ['id', 'name', 'avatar', 'status']
  });
  if (!toUser) {
    toUser = await User.findByPk(toId);
  }
  
  if (!fromUser || !toUser) {
    throw new Error('用户不存在');
  }
  
  // status: 1=正常，其余=禁用
  if (fromUser.status !== 1) {
    throw new Error('您已被禁言');
  }
  
  const time = getTimestamp();
  // 时间自动撤回：撤回期限随消息落库（服务端事实），而不是只存在发送端内存里
  const autoRecall = await getAutoRecallSeconds(fromId);
  const expireAt = autoRecall > 0 ? time + autoRecall : 0;
  const message = await ChatLog.create({
    fromid: fromId,
    toid: toId,
    content,
    type,
    vod_url: mediaUrl || '',
    sec: duration || 0,
    time,
    isread: 0,
    is_del: 0,
    is_revoked: 0,
    expire_at: expireAt,
    burn_after_read: mediaExtra.burnAfterRead,
    pay_price: mediaExtra.payPrice,
    file_size: mediaExtra.fileSize,
    media_meta: mediaExtra.mediaMeta
  });

  // 媒体消息（图片/视频/语音）登记媒资，撤回时可级联清理底层存储
  if (mediaUrl && mediaUrl.trim() && [2, 3, 5].includes(type)) {
    try {
      const mediaAssetService = require('./mediaAssetService');
      const fileType = type === 2 ? 'image' : type === 3 ? 'video' : 'audio';
      await mediaAssetService.register({
        userId: fromId,
        url: mediaUrl,
        fileType,
        bizType: 'chat',
        bizId: message.id,
        storage: mediaUrl.includes('.myqcloud.com') ? 'cos' : 'local'
      });
    } catch (e) {
      logger.error('[聊天] 登记媒资失败:', e.message);
    }
  }
  
  // Update sender's session（MySQL xn_chat_room）
  const sessionPreview = buildSessionPreview(type, content, mediaExtra);
  let senderSession = await ChatSession.findOne({ where: { user_id: fromId, virtual_user_id: toId } });
  if (!senderSession) {
    await ChatSession.create({
      user_id: fromId,
      virtual_user_id: toId,
      last_message: sessionPreview,
      last_message_time: time,
      unread_count: 0,
      create_time: time,
      update_time: time
    });
  } else {
    await senderSession.update({
      last_message: sessionPreview,
      last_message_time: time,
      update_time: time
    });
  }
  
  // Update receiver's session（MySQL xn_chat_room）
  let receiverSession = await ChatSession.findOne({ where: { user_id: toId, virtual_user_id: fromId } });
  if (!receiverSession) {
    await ChatSession.create({
      user_id: toId,
      virtual_user_id: fromId,
      last_message: sessionPreview,
      last_message_time: time,
      unread_count: 1,
      create_time: time,
      update_time: time
    });
  } else {
    await receiverSession.update({
      unread_count: (Number(receiverSession.unread_count) || 0) + 1,
      last_message: sessionPreview,
      last_message_time: time,
      update_time: time
    });
  }
  
  return {
    messageId: message.id,
    sendTime: message.time,
    expireAt,
    burnAfterRead: mediaExtra.burnAfterRead === 1,
    payPrice: mediaExtra.payPrice
  };
};

const revokeMessage = async (userId, messageId) => {
  const message = await ChatLog.findByPk(messageId);
  
  if (!message) {
    throw new Error('消息不存在');
  }
  
  if (message.fromid !== userId) {
    throw new Error('只能撤回自己发送的消息');
  }
  
  // 类型编号以「0文本 1语音 2图片 3视频 4位置 5语音 6礼物 7红包」为准；
  // 旧实现拦的是 3/4（视频/位置），反而放过了 6/7（礼物/红包），与注释意图相反
  if (message.type === 6 || message.type === 7) {
    throw new Error('礼物/红包消息不可撤回');
  }
  
  const now = getTimestamp();
  if (now - message.time > 120) {
    throw new Error('消息超过2分钟，无法撤回');
  }
  
  // 撤回即抹掉原文：只置 is_revoked 而保留 content，历史消息接口会把原文继续吐回前端
  const isMediaMessage = [2, 3, 5].includes(message.type);
  const hasMedia = isMediaMessage && !!(message.vod_url && message.vod_url.trim());
  const revokedFields = { is_revoked: 1, content: '' };
  if (hasMedia) revokedFields.vod_url = null;
  await message.update(revokedFields);

  // 撤回的图片/视频/语音消息，同步删除底层存储与媒资登记，避免孤儿文件
  if (hasMedia) {
    try {
      const { mediaAssetService } = require('../services');
      // 媒体消息存于 vod_url 字段；类型 2=图片 3=视频 5=语音
      await mediaAssetService.removeByBiz('chat', message.id);
    } catch (e) {
      logger.error('[聊天] 撤回清理媒资失败:', e.message);
    }
  }

  return true;
};

const markAsRead = async (userId, peerId) => {
  const now = getTimestamp();
  // 已读自动销毁期限由「发送方」(peerId) 决定；1v1 会话里未读消息全部来自同一发送方，只需查一次偏好
  const destroyDelay = await getAutoDestroySeconds(peerId);
  const destroyAt = destroyDelay > 0 ? now + destroyDelay : 0;

  const fields = { isread: 1, read_at: now };
  if (destroyAt > 0) fields.destroy_at = destroyAt;
  await ChatLog.update(fields, {
    where: {
      fromid: peerId,
      toid: userId,
      isread: 0,
      // 阅后即焚消息不由「已读自动销毁」接管：它只在被真正查看时销毁（markBurnViewed），
      // 否则接收方还没点开，消息就被倒计时清掉了。
      burn_after_read: 0
    }
  });

  await ChatSession.update(
    { unread_count: 0, update_time: now },
    { where: { user_id: userId, virtual_user_id: peerId } }
  );

  // destroyAt 交给两端做本地展示倒计时；事实仍由读接口过滤 + 清理器落库保证
  return { destroyAt };
};

/**
 * 阅后即焚：接收方「查看完成」时调用，服务端立即销毁内容。
 *
 * 语义：一条焚毁消息只能成功调用一次（destroyed_at 一旦写入就拒绝再次查看），
 * 落库即清空 content/vod_url 并回收底层存储，刷新/换设备都拿不回原文。
 * 行本身保留（is_del 仍为 0）只是为了让发送方还能看到「已查看」占位。
 *
 * 事实以服务端为准：客户端先展示后回调，回调失败不影响「已经看过」的事实，
 * 但会丢掉通知发送方的机会，因此调用方应在展示成功后立刻调用。
 */
const markBurnViewed = async (userId, messageId) => {
  const message = await ChatLog.findByPk(messageId);
  if (!message) {
    throw new Error('消息不存在');
  }
  if (Number(message.toid) !== Number(userId)) {
    throw new Error('只能查看发给自己的消息');
  }
  if (!isMediaMessageType(message.type)) {
    throw new Error('仅图片/视频支持阅后即焚');
  }
  if (Number(message.burn_after_read) !== 1) {
    throw new Error('该消息不是阅后即焚消息');
  }
  if (Number(message.is_del) === 1) {
    throw new Error('该消息已删除');
  }
  // 已销毁即拒绝：这是「仅可查看 1 次」的服务端兜底，绕过前端也拿不到第二次
  if (Number(message.destroyed_at) > 0) {
    throw new Error('该内容已焚毁，无法重复查看');
  }
  // 付费查看与阅后即焚互斥（发送侧已拦截）；这里再兜底一次，防止历史脏数据被白嫖
  if (Number(message.pay_price) > 0) {
    throw new Error('付费内容不支持阅后即焚');
  }

  const now = getTimestamp();
  await message.update({
    isread: 1,
    read_at: now,
    destroy_at: now,
    destroyed_at: now,
    content: '',
    vod_url: null
  });

  // 回收底层存储与媒资登记：不删文件的话「焚毁」只是数据库层面的假象
  try {
    const { mediaAssetService } = require('../services');
    await mediaAssetService.removeByBiz('chat', message.id);
  } catch (e) {
    logger.error('[聊天] 阅后即焚清理媒资失败:', e.message);
  }

  return {
    messageId: Number(message.id),
    fromId: Number(message.fromid),
    toId: Number(message.toid),
    type: Number(message.type),
    viewedAt: now
  };
};

/**
 * 阅后即焚兜底清理：接收方一直没点开的焚毁消息，不能永久占着存储。
 * 超过 BURN_UNVIEWED_TTL_SECONDS（7 天）仍未查看的，直接销毁内容与媒资。
 * 与 sweepDestroyedMessages 分开，避免两种销毁语义互相干扰。
 */
const BURN_BATCH = 200;
const sweepUnviewedBurnMessages = async () => {
  const now = getTimestamp();
  let rows = [];
  try {
    rows = await ChatLog.findAll({
      where: {
        is_del: 0,
        burn_after_read: 1,
        destroyed_at: 0,
        time: { [Op.lte]: now - BURN_UNVIEWED_TTL_SECONDS }
      },
      limit: BURN_BATCH
    });
  } catch (e) {
    logger.error('[聊天] 查询过期未查看的阅后即焚消息失败:', e.message);
    return 0;
  }

  let affected = 0;
  for (const msg of rows) {
    try {
      await msg.update({ is_del: 1, destroyed_at: now, content: '', vod_url: null });
      try {
        const { mediaAssetService } = require('../services');
        await mediaAssetService.removeByBiz('chat', msg.id);
      } catch (e) {
        logger.error('[聊天] 阅后即焚兜底清理媒资失败:', e.message);
      }
      affected++;
    } catch (e) {
      logger.error('[聊天] 阅后即焚兜底清理失败:', e.message);
    }
  }
  if (affected > 0) {
    logger.info(`聊天阅后即焚：${affected} 条超时未查看消息已销毁`);
  }
  return affected;
};

/**
 * 把到期的时间自动撤回消息真正落库为「已撤回」：清空 content、媒体消息清 vod_url 并回收媒资。
 * 单次最多处理 SWEEP_BATCH 条，避免长事务；返回本次处理条数，便于脚本/测试单独调用。
 */
const SWEEP_BATCH = 200;
const sweepExpiredMessages = async () => {
  const now = getTimestamp();
  let rows = [];
  try {
    rows = await ChatLog.findAll({
      where: { is_revoked: 0, expire_at: { [Op.gt]: 0, [Op.lte]: now } },
      limit: SWEEP_BATCH
    });
  } catch (e) {
    logger.error('[聊天] 查询到期自动撤回消息失败:', e.message);
    return 0;
  }

  let affected = 0;
  for (const msg of rows) {
    try {
      const hasMedia = [2, 3, 5].includes(msg.type) && !!(msg.vod_url && String(msg.vod_url).trim());
      const fields = { is_revoked: 1, content: '' };
      if (hasMedia) fields.vod_url = null;
      await msg.update(fields);
      if (hasMedia) {
        try {
          const { mediaAssetService } = require('../services');
          await mediaAssetService.removeByBiz('chat', msg.id);
        } catch (e) {
          logger.error('[聊天] 自动撤回清理媒资失败:', e.message);
        }
      }
      affected++;
    } catch (e) {
      logger.error('[聊天] 自动撤回落库失败:', e.message);
    }
  }
  if (affected > 0) {
    logger.info(`聊天自动撤回：${affected} 条到期消息已标记为已撤回`);
  }
  return affected;
};

/**
 * 已读自动销毁的落库清理：把到期消息清空内容并标记 is_del=1。
 * 同时把会话列表里指向该消息的 last_message 换成占位文案，避免列表继续露出原文。
 */
const DESTROYED_PLACEHOLDER = '[消息已销毁]';
const DESTROY_BATCH = 200;

const markSessionLastMessageDestroyed = async (msg) => {
  const pairs = [[msg.fromid, msg.toid], [msg.toid, msg.fromid]];
  for (const [uid, peer] of pairs) {
    try {
      await ChatSession.update(
        { last_message: DESTROYED_PLACEHOLDER },
        { where: { user_id: uid, virtual_user_id: peer, last_message_time: msg.time } }
      );
    } catch (e) {
      logger.error('[聊天] 会话列表占位更新失败:', e.message);
    }
  }
};

const sweepDestroyedMessages = async () => {
  const now = getTimestamp();
  let rows = [];
  try {
    // burn_after_read: 0：阅后即焚消息不在这里再删一次。
    // markBurnViewed 已把内容清空并回收媒资，保留该行正是为了让发送方还能看到「已查看」标记；
    // 若被本清理器置 is_del=1，发送方的气泡会整条消失，「已查看」也就无从展示。
    rows = await ChatLog.findAll({
      where: { is_del: 0, burn_after_read: 0, destroy_at: { [Op.gt]: 0, [Op.lte]: now } },
      limit: DESTROY_BATCH
    });
  } catch (e) {
    logger.error('[聊天] 查询到期已读销毁消息失败:', e.message);
    return 0;
  }

  let affected = 0;
  for (const msg of rows) {
    try {
      const hasMedia = [2, 3, 5].includes(msg.type) && !!(msg.vod_url && String(msg.vod_url).trim());
      const fields = { is_del: 1, destroyed_at: now, content: '' };
      if (hasMedia) fields.vod_url = null;
      await msg.update(fields);
      if (hasMedia) {
        try {
          const { mediaAssetService } = require('../services');
          await mediaAssetService.removeByBiz('chat', msg.id);
        } catch (e) {
          logger.error('[聊天] 已读销毁清理媒资失败:', e.message);
        }
      }
      await markSessionLastMessageDestroyed(msg);
      affected++;
    } catch (e) {
      logger.error('[聊天] 已读销毁落库失败:', e.message);
    }
  }
  if (affected > 0) {
    logger.info(`聊天已读销毁：${affected} 条到期消息已清除内容`);
  }
  return affected;
};

module.exports = {
  getChatList,
  getChatMessages,
  sendMessage,
  revokeMessage,
  sweepExpiredMessages,
  sweepDestroyedMessages,
  sweepUnviewedBurnMessages,
  getAutoRecallSeconds,
  getAutoDestroySeconds,
  markAsRead,
  markBurnViewed,
  normalizeMediaExtra,
  isMediaMessageType,
  MIN_PAY_PRICE,
  MAX_PAY_PRICE
};
