export const TIMERS = {
  BANNER_AUTO_PLAY: 3000,
  DEBOUNCE_DELAY: 300,
  THROTTLE_DELAY: 300,
  TOAST_DURATION: 2000,
  MODAL_CLOSE_DELAY: 300,
  HEARTBEAT_INTERVAL: 30000,
  RECONNECT_DELAY: 1000,
  MAX_RECONNECT_DELAY: 5000
}

export const STORAGE_KEYS = {
  TOKEN: 'token',
  // 审计 B-6：refresh token 供 common.js 401 静默续期消费（登录响应落盘、登出/失效时清理）
  REFRESH_TOKEN: 'refreshToken',
  // 持久化插件的基准 key；插件会为每个 store 生成 `pinia-app-state-<storeId>`
  PINIA_STATE: 'pinia-app-state',
  PINIA_STORE_PREFIX: 'pinia-app-state-',
  // 历史遗留的本地用户信息 key（部分旧页面读写），登出时需要一并清理
  LEGACY_USER_INFO: 'userInfo'
}

// 默认头像 SVG Data URI，防止空 src 导致浏览器加载当前页为图片
// 人形图案在 100x100 画布内整体上移居中：头顶留白 12、底部留白 10（原图案下沿超出画布被裁掉）
export const DEFAULT_AVATAR = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<rect fill="#e8e8e8" width="100" height="100" rx="12"/>' +
  '<circle fill="#c0c0c0" cx="50" cy="30" r="18"/>' +
  '<ellipse fill="#c0c0c0" cx="50" cy="68" rx="28" ry="22"/>' +
  '</svg>'
)

// 「交友口号」标签唯一真源：EditProfile 个人资料编辑页的可选池，
// 交友页（ChatUsers）分类标签直接引用，新增/改名只需改这里
export const SLOGAN_TAGS = ['真诚交友', '有趣的灵魂', '一起上分', '干饭搭子', '话痨上线', '慢热但靠谱', '周末去哪玩', '夜猫子出没', '随缘遇见']

// 「兴趣爱好」「擅长游戏」默认候选：EditProfile 资料编辑页与发布动态话题池共用，避免两处写死不同步
export const HOBBY_TAGS = ['游戏', '音乐', '电影', '美食', '旅行', '运动', '阅读', '摄影', '绘画']
export const GAME_TAGS = ['王者荣耀', '和平精英', '英雄联盟', '绝地求生', '守望先锋', 'DOTA2', '我的世界', '原神']

// 「选择游戏」图标：后台服务分类只维护名称，C 端按名称映射内置图标；
// 后台新增的未收录名称按顺序轮换图标池，保证新增服务也有图标可显示
export const GAME_ICON_BY_NAME = {
  王者荣耀: 'gamepad',
  和平精英: 'crosshair',
  英雄联盟: 'swords',
  永劫无间: 'sword',
  原神: 'sparkles',
  云顶之弈: 'chess',
  穿越火线: 'crosshair',
  CS2: 'target',
  狼人杀: 'wolf',
  剧本杀: 'theater',
  棋牌: 'mahjong',
  桌游: 'dice',
  密室逃脱: 'lock',
  真人CS: 'medal',
  看电影: 'camera'
}

export const GAME_ICON_POOL = ['gamepad', 'crown', 'crosshair', 'swords', 'sparkles', 'trophy', 'target', 'chess']

export const resolveGameIcon = (name, index = 0) => GAME_ICON_BY_NAME[name] || GAME_ICON_POOL[index % GAME_ICON_POOL.length]

// 无需登录即可访问的路由名称列表（显式 meta.requiresAuth 的路由不受此表影响）
export const PUBLIC_ROUTE_NAMES = ['Login', 'Home', 'Search', 'Square', 'PostDetail', 'Preferred', 'Mine', 'Friend', 'NotFound']

// 无需登录即可访问的路由路径前缀（精确匹配或按 '/' 分段匹配）
export const PUBLIC_ROUTE_PATHS = ['/', '/login', '/home', '/search', '/square', '/friend']

// 公开路径匹配：精确相等或按 '/' 分段边界匹配，
// 避免 '/loginXXX' 这类路径被误判为公开路径（裸 '/' 仅精确匹配根路径）
export const isPublicPath = (path) => {
  if (!path || typeof path !== 'string') return false
  return PUBLIC_ROUTE_PATHS.some((prefix) => {
    if (prefix === '/') return path === '/'
    return path === prefix || path.startsWith(prefix + '/')
  })
}
