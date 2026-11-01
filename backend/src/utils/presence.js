const { UserSession } = require('../models');
const { getOnlineVisibilityForUsers } = require('./privacyPrefs');
const logger = require('./logger');

// 批量计算「对他人可见的在线状态」。
// 在线 = 存在 socket 会话（UserSession 随连接/断开维护），
// 且未关闭展示在线、未开启隐身/隐藏在线（与 socket 侧 isPubliclyOnline 口径一致）。
// 列表场景一次性批量查询，避免按用户逐个访问 MongoDB/MySQL。
const getPublicOnlineMap = async (userIds = []) => {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  const result = {};
  ids.forEach((id) => { result[id] = false; });
  if (ids.length === 0) return result;

  let sessions = [];
  try {
    sessions = (await UserSession.find({ userId: { $in: ids } })) || [];
  } catch (error) {
    logger.warn('[在线状态] 批量查询会话失败，按离线处理:', error.message);
    return result;
  }

  const onlineIds = new Set(sessions.map((session) => Number(session.userId)));
  const visibility = await getOnlineVisibilityForUsers(ids);
  ids.forEach((id) => {
    result[id] = onlineIds.has(id) && visibility[id] !== false;
  });
  return result;
};

module.exports = {
  getPublicOnlineMap
};
