// 服务端历史消息 → 聊天气泡数据的前端映射辅助。
//
// 撤回态的唯一真相来源是服务端 isRevoked 字段：如果只依赖发送时写下的本地内存状态，
// 刷新页面或重新进入会话后，已撤回消息会从历史消息接口原样复活。
export const REVOKED_PLACEHOLDER = '【消息已撤回】'

export const isRevokedMessage = (item) => !!(item && item.isRevoked)

// 覆盖原文并转成 system 气泡（与发送方撤回、对方收到 socket 通知后的渲染保持一致）
export const applyRevokedState = (message) => {
  if (!message) return message
  return {
    ...message,
    content: REVOKED_PLACEHOLDER,
    type: 'system',
    status: 'recalled'
  }
}

// 媒体消息的 content 是上传后的文件 URL（本地 /uploads/<folder>/ 或 COS *.myqcloud.com/<folder>/），
// 会话列表直接展示会暴露文件路径，这里按目录名转成占位文案。
// 只匹配我们自己的存储域名/路径，避免把用户聊天里发的普通链接（如 youtube.com/videos/...）误判成媒体消息。
const MEDIA_FOLDER_LABEL = { images: '[图片]', videos: '[视频]', audios: '[语音]' }

const mediaPreviewLabel = (text) => {
  const isLocalUpload = text.startsWith('/uploads/')
  const isCos = /^https?:\/\/[^/]*\.myqcloud\.com\//.test(text)
  // App 端相对路径已被补成绝对地址（https://域名/uploads/...），同样识别为本站媒体
  const isOriginUpload = /^https?:\/\/[^/]+\/uploads\//.test(text)
  if (!isLocalUpload && !isCos && !isOriginUpload) return null
  const m = text.match(/\/(images|videos|audios)\//)
  return m ? MEDIA_FOLDER_LABEL[m[1]] : null
}

// 会话列表最后一条消息预览：礼物/红包的 content 是结构化 JSON（与聊天气泡共用），
// 直接展示会把原始报文暴露在消息列表里，这里转成可读文案；非结构化内容原样返回。
export const formatMessagePreview = (content) => {
  if (typeof content !== 'string' || !content) return ''
  if (!content.trim().startsWith('{')) return mediaPreviewLabel(content.trim()) || content
  let parsed
  try {
    parsed = JSON.parse(content)
  } catch {
    return content
  }
  if (!parsed || typeof parsed !== 'object') return content
  if (parsed.kind === 'gift') {
    const name = parsed.name || '礼物'
    const count = Number(parsed.count) || 1
    return count > 1 ? `[礼物] ${name} x${count}` : `[礼物] ${name}`
  }
  if (parsed.kind === 'redpacket') {
    return `[红包] ${parsed.message || '恭喜发财，大吉大利'}`
  }
  return content
}

// 时间自动撤回：服务端在消息上写 expireAt（到期绝对时间戳，秒；0=不自动撤回）。
// 到期判定放在这里，便于「读接口兜底」与「本地展示倒计时」共用一个口径。
export const isChatMessageExpired = (expireAt, nowMs = Date.now()) => {
  const at = Number(expireAt) || 0
  return at > 0 && at * 1000 <= nowMs
}
