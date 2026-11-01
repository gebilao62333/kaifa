import { request } from '../common/common'
import { validateParams } from '../common/common'

const getChatList = async (page = 1, pageSize = 20) => {
  validateParams({ page, pageSize }, {
    page: {
      required: true,
      label: '页码',
      type: 'number',
      min: 1
    },
    pageSize: {
      required: true,
      label: '每页数量',
      type: 'number',
      min: 1,
      max: 100
    }
  })
  return request('/api/chat/list', 'GET', { page, pageSize })
}

const getMessages = async (targetUserId, page = 1, pageSize = 20) => {
  validateParams({ targetUserId, page, pageSize }, {
    targetUserId: {
      required: true,
      label: '目标用户ID',
      type: 'number',
      min: 1
    },
    page: {
      required: true,
      label: '页码',
      type: 'number',
      min: 1
    },
    pageSize: {
      required: true,
      label: '每页数量',
      type: 'number',
      min: 1,
      max: 100
    }
  })
  return request('/api/chat/messages', 'GET', { targetUserId, page, pageSize })
}

const sendMessage = async (targetUserId, content, type = 0, mediaUrl = '', duration = 0, extra = {}) => {
  validateParams({ targetUserId, content, type }, {
    targetUserId: {
      required: true,
      label: '目标用户ID',
      type: 'number',
      min: 1
    },
    content: {
      required: true,
      label: '消息内容',
      type: 'string',
      minLength: 1,
      maxLength: 2000
    },
    type: {
      required: true,
      label: '消息类型',
      type: 'number',
      min: 0,
      max: 10
    }
  })
  const payload = { targetUserId, content, type, mediaUrl, duration }
  // 媒体发送扩展：阅后即焚 / 付费查看 / 原图元数据（图片 2、视频 3 才带）
  if (extra && type >= 2 && type <= 3) {
    if (extra.burnAfterRead) payload.burnAfterRead = 1
    if (Number(extra.payPrice) > 0) payload.payPrice = Number(extra.payPrice)
    if (Number(extra.fileSize) > 0) payload.fileSize = Number(extra.fileSize)
    if (extra.mediaMeta) payload.mediaMeta = JSON.stringify(extra.mediaMeta)
  }
  return request('/api/chat/send', 'POST', payload)
}

const revokeMessage = async (messageId) => {
  validateParams({ messageId }, {
    messageId: {
      required: true,
      label: '消息ID',
      type: 'number',
      min: 1
    }
  })
  return request('/api/chat/revoke', 'POST', { messageId })
}

const markAsRead = async (targetUserId) => {
  validateParams({ targetUserId }, {
    targetUserId: {
      required: true,
      label: '目标用户ID',
      type: 'number',
      min: 1
    }
  })
  return request('/api/chat/mark-read', 'POST', { targetUserId })
}

// 阅后即焚：接收方查看完成后上报，服务端立即销毁并通知发送方「已查看」
const markBurnViewed = async (messageId) => {
  validateParams({ messageId }, {
    messageId: {
      required: true,
      label: '消息ID',
      type: 'number',
      min: 1
    }
  })
  return request('/api/chat/burn/view', 'POST', { messageId })
}

// 付费查看：扣款解锁一条图片/视频消息（走钱包余额，与礼物/私密帖同一支付体系）
const unlockPaidMessage = async (messageId) => {
  validateParams({ messageId }, {
    messageId: {
      required: true,
      label: '消息ID',
      type: 'number',
      min: 1
    }
  })
  return request('/api/chat/paid/unlock', 'POST', { messageId })
}

// 付费查看订单查询：role=paid（我付的）/ income（我赚的）/ all
const getPaidOrders = async (role = 'all', page = 1, pageSize = 20) => {
  validateParams({ page, pageSize }, {
    page: { required: true, label: '页码', type: 'number', min: 1 },
    pageSize: { required: true, label: '每页数量', type: 'number', min: 1, max: 100 }
  })
  return request('/api/chat/paid/orders', 'GET', { role, page, pageSize })
}

// 付费查看收益结算概览：累计收入 / 今日收入 / 成交笔数
const getPaidIncome = async () => {
  return request('/api/chat/paid/income', 'GET', {})
}

export default {
  getChatList,
  getMessages,
  sendMessage,
  revokeMessage,
  markAsRead,
  markBurnViewed,
  unlockPaidMessage,
  getPaidOrders,
  getPaidIncome
}