const { verifyToken, TOKEN_TYPES } = require('../config/jwt');
const { User, UserSession, ChatLog } = require('../models');
const chatService = require('../services/chatService');
const tokenRevocation = require('../services/tokenRevocation');
const p2pRelay = require('../utils/p2pRelay');
const logger = require('../utils/logger');
const config = require('../config');
const { Redis } = require('ioredis');
const { parseId, hasChatRelationship } = require('../utils/socialPrivacy');
const { getPrivacyPrefs, getStealthSettings } = require('../utils/privacyPrefs');

let io = null;

// 审计 H12：Socket 事件此前没有任何频率与内容长度限制，
// 单个连接就能高频写库打满 MySQL（DoS）。这里做每连接滑动窗口限流 + 消息长度校验。
const EVENT_WINDOW_MS = 10000;
const EVENT_MAX = 20;
const MAX_MESSAGE_LEN = 2000;

const allowEvent = (socket) => {
  const now = Date.now();
  const bucket = socket.__rateBucket || (socket.__rateBucket = { count: 0, resetAt: now + EVENT_WINDOW_MS });
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + EVENT_WINDOW_MS;
  }
  bucket.count += 1;
  return bucket.count <= EVENT_MAX;
};

/**
 * 配置 Socket.IO Redis 适配器，使多 backend 副本间的实时事件可跨实例广播（横向扩展）。
 * Redis 不可用时防御式降级：保留默认内存 adapter，单实例照常工作。
 */
function setupRedisAdapter(socketIo) {
  if (config.useMockDb) {
    logger.info('[Socket] Mock 模式：跳过 Redis adapter');
    return;
  }
  try {
    // autoConnect：ioredis 自行连接并按 retryStrategy 重试，
    // 避免启动早期瞬时抖动导致 connect() 误 reject 而永久降级为内存 adapter。
    const opts = {
      host: config.db.redis.host,
      port: config.db.redis.port,
      password: config.db.redis.password || undefined,
      maxRetriesPerRequest: 2,
      retryStrategy: (times) => Math.min(times * 200, 2000)
    };
    const pubClient = new Redis(opts);
    const subClient = pubClient.duplicate();
    const { createAdapter } = require('@socket.io/redis-adapter');
    socketIo.adapter(createAdapter(pubClient, subClient));

    let warned = false;
    pubClient.on('ready', () => {
      logger.info('[Socket] Redis adapter 已启用（支持多实例横向扩展）');
    });
    pubClient.on('error', (e) => {
      if (!warned) {
        warned = true;
        logger.warn('[Socket] Redis adapter 连接异常，正在自动重试:', (e && (e.stack || e.message)) || e);
      }
    });
  } catch (e) {
    logger.warn('[Socket] 未启用 Redis adapter，使用默认内存 adapter（单实例）:', (e && (e.stack || e.message)) || e);
  }
}

// 用户会话已迁移至 MongoDB（UserSession 模型），支持多实例横向扩展

const initializeSocket = (socketIO) => {
  io = socketIO;

  // 横向扩展：Redis adapter 让多副本间的 Socket 事件（私聊/通话/房间广播）跨实例同步
  setupRedisAdapter(io);

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;

      // Socket 承载私聊、通话与信令，必须严格鉴权，禁止任何匿名/Mock 放行
      if (!token) {
        logger.warn('[Socket] 拒绝连接：未提供认证令牌');
        return next(new Error('UNAUTHORIZED'));
      }

      // 审计 H-4：Socket 只接受 access 令牌，refresh / 管理员令牌不能建立私聊与通话会话
      const decoded = verifyToken(token, [TOKEN_TYPES.ACCESS]);

      if (!decoded) {
        logger.warn('[Socket] 拒绝连接：令牌无效或已过期');
        return next(new Error('UNAUTHORIZED'));
      }

      // 审计 H-5：登出后的令牌不能继续留在实时通道上收私聊与通话信令。
      // 与 authMiddleware 同一 fail-mode 取向：生产无法确认即拒绝（客户端按可重试处理），
      // 非生产 fail-open 放行并记日志，避免本地没有 Redis 时整条实时链路不可用。
      const revocation = await tokenRevocation.checkRevocation(token, decoded);
      if (revocation.revoked) {
        logger.warn('[Socket] 拒绝连接：令牌已登出');
        return next(new Error('UNAUTHORIZED'));
      }
      if (!revocation.verifiable && tokenRevocation.revocationFailMode() === 'closed') {
        logger.warn('[Socket] 拒绝连接：吊销状态无法确认（fail-closed）');
        return next(new Error('AUTH_SERVICE_UNAVAILABLE'));
      }

      const userId = decoded.userId || decoded.id;
      if (!userId) {
        logger.warn('[Socket] 拒绝连接：令牌缺少用户标识');
        return next(new Error('UNAUTHORIZED'));
      }

      const user = await User.findByPk(userId);

      if (!user) {
        logger.warn(`[Socket] 拒绝连接：用户不存在 userId=${userId}`);
        return next(new Error('UNAUTHORIZED'));
      }

      socket.userId = userId;
      socket.user = user;

      next();
    } catch (error) {
      logger.error('Socket认证错误:', error);
      next(new Error('UNAUTHORIZED'));
    }
  });
  
  io.on('connection', async (socket) => {
    logger.info(`用户 ${socket.userId} 已连接`);
    
    socket.join(`user:${socket.userId}`);
    
    const device = socket.handshake.headers['user-agent'] || '';
    await updateUserOnlineStatus(socket.userId, true, socket.id, device);

    // 在线状态订阅：只有与目标存在会话关系的对端才能 watch，
    // 上线/下线时只推给订阅者（不向全站广播，避免在线枚举，延续审计 M-11 的收敛口径）
    socket.on('presence:watch', async (data) => {
      try {
        if (!allowEvent(socket)) return;
        const peerId = parseId(data && data.peerId);
        if (!peerId) return;
        if (peerId !== Number(socket.userId) && !(await hasChatRelationship(socket.userId, peerId))) {
          return;
        }
        socket.join(`presence-watch:${peerId}`);
        const online = peerId === Number(socket.userId)
          ? await isUserOnline(peerId)
          : await isPubliclyOnline(peerId);
        socket.emit('presence:update', { userId: peerId, online: !!online });
      } catch (error) {
        logger.error('presence watch 错误:', error);
      }
    });

    socket.on('presence:unwatch', (data) => {
      const peerId = parseId(data && data.peerId);
      if (peerId) socket.leave(`presence-watch:${peerId}`);
    });

    // 上线广播：按隐私开关换算为对外可见的在线状态
    isPubliclyOnline(socket.userId).then((online) => emitPresence(socket.userId, online));
    
    socket.on('private_message', async (data) => {
      try {
        if (!allowEvent(socket)) {
          return socket.emit('error', { message: '操作过于频繁，请稍后再试' });
        }

        const { toId, content, type = 0, mediaUrl, duration } = data;

        // 内容校验：拒绝空内容/超长内容/非字符串，避免脏数据与超大 payload 写入
        if (typeof content !== 'string' || !content.trim() || content.length > MAX_MESSAGE_LEN) {
          return socket.emit('error', { message: '消息内容不合法（1-' + MAX_MESSAGE_LEN + ' 字符）' });
        }
        if (mediaUrl && (typeof mediaUrl !== 'string' || mediaUrl.length > 1000)) {
          return socket.emit('error', { message: '媒体地址不合法' });
        }
        if (!toId || Number.isNaN(parseInt(toId))) {
          return socket.emit('error', { message: '接收方不合法' });
        }
        
        // 复用 chatService.sendMessage：落 MySQL xn_chat_log + 更新双端会话与未读数
        const result = await chatService.sendMessage(
          socket.userId,
          parseInt(toId),
          content,
          type,
          mediaUrl || '',
          duration || 0
        );
        
        const messageData = {
          id: result.messageId,
          fromId: socket.userId,
          toId: parseInt(toId),
          fromName: socket.user.nickname,
          fromAvatar: socket.user.avatar,
          content,
          type,
          mediaUrl: mediaUrl || '',
          duration: duration || 0,
          sendTime: result.sendTime,
          isRevoked: false,
          // 时间自动撤回的到期时间戳（秒），对端据此做本地展示倒计时
          expireAt: result.expireAt || 0
        };
        
        io.to(`user:${toId}`).emit('private_message', messageData);
        socket.emit('private_message_ack', {
          id: result.messageId,
          sendTime: result.sendTime,
          expireAt: result.expireAt || 0
        });
        
        logger.info(`私聊消息: ${socket.userId} -> ${toId}`);
      } catch (error) {
        logger.error('发送私聊消息错误:', error);
        socket.emit('error', { message: error.message || '发送消息失败' });
      }
    });
    
    socket.on('call_invite', async (data) => {
      try {
        const { toId, callType, trtcRoomId, callId, useWebRTC } = data;
        
        io.to(`user:${toId}`).emit('call_invite', {
          fromId: socket.userId,
          fromName: socket.user.nickname,
          fromAvatar: socket.user.avatar,
          callType,
          trtcRoomId: trtcRoomId || '',
          callId: callId || 0,
          useWebRTC: !!useWebRTC
        });
        
        logger.info(`通话邀请: ${socket.userId} -> ${toId} (TRTC:${!useWebRTC}, WebRTC:${!!useWebRTC})`);
      } catch (error) {
        logger.error('发送通话邀请错误:', error);
        socket.emit('error', { message: '发送通话邀请失败' });
      }
    });
    
    socket.on('call_cancel', async (data) => {
      try {
        const { toId } = data;
        
        io.to(`user:${toId}`).emit('call_cancel', {
          fromId: socket.userId
        });
      } catch (error) {
        logger.error('取消通话错误:', error);
      }
    });
    
    socket.on('call_reject', async (data) => {
      try {
        const { toId } = data;
        
        io.to(`user:${toId}`).emit('call_reject', {
          fromId: socket.userId
        });
      } catch (error) {
        logger.error('拒绝通话错误:', error);
      }
    });
    
    socket.on('call_accept', async (data) => {
      try {
        const { toId, trtcRoomId } = data;
        
        io.to(`user:${toId}`).emit('call_accept', {
          fromId: socket.userId,
          trtcRoomId
        });
      } catch (error) {
        logger.error('接听通话错误:', error);
      }
    });
    
    socket.on('call_end', async (data) => {
      try {
        const { toId, duration } = data;
        
        io.to(`user:${toId}`).emit('call_end', {
          fromId: socket.userId,
          duration
        });
      } catch (error) {
        logger.error('结束通话错误:', error);
      }
    });
    
    // ============ WebRTC 信令 ============
    socket.on('webrtc_offer', async (data) => {
      try {
        const { toId, sdp } = data;
        io.to(`user:${toId}`).emit('webrtc_offer', {
          fromId: socket.userId,
          sdp
        });
        logger.info(`WebRTC Offer: ${socket.userId} -> ${toId}`);
      } catch (error) {
        logger.error('WebRTC Offer错误:', error);
      }
    });
    
    socket.on('webrtc_answer', async (data) => {
      try {
        const { toId, sdp } = data;
        io.to(`user:${toId}`).emit('webrtc_answer', {
          fromId: socket.userId,
          sdp
        });
        logger.info(`WebRTC Answer: ${socket.userId} -> ${toId}`);
      } catch (error) {
        logger.error('WebRTC Answer错误:', error);
      }
    });
    
    socket.on('webrtc_ice_candidate', async (data) => {
      try {
        const { toId, candidate } = data;
        io.to(`user:${toId}`).emit('webrtc_ice_candidate', {
          fromId: socket.userId,
          candidate
        });
      } catch (error) {
        logger.error('WebRTC ICE错误:', error);
      }
    });
    
    socket.on('typing', async (data) => {
      try {
        // typing 是高频事件，超限直接静默丢弃（不回错误，避免客户端刷屏）
        if (!allowEvent(socket)) return;

        const { toId } = data;
        if (!toId) return;
        io.to(`user:${toId}`).emit('typing', {
          fromId: socket.userId,
          fromName: socket.user.nickname
        });
      } catch (error) {
        logger.error('发送打字状态错误:', error);
      }
    });

    // 已读回执：A 读了 B 的消息后，通知 B 把他自己发出的气泡置为已读。
    // 前端约定：发送方（读的人）传 { fromUserId: 对方id }，服务端转发时把 fromUserId 换成读的人自己。
    socket.on('message:read', async (data) => {
      try {
        const { fromUserId, destroyAt } = data || {};
        if (!fromUserId) return;
        // destroyAt 仅作接收方的 UI 倒计时提示：夹取到 (now, now+300]，非法值一律置 0。
        // 销毁事实仍由服务端 destroy_at 列 + 清理器保证，客户端传什么都改不了。
        const nowSec = Math.floor(Date.now() / 1000);
        const num = Number(destroyAt);
        const safeDestroyAt = Number.isFinite(num) && num > nowSec && num <= nowSec + 300 ? Math.floor(num) : 0;
        io.to(`user:${fromUserId}`).emit('message:read', {
          fromUserId: socket.userId,
          destroyAt: safeDestroyAt
        });
      } catch (error) {
        logger.error('转发已读回执错误:', error);
      }
    });
    
    // 审计 B-16：此前该事件不做任何归属校验，任意登录用户都能对任意 toId 发它，
    // 服务端原样转发，对方 UI 就可能把某条消息显示成「已撤回」（落库事实仍以
    // POST /api/chat/revoke 为准，属于 UI 欺骗）。现在只做「已发生的撤回」的通知：
    // 消息必须存在、由本人发出、收件人就是 toId，且数据库里 is_revoked 已置 1，
    // 否则静默丢弃；同时复用每连接事件限流。
    socket.on('revoke_message', async (data) => {
      try {
        if (!allowEvent(socket)) return;

        const toId = Number(data && data.toId);
        const messageId = Number(data && data.messageId);
        if (!Number.isInteger(toId) || toId <= 0) return;
        if (!Number.isInteger(messageId) || messageId <= 0) return;

        const message = await ChatLog.findByPk(messageId, {
          attributes: ['id', 'fromid', 'toid', 'is_revoked']
        });
        if (!message) return;
        if (Number(message.fromid) !== Number(socket.userId)) return;
        if (Number(message.toid) !== toId) return;
        if (Number(message.is_revoked) !== 1) return;

        io.to(`user:${toId}`).emit('message_revoked', {
          messageId,
          fromId: socket.userId
        });
      } catch (error) {
        logger.error('撤回消息错误:', error);
      }
    });
    
    socket.on('disconnect', async () => {
      logger.info(`用户 ${socket.userId} 已断开连接`);
      // 同一用户可能还有其它标签页/设备在线：最后一个连接断开才置离线并广播
      const room = io && io.sockets.adapter.rooms.get(`user:${socket.userId}`);
      if (room && room.size > 0) return;
      await updateUserOnlineStatus(socket.userId, false);
      emitPresence(socket.userId, false);
    });

    // P2P 信令统一校验（审计 M-10）：目标/请求 ID 必须合法，且任何转发的媒体 URL 必须指向
    // 平台自有存储；不合法一律丢弃（P2P 可回退直连，静默丢弃不产生用户可见影响）。
    const rejectP2P = (event, reason, data) => {
      logger.warn(`[P2P] 丢弃非法 ${event} from=${socket.userId} to=${data && data.toId} reason=${reason}`);
    };

    // P2P 热内容取回流：请求方 -> 拥有方 的取数请求（如头像/缩略图）
    socket.on('p2p_fetch_request', async (data) => {
      try {
        const { toId, requestId, url, type } = data || {};
        const target = p2pRelay.normalizeRelayTarget(toId, socket.userId);
        const rid = p2pRelay.normalizeRequestId(requestId);
        if (!target || !rid) return rejectP2P('p2p_fetch_request', 'target/requestId', data);
        if (!p2pRelay.isSafeMediaUrl(url)) return rejectP2P('p2p_fetch_request', 'url', data);
        io.to(`user:${target}`).emit('p2p_fetch_request', {
          fromId: socket.userId,
          requestId: rid,
          url,
          type: p2pRelay.normalizeType(type)
        });
      } catch (error) {
        logger.error('P2P取数请求错误:', error);
      }
    });

    // 拥有方 -> 请求方 的取数响应（回传经DataChannel转发的字节或回退签名URL）
    socket.on('p2p_fetch_response', async (data) => {
      try {
        const { toId, requestId, payload, fallbackUrl } = data || {};
        const target = p2pRelay.normalizeRelayTarget(toId, socket.userId);
        const rid = p2pRelay.normalizeRequestId(requestId);
        if (!target || !rid) return rejectP2P('p2p_fetch_response', 'target/requestId', data);
        if (!p2pRelay.isBoundedSignal(payload)) return rejectP2P('p2p_fetch_response', 'payload', data);
        if (fallbackUrl != null && !p2pRelay.isSafeMediaUrl(fallbackUrl)) {
          return rejectP2P('p2p_fetch_response', 'fallbackUrl', data);
        }
        io.to(`user:${target}`).emit('p2p_fetch_response', {
          fromId: socket.userId,
          requestId: rid,
          payload,
          fallbackUrl
        });
      } catch (error) {
        logger.error('P2P取数响应错误:', error);
      }
    });

    // P2P DataChannel 建连信令转发（offer/answer/ice），复用与WebRTC一致的转发模式
    socket.on('p2p_offer', async (data) => {
      try {
        const { toId, requestId, offer, url, type } = data || {};
        const target = p2pRelay.normalizeRelayTarget(toId, socket.userId);
        const rid = p2pRelay.normalizeRequestId(requestId);
        if (!target || !rid) return rejectP2P('p2p_offer', 'target/requestId', data);
        if (!p2pRelay.isBoundedSignal(offer)) return rejectP2P('p2p_offer', 'offer', data);
        if (url != null && !p2pRelay.isSafeMediaUrl(url)) return rejectP2P('p2p_offer', 'url', data);
        io.to(`user:${target}`).emit('p2p_offer', {
          fromId: socket.userId,
          requestId: rid,
          offer,
          url,
          type: p2pRelay.normalizeType(type)
        });
      } catch (error) {
        logger.error('P2P offer转发错误:', error);
      }
    });

    socket.on('p2p_answer', async (data) => {
      try {
        const { toId, requestId, answer } = data || {};
        const target = p2pRelay.normalizeRelayTarget(toId, socket.userId);
        const rid = p2pRelay.normalizeRequestId(requestId);
        if (!target || !rid) return rejectP2P('p2p_answer', 'target/requestId', data);
        if (!p2pRelay.isBoundedSignal(answer)) return rejectP2P('p2p_answer', 'answer', data);
        io.to(`user:${target}`).emit('p2p_answer', {
          fromId: socket.userId,
          requestId: rid,
          answer
        });
      } catch (error) {
        logger.error('P2P answer转发错误:', error);
      }
    });

    socket.on('p2p_ice_candidate', async (data) => {
      try {
        const { toId, requestId, candidate } = data || {};
        const target = p2pRelay.normalizeRelayTarget(toId, socket.userId);
        const rid = p2pRelay.normalizeRequestId(requestId);
        if (!target || !rid) return rejectP2P('p2p_ice_candidate', 'target/requestId', data);
        if (!p2pRelay.isBoundedSignal(candidate)) return rejectP2P('p2p_ice_candidate', 'candidate', data);
        io.to(`user:${target}`).emit('p2p_ice_candidate', {
          fromId: socket.userId,
          requestId: rid,
          candidate
        });
      } catch (error) {
        logger.error('P2P ICE转发错误:', error);
      }
    });
  });

  return io;
};

const updateUserOnlineStatus = async (userId, isOnline, socketId, device) => {
  try {
    if (isOnline) {
      await UserSession.findOneAndUpdate(
        { userId },
        { userId, socketId, device, lastActiveTime: Date.now() },
        { upsert: true, new: true }
      );
    } else {
      await UserSession.deleteOne({ userId });
    }
    logger.info(`更新用户 ${userId} 在线状态: ${isOnline}`);
  } catch (error) {
    logger.error('更新在线状态错误:', error);
  }
};

const isUserOnline = async (userId) => {
  const session = await UserSession.findOne({ userId });
  return !!session;
};

// 对外可见的在线状态：关闭「显示在线」或开启隐身/隐藏在线时一律按离线返回（C-9 / U-20）
const isPubliclyOnline = async (userId) => {
  try {
    if (!(await isUserOnline(userId))) return false;
    const prefs = await getPrivacyPrefs(userId);
    const stealth = await getStealthSettings(userId);
    if (!prefs.showOnline || stealth.stealth || stealth.hideOnline) return false;
    return true;
  } catch (e) {
    // 隐私读取失败时按离线处理，避免误把用户状态暴露出去
    return false;
  }
};

// 只推给「正在查看与该用户会话」的订阅者，不做全站广播
const emitPresence = (userId, online) => {
  if (!io) return;
  io.to(`presence-watch:${userId}`).emit('presence:update', {
    userId: Number(userId),
    online: !!online
  });
};

const sendToUser = (userId, event, data) => {
  if (io) {
    io.to(`user:${userId}`).emit(event, data);
  }
};

// 《未完成事项清单》B-4：全服推送通道。
// 此前 socket 只有 user:<id> 定向房间，没有「所有在线用户」的广播入口，
// 管理员发布公告时在线用户必须等下次刷新才看得到。这里补一个显式广播口子：
// 只在服务端主动调用（当前仅公告写接口），客户端事件名固定为 notice_created/notice_updated。
const broadcastToAll = (event, data) => {
  if (!io) return false;
  io.emit(event, data);
  return true;
};

const getIO = () => io;

module.exports = {
  initializeSocket,
  sendToUser,
  broadcastToAll,
  getIO,
  isUserOnline
};
