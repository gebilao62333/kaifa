const { chatService, mediaPayService } = require('../services');
const response = require('../utils/response');
const logger = require('../utils/logger');

const getChatList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20 } = req.query;
    const result = await chatService.getChatList(req.userId, parseInt(page), parseInt(pageSize));
    response.success(res, result);
  } catch (error) {
    logger.error('获取聊天列表错误:', error);
    response.error(res, error.message);
  }
};

const getMessages = async (req, res) => {
  try {
    const { targetUserId, page = 1, pageSize = 20 } = req.query;
    
    if (!targetUserId) {
      return response.badRequest(res, '目标用户ID不能为空');
    }
    
    const result = await chatService.getChatMessages(
      req.userId,
      parseInt(targetUserId),
      parseInt(page),
      parseInt(pageSize)
    );
    response.success(res, result);
  } catch (error) {
    logger.error('获取聊天消息错误:', error);
    response.error(res, error.message);
  }
};

const sendMessage = async (req, res) => {
  try {
    const { targetUserId, content, type = 0, mediaUrl, duration } = req.body;
    
    if (!targetUserId || !content) {
      return response.badRequest(res, '接收者ID和内容不能为空');
    }

    // OBS-01：禁止自聊（会凭空产生会话、污染未读与消息列表）
    if (parseInt(targetUserId) === Number(req.userId)) {
      return response.badRequest(res, '不能给自己发送消息');
    }
    
    // 媒体扩展参数只在真正传了才追加：保持非媒体消息的调用形态不变（六参）
    const extra = {};
    ['burnAfterRead', 'payPrice', 'fileSize', 'mediaMeta'].forEach((key) => {
      if (req.body[key] !== undefined) extra[key] = req.body[key];
    });
    const args = [
      req.userId,
      parseInt(targetUserId),
      content,
      parseInt(type),
      mediaUrl,
      duration ? parseInt(duration) : undefined
    ];
    if (Object.keys(extra).length > 0) args.push(extra);
    const result = await chatService.sendMessage(...args);

    // 实时下发给接收方：此前文字消息只走 HTTP 落库，接收方必须刷新会话才看得到
    try {
      const { sendToUser } = require('../socket');
      // 付费内容不下发原文与媒体地址：socket 是实时通道，塞 URL 等于绕开付费解锁
      const isPaid = Number(result.payPrice) > 0;
      sendToUser(parseInt(targetUserId), 'private_message', {
          id: result.messageId,
          fromId: req.userId,
          toId: parseInt(targetUserId),
          fromName: (req.user && req.user.nickname) || '',
          fromAvatar: (req.user && req.user.avatar) || '',
          content: isPaid ? '' : content,
          type: parseInt(type) || 0,
          mediaUrl: isPaid ? '' : (mediaUrl || ''),
          duration: duration ? parseInt(duration) : 0,
          sendTime: result.sendTime,
          isRevoked: false,
          // 阅后即焚 / 付费查看：接收方据此渲染「点击查看一次」或「付费解锁」遮罩
          burnAfterRead: result.burnAfterRead === true,
          payPrice: Number(result.payPrice) || 0,
          fileSize: Number(req.body.fileSize) || 0
      });
    } catch (e) {
      logger.error('私聊消息实时推送失败:', e.message);
    }

    response.success(res, result, '发送成功');
  } catch (error) {
    logger.error('发送消息错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const revokeMessage = async (req, res) => {
  try {
    const { messageId } = req.body;
    
    if (!messageId) {
      return response.badRequest(res, '消息ID不能为空');
    }
    
    await chatService.revokeMessage(req.userId, parseInt(messageId));
    response.success(res, {}, '撤回成功');
  } catch (error) {
    logger.error('撤回消息错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const markAsRead = async (req, res) => {
  try {
    const { targetUserId } = req.body;

    if (!targetUserId) {
      return response.badRequest(res, '目标用户ID不能为空');
    }

    const result = await chatService.markAsRead(req.userId, parseInt(targetUserId));
    // destroyAt：读取方据此调度本地消失；发送方经 socket message:read 拿到同值
    response.success(res, { destroyAt: (result && result.destroyAt) || 0 }, '已读');
  } catch (error) {
    logger.error('标记已读错误:', error);
    response.error(res, error.message);
  }
};

/**
 * 阅后即焚：接收方「查看完成」上报。
 * 服务端销毁内容后，用 socket 把「已查看」回传给发送方（发送方气泡显示已查看标记）。
 */
const markBurnViewed = async (req, res) => {
  try {
    const { messageId } = req.body;
    const result = await chatService.markBurnViewed(req.userId, parseInt(messageId));

    try {
      const { sendToUser } = require('../socket');
      sendToUser(result.fromId, 'media_burn_viewed', {
        messageId: result.messageId,
        toId: result.toId,
        type: result.type,
        viewedAt: result.viewedAt
      });
    } catch (e) {
      logger.error('阅后即焚已查看通知失败:', e.message);
    }

    response.success(res, { messageId: result.messageId, viewedAt: result.viewedAt }, '已销毁');
  } catch (error) {
    logger.error('阅后即焚标记已查看错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

/**
 * 付费查看：扣款解锁一条图片/视频消息，并生成交易记录 + 发送方收益。
 */
const unlockPaidMessage = async (req, res) => {
  try {
    const { messageId } = req.body;
    const result = await mediaPayService.unlockMediaMessage(req.userId, parseInt(messageId));

    // 通知发送方：内容已被解锁（收益入账）
    try {
      const { ChatLog } = require('../models');
      const message = await ChatLog.findByPk(result.messageId, { attributes: ['id', 'fromid'] });
      if (message) {
        const { sendToUser } = require('../socket');
        sendToUser(Number(message.fromid), 'media_unlocked', {
          messageId: result.messageId,
          orderNo: result.orderNo,
          price: result.price,
          income: result.income,
          payTime: result.payTime
        });
      }
    } catch (e) {
      logger.error('付费解锁通知发送方失败:', e.message);
    }

    response.success(res, result, '解锁成功');
  } catch (error) {
    logger.error('付费解锁错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const getPaidOrders = async (req, res) => {
  try {
    const { role = 'all', page = 1, pageSize = 20 } = req.query;
    const result = await mediaPayService.getMediaOrders(req.userId, {
      role,
      page: parseInt(page),
      pageSize: parseInt(pageSize)
    });
    response.success(res, result);
  } catch (error) {
    logger.error('查询付费查看订单错误:', error);
    response.error(res, error.message);
  }
};

const getPaidIncome = async (req, res) => {
  try {
    const result = await mediaPayService.getMediaIncomeSummary(req.userId);
    response.success(res, result);
  } catch (error) {
    logger.error('查询付费查看收益错误:', error);
    response.error(res, error.message);
  }
};

module.exports = {
  getChatList,
  getMessages,
  sendMessage,
  revokeMessage,
  markAsRead,
  markBurnViewed,
  unlockPaidMessage,
  getPaidOrders,
  getPaidIncome
};
