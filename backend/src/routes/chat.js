const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chat');
const { authMiddleware, validate, validateQuery, LIMITS } = require('../middlewares');
const blockCheck = require('../middlewares/blockCheck');

// 《未完成事项清单》B-13：聊天写接口统一入参校验（此前只靠控制器零散判空）
const sendMessageSchema = {
  required: ['targetUserId', 'content'],
  fields: {
    targetUserId: { type: 'integer', min: 1, max: LIMITS.ID_MAX },
    content: { type: 'string', minLength: 1, maxLength: 2000 },
    type: { type: 'integer', min: 0, max: 10 },
    mediaUrl: { type: 'string', maxLength: 512 },
    duration: { type: 'integer', min: 0, max: 3600 },
    // 媒体发送扩展：阅后即焚 / 付费查看 / 原图元数据。
    // 语义合法性（仅图片视频可用、两者互斥、价格区间）由 chatService.normalizeMediaExtra 收口。
    burnAfterRead: { type: 'integer', min: 0, max: 1 },
    payPrice: { type: 'number', min: 0, max: LIMITS.MONEY_MAX },
    fileSize: { type: 'integer', min: 0, max: LIMITS.ID_MAX },
    mediaMeta: { type: 'string', maxLength: 255 }
  }
};
const revokeMessageSchema = {
  required: ['messageId'],
  fields: { messageId: { type: 'integer', min: 1, max: LIMITS.ID_MAX } }
};
const markReadSchema = {
  required: ['targetUserId'],
  fields: { targetUserId: { type: 'integer', min: 1, max: LIMITS.ID_MAX } }
};
const messageIdSchema = {
  required: ['messageId'],
  fields: { messageId: { type: 'integer', min: 1, max: LIMITS.ID_MAX } }
};
const paidOrdersQuerySchema = {
  fields: {
    role: { type: 'string', enum: ['all', 'paid', 'income'] },
    page: { type: 'integer', min: 1, max: 100000 },
    pageSize: { type: 'integer', min: 1, max: 100 }
  }
};

router.get('/list', authMiddleware, chatController.getChatList);
router.get('/messages', authMiddleware, chatController.getMessages);
router.post('/send', authMiddleware, validate(sendMessageSchema), blockCheck, chatController.sendMessage);
router.post('/revoke', authMiddleware, validate(revokeMessageSchema), chatController.revokeMessage);
router.post('/mark-read', authMiddleware, validate(markReadSchema), chatController.markAsRead);

// 阅后即焚：接收方查看完成后上报，服务端立即销毁并通知发送方「已查看」
router.post('/burn/view', authMiddleware, validate(messageIdSchema), chatController.markBurnViewed);

// 付费查看：解锁内容（走钱包余额扣款）、订单查询、发送方收益结算概览
router.post('/paid/unlock', authMiddleware, validate(messageIdSchema), chatController.unlockPaidMessage);
router.get('/paid/orders', authMiddleware, validateQuery(paidOrdersQuerySchema), chatController.getPaidOrders);
router.get('/paid/income', authMiddleware, chatController.getPaidIncome);

module.exports = router;
