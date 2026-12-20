const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { User, GameOrder, Withdraw, GiftLog, Post, VipPackage, RechargePackage, Banner, SplashScreen, CompanionProfile, Game, OrderChong, Report, Admin, AdminRole, WalletLog } = require('../models');
const { signToken, verifyToken, TOKEN_TYPES } = require('../config/jwt');
const config = require('../config');
const response = require('../utils/response');
const adminLoginGuard = require('../services/adminLoginGuard');
const tokenRevocation = require('../services/tokenRevocation');
// 《未完成事项清单》B-2：后台实名审核 + 实名经验发放
const realNameService = require('../services/realNameService');
// 《未完成事项清单》B-3/B-4：平台公告落库 + 全服实时推送
const noticeService = require('../services/noticeService');
const { resolvePermissions } = require('../utils/permissions');
const { safeEqual } = require('../utils/secureCompare');
const { Op, fn, col, literal } = require('sequelize');
const { affectedCount } = require('../utils/sql');
const logger = require('../utils/logger');
// 《未完成事项清单》B-10：卡密密码静态加密（与实名 PII 同一套 pii 工具）
const pii = require('../utils/pii');
// 《未完成事项清单》B-7：手机号加密 + 盲索引（搜索/回显/写入统一走工具）
const { mobileFields, buildMobileWhere, decryptMobile } = require('../utils/mobile');
// 红包记录管理（列表/详情/删除）复用用户端同一套红包业务约束
const giftService = require('../services/giftService');

// 环境变量应急管理员账号：**不设任何默认口令**，必须同时满足
//   1) ADMIN_EMERGENCY_LOGIN=true
//   2) ADMIN_USERNAME / ADMIN_PASSWORD 均已显式配置
// 才会在数据库账号校验不通过时生效，用于首次部署时引导出第一个管理员。
// 历史版本曾默认 admin/admin123，构成任意人可登录的超级管理员后门，已移除。
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

// 审计 B-5：管理端此前只下发短时效 ADMIN access（默认 12h），refresh 令牌要么没签发、
// 要么签发了也没有消费入口，到期只能重新登录。这里统一签发 access+refresh，
// refresh 由 POST /api/admin/refresh-token 消费（轮换：换新时作废旧 refresh）。
const issueAdminTokens = (payload) => {
  const accessToken = signToken(payload, config.jwt.adminExpiresIn, TOKEN_TYPES.ADMIN);
  const refreshToken = signToken(payload, config.jwt.refreshExpiresIn || '30d', TOKEN_TYPES.ADMIN_REFRESH);
  return { accessToken, refreshToken };
};

// 数据库错误统一响应：不再静默降级，显式报错
function dbErrorResponse(res, operation, dbError) {
  logger.error(`[DB_CRITICAL] ${operation} 失败:`, dbError.message);
  return response.dbError(res, operation, dbError.message);
}

// 规范后台登录入口（POST /api/admin/login）；/api/admin-manage/login 是兼容别名（已标 deprecated）。
const adminLogin = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return response.badRequest(res, '用户名和密码不能为空');
    }

    // 审计 H-3：账号维度的失败锁定（IP 限流见 routes/admin.js 的 adminLoginLimiter）。
    // 只数「口令错」这类失败，缺参数的 400 不计，避免任何人用空请求锁死他人账号。
    const lock = await adminLoginGuard.getLoginLockState(username);
    if (!lock.verifiable) {
      logger.error('[adminLogin] Redis 不可用，无法确认该账号的失败锁定状态，保守拒绝登录');
      return response.serviceUnavailable(res, '登录校验服务暂不可用，请稍后重试');
    }
    if (lock.locked) {
      return response.tooManyRequests(
        res,
        `登录失败次数过多，请 ${Math.ceil(lock.retryAfterSec / 60)} 分钟后再试`,
        { retryAfterSec: lock.retryAfterSec }
      );
    }

    // 优先走数据库账号校验（支持角色权限体系）
    try {
      const admin = await Admin.findOne({ where: { username } });
      if (admin && admin.status === 1) {
        const valid = await bcrypt.compare(password, admin.password);
        if (valid) {
          // 合并角色权限：角色权限 ∪ 账号自身权限
          let role = null;
          if (admin.role_id) {
            role = await AdminRole.findByPk(admin.role_id);
          }
          const permissions = resolvePermissions(admin.permissions, role);
          // 审计 M-2：adminScope 标明 id 指向 Admin 账号（adminAuth 据此回读实时主体），
          // 时效改用专用 adminExpiresIn（不再硬编码 7d）
          const { accessToken, refreshToken } = issueAdminTokens({
            id: admin.id,
            username: admin.username,
            role: 'admin',
            adminScope: 'account',
            role_id: admin.role_id,
            roleId: admin.role_id,
            permissions
          });

          await adminLoginGuard.clearLoginFailures(username);
          return response.success(res, {
            token: accessToken,
            refreshToken,
            expiresIn: config.jwt.adminExpiresIn,
            user: {
              id: admin.id,
              username: admin.username,
              nickname: admin.nickname || admin.username,
              role: 'admin',
              role_id: admin.role_id,
              permissions,
              avatar: admin.avatar || ''
            }
          }, '登录成功');
        }
      }

      // 角色账号校验：角色也可配置独立登录账号密码（登录后权限即该角色权限）
      if (!admin) {
        const role = await AdminRole.findOne({ where: { username } });
        if (role && role.status === 1 && role.password) {
          const valid = await bcrypt.compare(password, role.password);
          if (valid) {
            const permissions = resolvePermissions(role.permissions, role);
            const { accessToken, refreshToken } = issueAdminTokens({
              id: role.id,
              username: role.username,
              role: 'admin',
              adminScope: 'role',
              role_id: role.id,
              roleId: role.id,
              permissions
            });

            await adminLoginGuard.clearLoginFailures(username);
            return response.success(res, {
              token: accessToken,
              refreshToken,
              expiresIn: config.jwt.adminExpiresIn,
              user: {
                id: role.id,
                username: role.username,
                nickname: role.name || role.username,
                role: 'admin',
                role_id: role.id,
                permissions,
                avatar: ''
              }
            }, '登录成功');
          }
        }
      }
    } catch (dbError) {
      logger.warn('[adminLogin] 数据库账号校验不可用，回退环境变量:', dbError.message);
    }

    // 环境变量应急通道：必须显式开启 ADMIN_EMERGENCY_LOGIN=true 且配置了账号密码，
    // 用于首次部署引导出第一个管理员；未开启时一律返回 401，杜绝默认口令后门。
    if (
      !config.admin.emergencyLogin ||
      !ADMIN_USERNAME ||
      !ADMIN_PASSWORD ||
      !safeEqual(username, ADMIN_USERNAME) ||
      !safeEqual(password, ADMIN_PASSWORD)
    ) {
      // 口令错误、账号不存在、账号被禁用都汇到这一条 401（文案统一，不泄露账号是否存在），
      // 也都在这里计一次失败——计数覆盖「不存在的用户名」才能让锁定行为对枚举方保持一致。
      await adminLoginGuard.recordLoginFailure(username);
      return response.unauthorized(res, '用户名或密码错误');
    }

    logger.warn('[adminLogin] ⚠️ 使用环境变量应急登录 —— 请尽快在后台创建正式管理员并关闭 ADMIN_EMERGENCY_LOGIN');
    const token = signToken({
      id: 0,
      username: ADMIN_USERNAME,
      role: 'admin',
      adminScope: 'emergency',
      role_id: 0,
      roleId: 0,
      permissions: ['all']
    }, config.jwt.adminExpiresIn, TOKEN_TYPES.ADMIN);

    await adminLoginGuard.clearLoginFailures(username);
    return response.success(res, {
      token,
      user: {
        id: 0,
        username: ADMIN_USERNAME,
        role: 'admin',
        role_id: 0,
        permissions: ['all'],
        avatar: ''
      }
    }, '登录成功');
  } catch (error) {
    logger.error('管理员登录错误:', error);
    response.error(res, error.message);
  }
};

// 审计 B-5：管理端 refresh 令牌的服务端消费入口。此前 admin_refresh_token 只在
// /api/admin-manage/login 里签发，前端登录走的是 /api/admin/login（不下发 refresh），
// 全站也没有任何兑换入口，令牌到期只能重新登录。这里补齐：
//   1) 只认 admin_refresh 用途（adminAuth 的 ADMIN 白名单不会误接受它）；
//   2) 先查吊销（与 H-5 同一口径，Redis 不可确认时生产 fail-closed 503）；
//   3) 回读实时主体（Admin / AdminRole），禁用或删除即拒绝，权限当场重算；
//   4) 轮换 refresh：签发新对之后把旧 refresh 拉黑，避免同一枚 refresh 长期复用。
const refreshAdminToken = async (req, res) => {
  try {
    const refreshTokenStr = (req.body || {}).refreshToken;
    if (!refreshTokenStr) {
      return response.badRequest(res, 'refresh token不能为空');
    }

    const decoded = verifyToken(refreshTokenStr, [TOKEN_TYPES.ADMIN_REFRESH]);
    if (!decoded) {
      return response.unauthorized(res, '登录状态已失效，请重新登录');
    }

    const revocation = await tokenRevocation.checkRevocation(refreshTokenStr, decoded);
    if (!revocation.verifiable && tokenRevocation.revocationFailMode() === 'closed') {
      return response.serviceUnavailable(res, '认证服务暂时不可用，请稍后重试');
    }
    if (revocation.revoked) {
      return response.unauthorized(res, '登录状态已失效，请重新登录');
    }

    let subject = null;
    let permissions = [];
    let user = null;

    if (decoded.adminScope === 'account') {
      subject = await Admin.findByPk(decoded.id);
      if (!subject || subject.status !== 1) {
        return response.unauthorized(res, '账号已失效，请重新登录');
      }
      const role = subject.role_id ? await AdminRole.findByPk(subject.role_id) : null;
      permissions = resolvePermissions(subject.permissions, role);
      user = {
        id: subject.id,
        username: subject.username,
        nickname: subject.nickname || subject.username,
        role: 'admin',
        role_id: subject.role_id,
        permissions,
        avatar: subject.avatar || ''
      };
    } else if (decoded.adminScope === 'role') {
      subject = await AdminRole.findByPk(decoded.id);
      if (!subject || subject.status !== 1) {
        return response.unauthorized(res, '账号已失效，请重新登录');
      }
      permissions = resolvePermissions(subject.permissions, subject);
      user = {
        id: subject.id,
        username: subject.username,
        nickname: subject.name || subject.username,
        role: 'admin',
        role_id: subject.id,
        permissions,
        avatar: ''
      };
    } else {
      // legacy（无 adminScope 的旧令牌）与 emergency（无数据库主体、不可吊销）一律强制重登
      return response.unauthorized(res, '登录状态已过期，请重新登录');
    }

    const { accessToken, refreshToken } = issueAdminTokens({
      id: user.id,
      username: user.username,
      role: 'admin',
      adminScope: decoded.adminScope,
      role_id: user.role_id,
      roleId: user.role_id,
      permissions
    });

    // 轮换失败取向与登出保持一致：生产无法确认旧 refresh 已作废时，不签发新令牌。
    const revoked = await tokenRevocation.revokeToken(refreshTokenStr);
    if (!revoked.verifiable && tokenRevocation.revocationFailMode() === 'closed') {
      return response.serviceUnavailable(res, '认证服务暂时不可用，请稍后重试');
    }

    return response.success(res, {
      token: accessToken,
      refreshToken,
      expiresIn: config.jwt.adminExpiresIn,
      user
    }, '刷新成功');
  } catch (error) {
    logger.error('刷新管理员令牌错误:', error);
    return response.error(res, '刷新token失败');
  }
};

const getUserList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, nickname, phone, status } = req.query;
    const offset = (page - 1) * pageSize;
    
    const where = {};
    if (nickname) where.nickname = { [Op.like]: `%${nickname}%` };
    // B-7：手机号已加密，无法做 LIKE 模糊搜索；按盲索引精确匹配（运营需输入完整号码）。
    // 空白输入不当作过滤条件，避免把列表意外筛成空集。
    if (phone) {
      const mobileWhere = buildMobileWhere(phone);
      if (mobileWhere.mobile_hash !== '__invalid_mobile__') Object.assign(where, mobileWhere);
    }
    if (status !== undefined) where.status = parseInt(status);
    
    const result = await User.findAndCountAll({
      where,
      offset,
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    });
    
    const users = result.rows || [];
    const total = result.count || 0;
    
    const mapped = users.map(user => ({
      userId: user.id,
      nickname: user.nickname,
      username: user.username || '',
      avatar: user.avatar || '',
      phone: user.phone || decryptMobile(user.mobile) || '',
      gender: user.gender || user.sex || 0,
      sex: user.sex || 0,
      city: user.city || '',
      dec: user.dec || '',
      status: user.status || 0,
      vip: user.vip || 0,
      vipExpireTime: user.vip_expire_time || 0,
      money: user.money || 0,
      giftMoney: user.gift_money || 0,
      email: user.email || '',
      fansNum: user.fans_num || 0,
      lastLoginTime: user.last_login_time || 0,
      createTime: user.create_time
    }));
    
    response.success(res, {
      list: mapped,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total,
        totalPages: Math.ceil(total / pageSize)
      }
    });
  } catch (error) {
    logger.error('获取用户列表错误:', error);
    return dbErrorResponse(res, '获取用户列表', error);
  }
};

const getUserDetail = async (req, res) => {
  try {
    const { id } = req.params;
    
    const user = await User.findByPk(id);
    
    if (!user) {
      return response.notFound(res, '用户不存在');
    }
    
    let companionService = null
    try {
      const profile = await CompanionProfile.findOne({
        where: { user_id: user.id },
        order: [['update_time', 'DESC'], ['id', 'DESC']]
      })
      if (profile) {
        companionService = {
          status: profile.status,
          price: Number(profile.price),
          tags: profile.tags || '',
          voiceIntro: profile.voice_intro || '',
          orderNum: profile.order_num || 0,
          star: Number(profile.star) || 5.00
        }
      }
    } catch (e) {
      logger.warn('查询搭子信息失败:', e.message)
    }
    
    response.success(res, {
      userId: user.id,
      nickname: user.nickname,
      username: user.username || '',
      avatar: user.avatar || '',
      phone: user.phone || decryptMobile(user.mobile) || '',
      email: user.email || '',
      status: user.status,
      vip: user.vip,
      vipExpireTime: user.vip_expire_time || 0,
      money: user.money,
      giftMoney: user.gift_money,
      fansNum: user.fans_num,
      followNum: user.follow_num || 0,
      dec: user.dec,
      sex: user.sex,
      city: user.city,
      lastLoginTime: user.last_login_time || 0,
      createTime: user.create_time,
      companionService
    });
  } catch (error) {
    logger.error('获取用户详情错误:', error);
    response.error(res, error.message);
  }
};

const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { nickname, phone, sex, city, status, vip, vipExpireTime, money, giftMoney, dec, username, email } = req.body;

    const user = await User.findByPk(id);
    if (!user) {
      return response.notFound(res, '用户不存在');
    }

    const updateData = {};
    if (nickname !== undefined) updateData.nickname = nickname;
    if (username !== undefined) updateData.username = username;
    if (phone !== undefined) Object.assign(updateData, mobileFields(phone));
    if (email !== undefined) updateData.email = email;
    if (sex !== undefined) updateData.sex = parseInt(sex);
    if (city !== undefined) updateData.city = city;
    if (status !== undefined) updateData.status = parseInt(status);
    // 用户体系二元化：VIP 只有「是/否 + 到期时间」，不再有多级 vip_lv
    if (vip !== undefined) updateData.vip = parseInt(vip) ? 1 : 0;
    if (vipExpireTime !== undefined) updateData.vip_expire_time = parseInt(vipExpireTime) || 0;
    if (money !== undefined) updateData.money = parseFloat(money);
    if (giftMoney !== undefined) updateData.gift_money = parseFloat(giftMoney);
    if (dec !== undefined) updateData.dec = dec;
    
    await user.update(updateData);
    response.success(res, {}, '更新成功');
  } catch (error) {
    logger.error('更新用户信息错误:', error);
    response.error(res, `更新用户失败: ${error.message}`);
  }
};

const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    const user = await User.findByPk(id);
    if (!user) {
      return response.notFound(res, '用户不存在');
    }
    
    const newStatus = parseInt(status);
    await user.update({ status: newStatus });

    // 审计 H-5：封号后顺带作废该用户的全部会话。这里是尽力而为——用户端鉴权每个请求都回查
    // xn_user.status，封号本身已经生效（403），所以吊销失败不该把封号操作阻塞掉，只记警告。
    if (newStatus !== 1) {
      const revoked = await tokenRevocation.revokeAllUserTokens(user.id);
      if (!revoked.ok) {
        logger.warn(`[updateUserStatus] 用户 ${user.id} 会话吊销未完成: ${revoked.reason}`);
      }
    }

    response.success(res, { status: newStatus }, '状态更新成功');
  } catch (error) {
    logger.error('更新用户状态错误:', error);
    response.error(res, `更新用户状态失败: ${error.message}`);
  }
};

const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    
    const user = await User.findByPk(id);
    if (!user) {
      return response.notFound(res, '用户不存在');
    }
    
    await user.destroy();
    response.success(res, null, '删除成功');
  } catch (error) {
    logger.error('删除用户错误:', error);
    response.error(res, `删除用户失败: ${error.message}`);
  }
};

const createUser = async (req, res) => {
  try {
    const { nickname, phone, sex, city, vip, vipExpireTime, money, giftMoney, dec, username, email } = req.body;

    const newUser = await User.create({
      nickname: nickname || '新用户',
      username: username || '',
      ...mobileFields(phone),
      email: email || '',
      sex: parseInt(sex) || 0,
      city: city || '',
      vip: parseInt(vip) ? 1 : 0,
      vip_expire_time: parseInt(vipExpireTime) || 0,
      money: parseFloat(money) || 0,
      gift_money: parseFloat(giftMoney) || 0,
      dec: dec || ''
    });
    
    response.success(res, {
      userId: newUser.id,
      nickname: newUser.nickname,
      username: newUser.username || '',
      avatar: newUser.avatar || '',
      phone: newUser.phone || decryptMobile(newUser.mobile) || '',
      email: newUser.email || '',
      sex: newUser.sex || 0,
      city: newUser.city || '',
      dec: newUser.dec || '',
      status: newUser.status || 0,
      vip: newUser.vip || 0,
      vipExpireTime: newUser.vip_expire_time || 0,
      money: newUser.money || 0,
      giftMoney: newUser.gift_money || 0,
      fansNum: newUser.fans_num || 0,
      createTime: newUser.create_time
    }, '用户创建成功');
  } catch (error) {
    logger.error('创建用户错误:', error);
    response.error(res, `创建用户失败: ${error.message}`);
  }
};

const getOrderList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, orderNo, userId, status } = req.query;
    const offset = (page - 1) * pageSize;
    
    const where = {};
    if (orderNo) where.order_no = { [Op.like]: `%${orderNo}%` };
    if (userId) where.user_id = parseInt(userId);
    if (status !== undefined && status !== '') where.status = status;
    
    const result = await GameOrder.findAndCountAll({
      where,
      offset,
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    });
    
    let orders = result.rows || [];
    const total = result.count || 0;
    
    // 手动查询用户信息
    const userIds = new Set();
    orders.forEach(o => { userIds.add(o.user_id); userIds.add(o.target_user_id); });
    if (userIds.size > 0) {
      const users = await User.findAll({ where: { id: { [Op.in]: [...userIds] } }, attributes: ['id', 'nickname'] });
      const userMap = {};
      users.forEach(u => { userMap[u.id] = u.nickname; });
      orders = orders.map(o => {
        o.dataValues = o.dataValues || o;
        o.dataValues.buyerName = userMap[o.user_id] || '';
        o.dataValues.sellerName = userMap[o.target_user_id] || '';
        return o;
      });
    }
    
    const typeMap = { 0: '线上服务', 1: '线下服务', 2: '预约服务' };
    
    const mapped = orders.map(order => ({
      orderId: order.id,
      orderNo: order.order_no,
      userId: order.user_id,
      buyerName: order.buyerName || (order.dataValues?.buyerName || ''),
      targetId: order.target_user_id,
      sellerName: order.sellerName || (order.dataValues?.sellerName || ''),
      gameName: order.game_name || '未知游戏',
      type: order.type !== undefined ? order.type : 0,
      typeText: typeMap[order.type] || '线上服务',
      price: Number(order.price || 0),
      totalPrice: Number(order.total_price || order.price || 0),
      num: order.num || 1,
      status: order.status,
      createTime: order.create_time,
      endTime: order.end_time
    }));
    
    response.success(res, {
      list: mapped,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total,
        totalPages: Math.ceil(total / pageSize)
      }
    });
  } catch (error) {
    logger.error('获取订单列表错误:', error);
    return dbErrorResponse(res, '获取订单列表', error);
  }
};

const getOrderDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const order = await GameOrder.findByPk(id, {
      include: [
        { model: User, as: 'buyer', attributes: ['id', 'nickname', 'avatar'] },
        { model: User, as: 'seller', attributes: ['id', 'nickname', 'avatar'] }
      ]
    });
    
    if (!order) {
      return response.notFound(res, '订单不存在');
    }
    
    const typeMap = { 0: '线上服务', 1: '线下服务', 2: '预约服务' };
    
    response.success(res, {
      orderId: order.id,
      orderNo: order.order_no,
      userId: order.user_id,
      buyerName: order.buyer?.nickname || '',
      buyerAvatar: order.buyer?.avatar || '',
      targetId: order.target_user_id,
      sellerName: order.seller?.nickname || '',
      sellerAvatar: order.seller?.avatar || '',
      gameId: order.game_id,
      gameName: order.game_name,
      type: order.type !== undefined ? order.type : 0,
      typeText: typeMap[order.type] || '线上服务',
      price: Number(order.price || 0),
      totalPrice: Number(order.total_price || 0),
      num: order.num || 1,
      status: order.status,
      remark: order.remark,
      createTime: order.create_time,
      startTime: order.start_time,
      endTime: order.end_time,
      cancelTime: order.cancel_time,
      gamesServerName: order.games_server_name || '',
      gameRoleName: order.game_role_name || ''
    });
  } catch (error) {
    logger.error('获取订单详情错误:', error);
    response.error(res, error.message);
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    const order = await GameOrder.findByPk(id);
    if (!order) {
      return response.notFound(res, '订单不存在');
    }
    
    const updateData = { status };
    if (status === 'ongoing') {
      updateData.start_time = Date.now();
    } else if (status === 'completed') {
      updateData.end_time = Date.now();
    } else if (status === 'cancelled') {
      updateData.cancel_time = Date.now();
    }
    
    await order.update(updateData);
    response.success(res, { status: order.status }, '状态更新成功');
  } catch (error) {
    logger.error('更新订单状态错误:', error);
    response.error(res, `更新订单状态失败: ${error.message}`);
  }
};

const createOrder = async (req, res) => {
  try {
    const { userId, gameId, gameName, companionId, companionName, duration, price, remark } = req.body;
    
    const orderNo = 'ADM' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase();
    const amountVal = parseFloat(price);
    const newOrder = await GameOrder.create({
      order_no: orderNo,
      user_id: userId,
      game_id: gameId,
      game_name: gameName,
      target_user_id: companionId || 0,
      companion_id: companionId,
      companion_name: companionName,
      duration: parseInt(duration) || 0,
      price: amountVal,
      amount: amountVal,
      total_price: amountVal,
      remark: remark || ''
    });
    
    response.success(res, {
      orderId: newOrder.id,
      orderNo: newOrder.order_no,
      userId: newOrder.user_id,
      gameId: newOrder.game_id,
      gameName: newOrder.game_name,
      companionId: newOrder.companion_id,
      companionName: newOrder.companion_name,
      duration: newOrder.duration,
      price: newOrder.price,
      amount: newOrder.amount,
      status: newOrder.status,
      remark: newOrder.remark,
      createTime: newOrder.create_time
    }, '订单创建成功');
  } catch (error) {
    logger.error('创建订单错误:', error);
    response.error(res, error.message);
  }
};

const deleteOrder = async (req, res) => {
  try {
    const { id } = req.params;
    
    const order = await GameOrder.findByPk(id);
    if (!order) {
      return response.notFound(res, '订单不存在');
    }
    
    await GameOrder.destroy({ where: { id } });
    response.success(res, {}, '订单删除成功');
  } catch (error) {
    logger.error('删除订单错误:', error);
    response.error(res, `删除订单失败: ${error.message}`);
  }
};

const getWithdrawList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, userId, status } = req.query;
    const offset = (page - 1) * pageSize;
    
    const where = {};
    if (userId) where.user_id = parseInt(userId);
    // status 映射: pending=0, approved=1, rejected=2
    if (status !== undefined && status !== '') {
      if (status === 'pending') where.is_check = 0;
      else if (status === 'approved') where.is_check = 1;
      else if (status === 'rejected') where.is_check = 2;
    }
    
    const result = await Withdraw.findAndCountAll({
      where,
      offset,
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']],
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'nickname'] }]
    });
    
    const withdraws = result.rows || [];
    const total = result.count || 0;
    
    const mapped = withdraws.map(w => {
      const auditStatus = w.is_check; // 0=待审核, 1=已通过, 2=已拒绝
      const typeMap = { 1: '支付宝', 2: '微信', 3: '银行卡' };
      return {
        id: w.id,
        userId: w.user_id,
        username: w.user?.username || '',
        nickname: w.user?.nickname || '',
        amount: parseFloat(w.money) || parseFloat(w.amount) || 0,
        fee: parseFloat(w.shouxufei) || 0,
        actualPay: parseFloat(w.pay_money) || 0,
        type: w.type,
        withdrawType: typeMap[w.type] || ('type_' + w.type),
        account: w.account || '',
        bank: w.bank || '',
        name: w.name || '',
        mobile: w.mobile || '',
        auditStatus: auditStatus,
        remark: w.remark || '',
        createTime: w.create_time,
        handleTime: w.handle_time
      };
    });
    
    response.success(res, {
      list: mapped,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total,
        totalPages: Math.ceil(total / pageSize)
      }
    });
  } catch (error) {
    logger.error('获取提现列表错误:', error);
    return dbErrorResponse(res, '获取提现列表', error);
  }
};

// 提现被拒绝时，按渠道把申请时冻结的余额原路退回。
// 审计 C-2：wallet 渠道过去只写提现单、从不扣款（注释还写着「派生余额，无需退回」），
// 现在申请即条件扣减 money，因此拒绝必须退回 money；gift 渠道扣的是 gift_money + money 两笔，两笔都要退。
// channel 列 DEFAULT 'gift'，历史空值按 gift 处理（与 walletService.normalizeWithdraw 的兜底一致）。
const refundWithdrawByChannel = async (withdraw, transaction) => {
  const refundAmount = Number(withdraw.money) || Number(withdraw.amount) || 0;
  if (!(refundAmount > 0)) {
    return;
  }

  const userId = withdraw.user_id;
  const channel = withdraw.channel || 'gift';

  if (channel === 'gift') {
    await User.increment('gift_money', { by: refundAmount, where: { id: userId }, transaction });
    await User.increment('money', { by: refundAmount, where: { id: userId }, transaction });
  } else if (channel === 'wallet' || channel === 'admin') {
    await User.increment('money', { by: refundAmount, where: { id: userId }, transaction });
  }
};

const approveWithdraw = async (req, res) => {
  try {
    const { id } = req.params;

    // 审计 C-2：原「先 findByPk 判 is_check、再 update」是两个语句间的窗口，
    // 两个管理员（或双击）并发审批同一单都会通过。改为条件更新 + 影响行数判定，
    // 状态机迁移天然幂等。
    const [affected] = await Withdraw.update({
      is_check: 1,
      status: 1,
      state: 'approved',
      handle_time: Math.floor(Date.now() / 1000),
      update_time: Math.floor(Date.now() / 1000)
    }, { where: { id, is_check: 0 } });

    if (affectedCount(affected) !== 1) {
      const withdraw = await Withdraw.findByPk(id);
      if (!withdraw) {
        return response.notFound(res, '提现记录不存在');
      }
      return response.badRequest(res, '该提现记录状态不允许操作');
    }

    // is_check=1 供后台列表显示，status=1 供钱包/账务统计口径使用（二者必须同步）
    // 款项已在用户申请提现时从 money 扣减，此处只推进状态，不再动余额。
    response.success(res, { auditStatus: 1 }, '审核通过');
  } catch (error) {
    logger.error('审核提现错误:', error);
    response.error(res, `审核提现失败: ${error.message}`);
  }
};

const rejectWithdraw = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const withdraw = await Withdraw.findByPk(id);
    if (!withdraw) {
      return response.notFound(res, '提现记录不存在');
    }

    if (withdraw.is_check !== 0) {
      return response.badRequest(res, '该提现记录状态不允许操作');
    }

    // T-3 闸门：channel=wallet 的单是 walletService.applyWithdraw 创建的「申请即扣款」单，
    // 账本上线后每笔都会有 withdraw_apply 流水。没有流水说明它可能是旧口径存量单
    // （申请时不扣款），此时自动退款会退出一笔从未扣过的 money。
    // 默认阻断；管理员确认当初确实扣过款时，可带 forceRefund=true 显式放行。
    const channel = withdraw.channel || 'gift';
    const body = req.body || {};
    const forceRefund = body.forceRefund === true || String(body.forceRefund).toLowerCase() === 'true';
    if (channel === 'wallet') {
      const debit = await WalletLog.findOne({
        where: { type: 'withdraw_apply', ref_type: 'withdraw', ref_id: withdraw.id }
      });
      if (!debit && !forceRefund) {
        return response.badRequest(
          res,
          '该提现单没有扣款流水（可能为账本上线前的旧口径单），已阻断自动退款以免多退；确认当初确实扣过款时请带 forceRefund=true 重试，或改由线下处理'
        );
      }
    }

    // 拒绝必须同时满足三件事：
    //   1) status=2 —— walletService.sumWalletWithdraw 按 status!==2 统计已申请提现，不同步会让统计口径长期偏大；
    //   2) 申请时冻结的余额原路退回（见上方 refundWithdrawByChannel）；
    //   3) 整体放在事务里，避免"标记已拒绝但没退钱"。
    const sequelize = require('../config/mysql');
    const transaction = await sequelize.transaction();

    try {
      // 审计 C-2：状态迁移用条件更新（WHERE is_check=0）而非实例 update，
      // 抢不到这一行的请求就不会重复退款。
      const [affected] = await Withdraw.update({
        is_check: 2,
        status: 2,
        state: 'rejected',
        remark: reason || withdraw.remark,
        handle_time: Math.floor(Date.now() / 1000),
        update_time: Math.floor(Date.now() / 1000)
      }, { where: { id, is_check: 0 }, transaction });

      if (affectedCount(affected) !== 1) {
        await transaction.rollback();
        return response.badRequest(res, '该提现记录状态不允许操作');
      }

      await refundWithdrawByChannel(withdraw, transaction);

      // 退款流水：与退款同事务，唯一键 (type, ref_type, ref_id) 保证同一单不会退两次账
      const refundAmount = Number(withdraw.money) || Number(withdraw.amount) || 0;
      if (refundAmount > 0) {
        await WalletLog.create({
          user_id: withdraw.user_id,
          type: 'withdraw_refund',
          amount: refundAmount,
          ref_type: 'withdraw',
          ref_id: withdraw.id,
          remark: `提现单 #${withdraw.id} 审核驳回退款${forceRefund ? '（强制放行：无扣款流水）' : ''}`,
          create_time: Math.floor(Date.now() / 1000)
        }, { transaction });
      }

      await transaction.commit();
    } catch (e) {
      if (!transaction.finished) {
        try { await transaction.rollback(); } catch (rollbackError) { /* 已回滚 */ }
      }
      throw e;
    }

    response.success(res, { auditStatus: 2 }, '已拒绝');
  } catch (error) {
    logger.error('拒绝提现错误:', error);
    response.error(res, `拒绝提现失败: ${error.message}`);
  }
};

const getWithdrawDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const withdraw = await Withdraw.findByPk(id, {
      include: [{ model: User, as: 'user', attributes: ['id', 'username', 'nickname', 'avatar'] }]
    });
    
    if (!withdraw) {
      return response.notFound(res, '提现记录不存在');
    }
    
    const typeMap = { 1: '支付宝', 2: '微信', 3: '银行卡' };
    response.success(res, {
      id: withdraw.id,
      userId: withdraw.user_id,
      username: withdraw.user?.username || '',
      nickname: withdraw.user?.nickname || '',
      userAvatar: withdraw.user?.avatar || '',
      amount: parseFloat(withdraw.money) || parseFloat(withdraw.amount) || 0,
      fee: parseFloat(withdraw.shouxufei) || 0,
      actualPay: parseFloat(withdraw.pay_money) || 0,
      type: withdraw.type,
      withdrawType: typeMap[withdraw.type] || ('type_' + withdraw.type),
      account: withdraw.account || '',
      bank: withdraw.bank || '',
      name: withdraw.name || '',
      mobile: withdraw.mobile || '',
      image: withdraw.image || '',
      auditStatus: withdraw.is_check,
      state: withdraw.state || '',
      remark: withdraw.remark || '',
      createTime: withdraw.create_time,
      handleTime: withdraw.handle_time,
      updateTime: withdraw.update_time
    });
  } catch (error) {
    logger.error('获取提现详情错误:', error);
    response.error(res, '获取提现详情失败');
  }
};

const createWithdraw = async (req, res) => {
  try {
    const { userId, amount, type, account } = req.body;
    const moneyVal = parseFloat(amount) || 0;

    if (!userId || !(moneyVal > 0)) {
      return response.badRequest(res, '用户与提现金额不能为空');
    }

    // 审计 B-08：管理员建单原本只写记录不扣款，用户可白拿一笔提现。
    // 改为事务内条件扣减 money（余额不足则拒绝），channel 记为 admin 以便拒绝时原路退回。
    const sequelize = require('../config/mysql');
    const transaction = await sequelize.transaction();
    let newWithdraw;
    try {
      const decreaseResult = await User.decrement('money', {
        by: moneyVal,
        where: { id: userId, money: { [Op.gte]: moneyVal } },
        transaction
      });
      // 注意：decrement 在 MySQL 下返回 [[null, N]]，不能用真值判断（[null,0] 也是真值）。
      if (affectedCount(decreaseResult) !== 1) {
        await transaction.rollback();
        return response.unprocessableEntity(res, '该用户余额不足');
      }

      newWithdraw = await Withdraw.create({
        user_id: userId,
        money: moneyVal,
        amount: moneyVal,
        pay_money: moneyVal,
        type: 1,
        account: account || '',
        bank: '',
        name: '',
        mobile: '',
        image: '',
        is_check: 0,
        status: 0,
        state: 'pending',
        channel: 'admin',
        create_time: Math.floor(Date.now() / 1000),
        update_time: Math.floor(Date.now() / 1000)
      }, { transaction });

      await transaction.commit();
    } catch (txError) {
      if (!transaction.finished) {
        try { await transaction.rollback(); } catch (rollbackError) { /* 已回滚 */ }
      }
      throw txError;
    }
    
    response.success(res, {
      withdrawId: newWithdraw.id,
      userId: newWithdraw.user_id,
      amount: parseFloat(newWithdraw.money) || parseFloat(newWithdraw.amount) || moneyVal,
      type: newWithdraw.type,
      account: newWithdraw.account,
      status: newWithdraw.status,
      createTime: newWithdraw.create_time
    }, '提现记录创建成功');
  } catch (error) {
    logger.error('创建提现记录错误:', error);
    response.error(res, `创建提现记录失败: ${error.message}`);
  }
};

const deleteWithdraw = async (req, res) => {
  try {
    const { id } = req.params;
    const withdraw = await Withdraw.findByPk(id);
    
    if (!withdraw) {
      return response.notFound(res, '提现记录不存在');
    }
    
    await Withdraw.destroy({ where: { id: parseInt(id) } });
    response.success(res, {}, '提现记录删除成功');
  } catch (error) {
    logger.error('删除提现记录错误:', error);
    response.error(res, `删除提现记录失败: ${error.message}`);
  }
};

const getPostList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, keyword } = req.query;
    const offset = (page - 1) * pageSize;
    
    const where = {};
    if (keyword) where.content = keyword;
    
    const result = await Post.findAndCountAll({
      where,
      offset,
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    });
    
    const posts = result.rows || [];
    const total = result.count || 0;
    
    const mapped = posts.map(post => ({
      id: post.id,
      userId: post.user_id,
      content: post.content,
      images: post.images ? post.images.split(',') : [],
      likeCount: post.thumb_num || 0,
      commentCount: post.comment_num || 0,
      createTime: (post.create_time || 0) * 1000
    }));
    
    response.success(res, {
      list: mapped,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total,
        totalPages: Math.ceil(total / pageSize)
      }
    });
  } catch (error) {
    logger.error('获取帖子列表错误:', error);
    return dbErrorResponse(res, '获取帖子列表', error);
  }
};

const getPostDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const post = await Post.findByPk(id);
    
    if (!post) {
      return response.notFound(res, '帖子不存在');
    }
    
    response.success(res, {
      id: post.id,
      userId: post.user_id,
      content: post.content,
      images: post.images ? post.images.split(',') : [],
      videos: post.videos || '',
      likeCount: post.thumb_num || 0,
      commentCount: post.comment_num || 0,
      shareCount: post.share_num || 0,
      createTime: (post.create_time || 0) * 1000
    });
  } catch (error) {
    logger.error('获取帖子详情错误:', error);
    response.error(res, error.message);
  }
};

const deletePost = async (req, res) => {
  try {
    const { id } = req.params;
    
    const post = await Post.findByPk(id);
    if (!post) {
      return response.notFound(res, '帖子不存在');
    }
    
    await Post.destroy({ where: { id: parseInt(id) } });
    response.success(res, {}, '帖子删除成功');
  } catch (error) {
    logger.error('删除帖子错误:', error);
    response.error(res, `删除帖子失败: ${error.message}`);
  }
};

const getReportList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, keyword, status, type } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);
    if (type !== undefined && type !== '') where.target_type = type;

    const queryOptions = {
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    };

    let list;
    let total;

    try {
      const { count, rows } = await Report.findAndCountAll(queryOptions);
      list = rows; total = count;
    } catch (dbErr) {
      logger.error('[DB] Report 表查询失败:', dbErr.message);
      list = []; total = 0;
    }

    response.success(res, {
      list: list.map(r => ({
        id: r.id,
        reporterId: r.user_id,
        reportedUserId: r.target_user_id,
        type: r.target_type,
        targetId: r.target_id,
        description: r.reason,
        images: r.images && typeof r.images === 'string' ? (() => { try { return JSON.parse(r.images); } catch { return []; } })() : (Array.isArray(r.images) ? r.images : []),
        status: r.status,
        handleResult: r.handle_result || '',
        handleTime: r.handle_time || 0,
        createTime: r.create_time || 0
      })),
      pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total, totalPages: Math.ceil(total / parseInt(pageSize)) }
    });
  } catch (error) {
    logger.error('获取举报列表错误:', error);
    response.error(res, error.message);
  }
};

const getReportDetail = async (req, res) => {
  try {
    let report;
    try {
      report = await Report.findByPk(parseInt(req.params.id));
    } catch (dbErr) {
      logger.error('[DB] Report 查询失败:', dbErr.message);
      return response.error(res, '数据库查询失败');
    }
    if (!report) return response.notFound(res, '举报不存在');

    response.success(res, {
      id: report.id,
      reporterId: report.user_id,
      reportedUserId: report.target_user_id,
      type: report.target_type,
      targetId: report.target_id,
      description: report.reason,
      images: report.images && typeof report.images === 'string' ? (() => { try { return JSON.parse(report.images); } catch { return []; } })() : (Array.isArray(report.images) ? report.images : []),
      status: report.status,
      handleResult: report.handle_result || '',
      handleTime: report.handle_time || 0,
      createTime: report.create_time || 0
    });
  } catch (error) {
    logger.error('获取举报详情错误:', error);
    response.error(res, error.message);
  }
};

const handleReport = async (req, res) => {
  try {
    const { status, handleResult } = req.body;
    if (status === undefined) return response.badRequest(res, '处理状态不能为空');

    const report = await Report.findByPk(parseInt(req.params.id));
    if (!report) return response.notFound(res, '举报不存在');

    await report.update({
      status: parseInt(status),
      handle_result: handleResult || '',
      handle_time: Math.floor(Date.now() / 1000)
    });

    response.success(res, {}, '处理成功');
  } catch (error) {
    logger.error('处理举报错误:', error);
    response.error(res, '处理举报失败: ' + error.message);
  }
};

const deleteReport = async (req, res) => {
  try {
    const report = await Report.findByPk(parseInt(req.params.id));
    if (!report) return response.notFound(res, '举报不存在');

    await report.destroy();
    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除举报错误:', error);
    response.error(res, '删除举报失败: ' + error.message);
  }
};

// ==================== Banner 管理 ====================
// 已对接 Banner 数据表

const getBannerList = async (req, res) => {
  try {
    const { page = 1, pageSize = 50, status, keyword } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);
    if (keyword) {
      const { Op } = require('sequelize');
      where.title = { [Op.like]: `%${keyword}%` };
    }

    const { count, rows } = await Banner.findAndCountAll({
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['sort_order', 'ASC'], ['create_time', 'DESC']]
    });

    response.success(res, {
      list: rows.map(b => ({
        id: b.id,
        title: b.title,
        image: b.image,
        link: b.link_url || '',
        sort: b.sort_order,
        status: b.status,
        create_time: b.create_time,
        createTime: b.create_time ? b.create_time * 1000 : Date.now()
      })),
      pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count, totalPages: Math.ceil(count / parseInt(pageSize)) }
    });
  } catch (error) {
    logger.error('获取Banner列表错误:', error);
    return dbErrorResponse(res, '获取Banner列表', error);
  }
};

const getBannerDetail = async (req, res) => {
  try {
    const banner = await Banner.findByPk(parseInt(req.params.id));
    if (!banner) return response.notFound(res, 'Banner不存在');

    response.success(res, {
      id: banner.id,
      title: banner.title,
      image: banner.image,
      link: banner.link_url || '',
      sort: banner.sort_order,
      status: banner.status,
      create_time: banner.create_time,
      createTime: banner.create_time ? banner.create_time * 1000 : Date.now()
    });
  } catch (error) {
    logger.error('获取Banner详情错误:', error);
    response.error(res, error.message);
  }
};

const createBanner = async (req, res) => {
  try {
    const { title, image, link, sort, status } = req.body;
    if (!title || !image) return response.badRequest(res, '标题和图片不能为空');

    const banner = await Banner.create({
      title,
      image,
      link_url: link || '',
      sort_order: parseInt(sort) || 0,
      status: status !== undefined ? parseInt(status) : 1,
      create_time: Math.floor(Date.now() / 1000),
      update_time: Math.floor(Date.now() / 1000)
    });

    response.created(res, {
      id: banner.id,
      title: banner.title,
      image: banner.image,
      link: banner.link_url || '',
      sort: banner.sort_order,
      status: banner.status,
      createTime: Date.now()
    }, '创建成功');
  } catch (error) {
    logger.error('创建Banner错误:', error);
    response.error(res, '创建Banner失败: ' + error.message);
  }
};

const updateBanner = async (req, res) => {
  try {
    const banner = await Banner.findByPk(parseInt(req.params.id));
    if (!banner) return response.notFound(res, 'Banner不存在');

    const { title, image, link, sort, status } = req.body;
    if (title !== undefined) banner.title = title;
    if (image !== undefined) banner.image = image;
    if (link !== undefined) banner.link_url = link;
    if (sort !== undefined) banner.sort_order = parseInt(sort);
    if (status !== undefined) banner.status = parseInt(status);
    banner.update_time = Math.floor(Date.now() / 1000);

    await banner.save();
    response.success(res, {}, '更新成功');
  } catch (error) {
    logger.error('更新Banner错误:', error);
    response.error(res, '更新Banner失败: ' + error.message);
  }
};

const updateBannerStatus = async (req, res) => {
  try {
    const banner = await Banner.findByPk(parseInt(req.params.id));
    if (!banner) return response.notFound(res, 'Banner不存在');

    const { status } = req.body;
    if (status === undefined) return response.badRequest(res, '状态不能为空');

    banner.status = parseInt(status);
    await banner.save();
    response.success(res, { status: banner.status }, '状态更新成功');
  } catch (error) {
    logger.error('更新Banner状态错误:', error);
    response.error(res, error.message);
  }
};

const deleteBanner = async (req, res) => {
  try {
    const banner = await Banner.findByPk(parseInt(req.params.id));
    if (!banner) return response.notFound(res, 'Banner不存在');

    await banner.destroy();
    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除Banner错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 开屏弹窗管理 ====================
const getSplashList = async (req, res) => {
  try {
    const { page = 1, pageSize = 50, status, keyword } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);
    if (keyword) {
      where.title = { [Op.like]: `%${keyword}%` };
    }

    const { count, rows } = await SplashScreen.findAndCountAll({
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['sort', 'DESC'], ['created_at', 'DESC']]
    });

    response.success(res, {
      list: rows.map(s => ({
        id: s.id,
        title: s.title,
        image: s.image,
        link: s.link || '',
        frequency: s.frequency,
        start_time: s.start_time,
        end_time: s.end_time,
        sort: s.sort,
        status: s.status,
        created_at: s.created_at,
        createTime: s.created_at ? s.created_at * 1000 : Date.now()
      })),
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total: count,
        totalPages: Math.ceil(count / pageSize)
      }
    });
  } catch (error) {
    logger.error('获取开屏弹窗列表错误:', error);
    response.error(res, error.message);
  }
};

const getSplashDetail = async (req, res) => {
  try {
    const splash = await SplashScreen.findByPk(parseInt(req.params.id));
    if (!splash) return response.notFound(res, '开屏弹窗不存在');

    response.success(res, {
      id: splash.id,
      title: splash.title,
      image: splash.image,
      link: splash.link || '',
      frequency: splash.frequency,
      start_time: splash.start_time,
      end_time: splash.end_time,
      sort: splash.sort,
      status: splash.status,
      created_at: splash.created_at,
      createTime: splash.created_at ? splash.created_at * 1000 : Date.now()
    });
  } catch (error) {
    logger.error('获取开屏弹窗详情错误:', error);
    response.error(res, error.message);
  }
};

const createSplash = async (req, res) => {
  try {
    const { title, image, link, frequency, start_time, end_time, sort, status } = req.body;
    if (!image) return response.badRequest(res, '弹窗图片不能为空');

    const splash = await SplashScreen.create({
      title: title || '',
      image,
      link: link || '',
      frequency: frequency !== undefined ? parseInt(frequency) : 1,
      start_time: start_time ? parseInt(start_time) : 0,
      end_time: end_time ? parseInt(end_time) : 0,
      sort: parseInt(sort) || 0,
      status: status !== undefined ? parseInt(status) : 1,
      created_at: Math.floor(Date.now() / 1000)
    });

    response.created(res, {
      id: splash.id,
      title: splash.title,
      image: splash.image,
      link: splash.link,
      frequency: splash.frequency,
      start_time: splash.start_time,
      end_time: splash.end_time,
      sort: splash.sort,
      status: splash.status,
      createTime: Date.now()
    }, '创建成功');
  } catch (error) {
    logger.error('创建开屏弹窗错误:', error);
    response.error(res, '创建开屏弹窗失败: ' + error.message);
  }
};

const updateSplash = async (req, res) => {
  try {
    const splash = await SplashScreen.findByPk(parseInt(req.params.id));
    if (!splash) return response.notFound(res, '开屏弹窗不存在');

    const { title, image, link, frequency, start_time, end_time, sort, status } = req.body;
    if (title !== undefined) splash.title = title;
    if (image !== undefined) splash.image = image;
    if (link !== undefined) splash.link = link;
    if (frequency !== undefined) splash.frequency = parseInt(frequency);
    if (start_time !== undefined) splash.start_time = parseInt(start_time);
    if (end_time !== undefined) splash.end_time = parseInt(end_time);
    if (sort !== undefined) splash.sort = parseInt(sort);
    if (status !== undefined) splash.status = parseInt(status);

    await splash.save();
    response.success(res, {}, '更新成功');
  } catch (error) {
    logger.error('更新开屏弹窗错误:', error);
    response.error(res, '更新开屏弹窗失败: ' + error.message);
  }
};

const updateSplashStatus = async (req, res) => {
  try {
    const splash = await SplashScreen.findByPk(parseInt(req.params.id));
    if (!splash) return response.notFound(res, '开屏弹窗不存在');

    const { status } = req.body;
    if (status === undefined) return response.badRequest(res, '状态不能为空');

    splash.status = parseInt(status);
    await splash.save();
    response.success(res, { status: splash.status }, '状态更新成功');
  } catch (error) {
    logger.error('更新开屏弹窗状态错误:', error);
    response.error(res, error.message);
  }
};

const deleteSplash = async (req, res) => {
  try {
    const splash = await SplashScreen.findByPk(parseInt(req.params.id));
    if (!splash) return response.notFound(res, '开屏弹窗不存在');

    await splash.destroy();
    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除开屏弹窗错误:', error);
    response.error(res, error.message);
  }
};

// ==================== VIP 套餐管理 ====================
// 已对接 VipPackage 数据表

const getVipPackageList = async (req, res) => {
  try {
    const { page = 1, pageSize = 50, status, keyword } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);
    if (keyword) {
      const { Op } = require('sequelize');
      where.name = { [Op.like]: `%${keyword}%` };
    }

    const { count, rows } = await VipPackage.findAndCountAll({
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['sort', 'ASC']]
    });

    response.success(res, {
      list: rows.map(p => ({
        id: p.id,
        name: p.name,
        price: p.price,
        originalPrice: p.original_price || null,
        duration: p.duration || 30,
        description: p.description || '',
        sort: p.sort,
        status: p.status,
        createTime: p.create_time ? p.create_time * 1000 : Date.now()
      })),
      pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count, totalPages: Math.ceil(count / parseInt(pageSize)) }
    });
  } catch (error) {
    logger.error('获取VIP套餐列表错误:', error);
    return dbErrorResponse(res, '获取VIP套餐列表', error);
  }
};

const getVipPackageDetail = async (req, res) => {
  try {
    const pkg = await VipPackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, 'VIP套餐不存在');

    response.success(res, {
      id: pkg.id,
      name: pkg.name,
      price: pkg.price,
      originalPrice: pkg.original_price || null,
      duration: pkg.duration || 30,
      description: pkg.description || '',
      sort: pkg.sort,
      status: pkg.status,
      createTime: pkg.create_time ? pkg.create_time * 1000 : Date.now()
    });
  } catch (error) {
    logger.error('获取VIP套餐详情错误:', error);
    response.error(res, error.message);
  }
};

const createVipPackage = async (req, res) => {
  try {
    const { name, price, originalPrice, duration, description, sort, status } = req.body;
    if (!name || price === undefined) return response.badRequest(res, '套餐名称和价格不能为空');

    const pkg = await VipPackage.create({
      name,
      price: parseFloat(price),
      original_price: originalPrice ? parseFloat(originalPrice) : null,
      duration: parseInt(duration) || 30,
      description: description || '',
      sort: parseInt(sort) || 0,
      status: status !== undefined ? parseInt(status) : 1,
      create_time: Math.floor(Date.now() / 1000)
    });

    response.created(res, {
      id: pkg.id,
      name: pkg.name,
      price: pkg.price,
      originalPrice: pkg.original_price,
      duration: pkg.duration,
      description: pkg.description,
      sort: pkg.sort,
      status: pkg.status,
      createTime: Date.now()
    }, 'VIP套餐创建成功');
  } catch (error) {
    logger.error('创建VIP套餐错误:', error);
    response.error(res, '创建VIP套餐失败: ' + error.message);
  }
};

const updateVipPackage = async (req, res) => {
  try {
    const pkg = await VipPackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, 'VIP套餐不存在');

    const { name, price, originalPrice, duration, description, sort, status } = req.body;
    if (name !== undefined) pkg.name = name;
    if (price !== undefined) pkg.price = parseFloat(price);
    if (originalPrice !== undefined) pkg.original_price = originalPrice ? parseFloat(originalPrice) : null;
    if (duration !== undefined) pkg.duration = parseInt(duration);
    if (description !== undefined) pkg.description = description;
    if (sort !== undefined) pkg.sort = parseInt(sort);
    if (status !== undefined) pkg.status = parseInt(status);

    await pkg.save();
    response.success(res, {}, 'VIP套餐更新成功');
  } catch (error) {
    logger.error('更新VIP套餐错误:', error);
    response.error(res, '更新VIP套餐失败: ' + error.message);
  }
};

const updateVipPackageStatus = async (req, res) => {
  try {
    const pkg = await VipPackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, 'VIP套餐不存在');

    const { status } = req.body;
    if (status === undefined) return response.badRequest(res, '状态不能为空');

    pkg.status = parseInt(status);
    await pkg.save();
    response.success(res, { status: pkg.status }, '状态更新成功');
  } catch (error) {
    logger.error('更新VIP套餐状态错误:', error);
    response.error(res, error.message);
  }
};

const deleteVipPackage = async (req, res) => {
  try {
    const pkg = await VipPackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, 'VIP套餐不存在');

    await pkg.destroy();
    response.success(res, {}, 'VIP套餐删除成功');
  } catch (error) {
    logger.error('删除VIP套餐错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 充值金额档位管理 ====================
// 已对接 RechargePackage 数据表（充值金额 + 赠送金币）

const getRechargePackageList = async (req, res) => {
  try {
    const { page = 1, pageSize = 50, status, keyword } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);
    if (keyword) {
      where.name = { [Op.like]: `%${keyword}%` };
    }

    const { count, rows } = await RechargePackage.findAndCountAll({
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['sort', 'ASC']]
    });

    response.success(res, {
      list: rows.map(p => ({
        id: p.id,
        name: p.name,
        price: Number(p.price) || 0,
        coins: p.coins || 0,
        bonusCoins: p.bonus_coins || 0,
        totalCoins: (p.coins || 0) + (p.bonus_coins || 0),
        hot: p.hot || 0,
        sort: p.sort,
        status: p.status,
        createTime: p.create_time ? p.create_time * 1000 : Date.now()
      })),
      pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count, totalPages: Math.ceil(count / parseInt(pageSize)) }
    });
  } catch (error) {
    logger.error('获取充值金额档位列表错误:', error);
    return dbErrorResponse(res, '获取充值金额档位列表', error);
  }
};

const getRechargePackageDetail = async (req, res) => {
  try {
    const pkg = await RechargePackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, '充值金额档位不存在');

    response.success(res, {
      id: pkg.id,
      name: pkg.name,
      price: Number(pkg.price) || 0,
      coins: pkg.coins || 0,
      bonusCoins: pkg.bonus_coins || 0,
      totalCoins: (pkg.coins || 0) + (pkg.bonus_coins || 0),
      hot: pkg.hot || 0,
      sort: pkg.sort,
      status: pkg.status,
      createTime: pkg.create_time ? pkg.create_time * 1000 : Date.now()
    });
  } catch (error) {
    logger.error('获取充值金额档位详情错误:', error);
    response.error(res, error.message);
  }
};

const createRechargePackage = async (req, res) => {
  try {
    const { name, price, coins, bonusCoins, hot, sort, status } = req.body;
    if (!name || price === undefined || coins === undefined) return response.badRequest(res, '名称、充值金额和金币数量不能为空');

    const pkg = await RechargePackage.create({
      name,
      price: parseFloat(price),
      coins: parseInt(coins) || 0,
      bonus_coins: parseInt(bonusCoins) || 0,
      hot: hot !== undefined ? parseInt(hot) : 0,
      sort: parseInt(sort) || 0,
      status: status !== undefined ? parseInt(status) : 1,
      create_time: Math.floor(Date.now() / 1000),
      update_time: Math.floor(Date.now() / 1000)
    });

    response.created(res, {
      id: pkg.id,
      name: pkg.name,
      price: Number(pkg.price),
      coins: pkg.coins,
      bonusCoins: pkg.bonus_coins || 0,
      hot: pkg.hot,
      sort: pkg.sort,
      status: pkg.status
    }, '充值金额档位创建成功');
  } catch (error) {
    logger.error('创建充值金额档位错误:', error);
    response.error(res, '创建充值金额档位失败: ' + error.message);
  }
};

const updateRechargePackage = async (req, res) => {
  try {
    const pkg = await RechargePackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, '充值金额档位不存在');

    const { name, price, coins, bonusCoins, hot, sort, status } = req.body;
    if (name !== undefined) pkg.name = name;
    if (price !== undefined) pkg.price = parseFloat(price);
    if (coins !== undefined) pkg.coins = parseInt(coins) || 0;
    if (bonusCoins !== undefined) pkg.bonus_coins = parseInt(bonusCoins) || 0;
    if (hot !== undefined) pkg.hot = parseInt(hot);
    if (sort !== undefined) pkg.sort = parseInt(sort);
    if (status !== undefined) pkg.status = parseInt(status);
    pkg.update_time = Math.floor(Date.now() / 1000);

    await pkg.save();
    response.success(res, {}, '充值金额档位更新成功');
  } catch (error) {
    logger.error('更新充值金额档位错误:', error);
    response.error(res, '更新充值金额档位失败: ' + error.message);
  }
};

const updateRechargePackageStatus = async (req, res) => {
  try {
    const pkg = await RechargePackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, '充值金额档位不存在');

    const { status } = req.body;
    if (status === undefined) return response.badRequest(res, '状态不能为空');

    pkg.status = parseInt(status);
    pkg.update_time = Math.floor(Date.now() / 1000);
    await pkg.save();
    response.success(res, { status: pkg.status }, '状态更新成功');
  } catch (error) {
    logger.error('更新充值金额档位状态错误:', error);
    response.error(res, error.message);
  }
};

const deleteRechargePackage = async (req, res) => {
  try {
    const pkg = await RechargePackage.findByPk(parseInt(req.params.id));
    if (!pkg) return response.notFound(res, '充值金额档位不存在');

    await pkg.destroy();
    response.success(res, {}, '充值金额档位删除成功');
  } catch (error) {
    logger.error('删除充值金额档位错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 礼物记录管理 ====================
// 已对接 GiftLog 数据表

const getGiftLogList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, userId, keyword } = req.query;
    const where = {};
    if (userId) where.user_id = parseInt(userId);

    let queryOptions = { where, order: [['create_time', 'DESC']] };

    try {
      const { count, rows } = await GiftLog.findAndCountAll({
        ...queryOptions,
        offset: (parseInt(page) - 1) * parseInt(pageSize),
        limit: parseInt(pageSize)
      });

      let result = rows.map(g => ({
        id: g.id,
        fromUserId: g.song_user_id,
        fromUserName: g.song_user_nickname || '',
        toUserId: g.user_id,
        toUserName: g.user_nickname || '',
        giftName: g.gift_name || '',
        giftNum: g.gift_num || 1,
        giftPrice: Number(g.totalmoney) || 0,
        giftImage: g.gift_image || '',
        createTime: g.create_time ? g.create_time * 1000 : Date.now()
      }));

      if (keyword) {
        result = result.filter(r =>
          r.giftName.includes(keyword) || r.toUserName.includes(keyword)
        );
      }

      const total = count;
      response.success(res, {
        list: result,
        pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total, totalPages: Math.ceil(total / parseInt(pageSize)) }
      });
    } catch (dbErr) {
      logger.error('[DB] GiftLog 查询失败:', dbErr.message);
      return dbErrorResponse(res, '获取礼物记录列表', dbErr);
    }
  } catch (error) {
    logger.error('获取礼物记录列表错误:', error);
    response.error(res, error.message);
  }
};

const getGiftLogDetail = async (req, res) => {
  try {
    const giftLog = await GiftLog.findByPk(parseInt(req.params.id));
    if (!giftLog) return response.notFound(res, '礼物记录不存在');

    response.success(res, {
      id: giftLog.id,
      fromUserId: giftLog.song_user_id,
      fromUserName: giftLog.song_user_nickname || '',
      toUserId: giftLog.user_id,
      toUserName: giftLog.user_nickname || '',
      giftName: giftLog.gift_name || '',
      giftNum: giftLog.gift_num || 1,
      giftPrice: Number(giftLog.totalmoney) || 0,
      giftImage: giftLog.gift_image || '',
      createTime: giftLog.create_time ? giftLog.create_time * 1000 : Date.now()
    });
  } catch (error) {
    logger.error('获取礼物记录详情错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 红包记录管理 ====================
// 管理端只读列表/详情 + 数据清理；删除仍有未领取余额的红包需显式 force。

const getRedPacketList = async (req, res) => {
  try {
    const data = await giftService.listRedPackets(req.query || {});
    response.success(res, data);
  } catch (error) {
    logger.error('获取红包记录列表错误:', error);
    response.error(res, error.message);
  }
};

const getRedPacketDetail = async (req, res) => {
  try {
    const data = await giftService.getRedPacketDetail(req.params.id);
    response.success(res, data);
  } catch (error) {
    if (String(error.message).includes('不存在')) {
      return response.notFound(res, error.message);
    }
    logger.error('获取红包记录详情错误:', error);
    response.error(res, error.message);
  }
};

const deleteRedPacket = async (req, res) => {
  try {
    const forceFlag = String(req.query.force || '').toLowerCase();
    const force = forceFlag === '1' || forceFlag === 'true' || req.body?.force === true;
    const data = await giftService.deleteRedPacket(req.params.id, { force });
    response.success(res, data, '红包记录已删除');
  } catch (error) {
    if (String(error.message).includes('不存在')) {
      return response.notFound(res, error.message);
    }
    if (String(error.message).includes('余额')) {
      return response.unprocessableEntity(res, error.message);
    }
    logger.error('删除红包记录错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 充值记录管理 ====================
// 已对接 OrderChong / xn_order_chong 数据表

const getRechargeRecordList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, userId, status, keyword } = req.query;
    const where = {};
    if (userId) where.user_id = parseInt(userId);
    if (status !== undefined && status !== '') {
      const statusMap = { 'completed': 1, 'paid': 1, 'pending': 0, 'failed': 2 };
      where.status = statusMap[status] !== undefined ? statusMap[status] : parseInt(status);
    }

    try {
      const { count, rows } = await OrderChong.findAndCountAll({
        where,
        offset: (parseInt(page) - 1) * parseInt(pageSize),
        limit: parseInt(pageSize),
        order: [['id', 'DESC']]
      });

      const payTypeMap = { 'wechat': '微信支付', 'alipay': '支付宝', 'apple': '苹果支付', 'admin': '后台充值' };
      let result = rows.map(r => ({
        id: r.id,
        orderNo: r.order_no || '',
        userId: r.user_id,
        amount: parseFloat(r.amount) || 0,
        coins: r.coins || 0,
        paymentMethod: payTypeMap[r.pay_type] || (r.pay_type || '微信支付'),
        payType: r.pay_type || '',
        status: r.status === 1 ? 'completed' : r.status === 0 ? 'pending' : 'failed',
        statusText: r.status === 1 ? '已完成' : r.status === 0 ? '待支付' : '支付失败',
        payTime: r.pay_time || 0,
        createTime: r.create_time ? r.create_time * 1000 : Date.now()
      }));

      if (keyword) {
        result = result.filter(r =>
          r.orderNo.includes(keyword) || String(r.userId).includes(keyword)
        );
      }

      response.success(res, {
        list: result,
        pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count, totalPages: Math.ceil(count / parseInt(pageSize)) }
      });
    } catch (dbErr) {
      logger.error('[DB] OrderChong 查询失败:', dbErr.message);
      return dbErrorResponse(res, '获取充值记录列表', dbErr);
    }
  } catch (error) {
    logger.error('获取充值记录列表错误:', error);
    response.error(res, error.message);
  }
};

const getRechargeRecordDetail = async (req, res) => {
  try {
    const record = await OrderChong.findByPk(parseInt(req.params.id));
    if (!record) return response.notFound(res, '充值记录不存在');

    response.success(res, {
      id: record.id,
      orderNo: record.order_no || '',
      userId: record.user_id,
      amount: parseFloat(record.amount) || 0,
      coins: record.coins || 0,
      paymentMethod: (function(pt) {
        const map = { 'wechat': '微信支付', 'alipay': '支付宝', 'apple': '苹果支付', 'admin': '后台充值' };
        return map[pt] || pt || '微信支付';
      })(record.pay_type),
      payType: record.pay_type || '',
      status: record.status === 1 ? 'completed' : record.status === 0 ? 'pending' : 'failed',
      statusText: record.status === 1 ? '已完成' : record.status === 0 ? '待支付' : '支付失败',
      payTime: record.pay_time || 0,
      createTime: record.create_time ? record.create_time * 1000 : Date.now(),
      updateTime: record.update_time ? record.update_time * 1000 : null
    });
  } catch (error) {
    logger.error('获取充值记录详情错误:', error);
    response.error(res, error.message);
  }
};

const deleteRechargeRecord = async (req, res) => {
  try {
    const record = await OrderChong.findByPk(parseInt(req.params.id));
    if (!record) return response.notFound(res, '充值记录不存在');

    await record.destroy();
    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除充值记录错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 游戏/服务分类管理 ====================
// 已对接 Game / xn_game 数据表

const getGameList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, keyword = '', status, serviceType } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);
    // 线上/线下筛选：xn_game.service_type（缺省 online，兼容加列前的历史数据）
    if (serviceType === 'online' || serviceType === 'offline') where.service_type = serviceType;
    if (keyword) {
      const { Op } = require('sequelize');
      where.name = { [Op.like]: `%${keyword}%` };
    }

    const { count, rows } = await Game.findAndCountAll({
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['sort', 'ASC']]
    });

    response.success(res, {
      list: rows.map(g => ({
        id: g.id,
        name: g.name || '',
        // 管理端「图标URL」落库在 xn_game.image，这里以 icon 字段回传保持表单兼容
        icon: g.image || '',
        description: g.description || '',
        serviceType: g.service_type || 'online',
        status: g.status || 0,
        sort: g.sort || 0,
        createTime: g.create_time ? g.create_time * 1000 : Date.now()
      })),
      pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count, totalPages: Math.ceil(count / parseInt(pageSize)) }
    });
  } catch (error) {
    logger.error('获取游戏列表错误:', error);
    return dbErrorResponse(res, '获取游戏列表', error);
  }
};

const getGameDetail = async (req, res) => {
  try {
    const game = await Game.findByPk(parseInt(req.params.id));
    if (!game) return response.notFound(res, '服务不存在');

    response.success(res, {
      id: game.id,
      name: game.name || '',
      icon: game.image || '',
      description: game.description || '',
      serviceType: game.service_type || 'online',
      status: game.status || 0,
      sort: game.sort || 0,
      createTime: game.create_time ? game.create_time * 1000 : Date.now()
    });
  } catch (error) {
    logger.error('获取游戏详情错误:', error);
    response.error(res, error.message);
  }
};

const createGame = async (req, res) => {
  try {
    const { name, icon, description, sort, status, serviceType } = req.body;
    if (!name) return response.badRequest(res, '服务名称不能为空');

    const game = await Game.create({
      name,
      // 图标 URL 存 xn_game.image（xn_game 无 icon 列），C 端分类接口按 icon 回传
      image: icon || '',
      service_type: serviceType === 'offline' ? 'offline' : 'online',
      sort: parseInt(sort) || 0,
      status: status !== undefined ? parseInt(status) : 1,
      create_time: Math.floor(Date.now() / 1000)
    });

    response.created(res, {
      id: game.id,
      name: game.name,
      icon: game.image,
      description: description || '',
      serviceType: game.service_type,
      sort: game.sort,
      status: game.status,
      createTime: Date.now()
    }, '服务创建成功');
  } catch (error) {
    logger.error('创建游戏错误:', error);
    response.error(res, '创建失败: ' + error.message);
  }
};

const updateGame = async (req, res) => {
  try {
    const game = await Game.findByPk(parseInt(req.params.id));
    if (!game) return response.notFound(res, '服务不存在');

    const { name, icon, sort, status, serviceType } = req.body;
    if (name !== undefined) game.name = name;
    // 图标 URL 与 C 端分类接口共用 xn_game.image
    if (icon !== undefined) game.image = icon;
    if (serviceType !== undefined) game.service_type = serviceType === 'offline' ? 'offline' : 'online';
    if (sort !== undefined) game.sort = parseInt(sort);
    if (status !== undefined) game.status = parseInt(status);

    await game.save();
    response.success(res, {}, '服务更新成功');
  } catch (error) {
    logger.error('更新游戏错误:', error);
    response.error(res, '更新失败: ' + error.message);
  }
};

const updateGameStatus = async (req, res) => {
  try {
    const game = await Game.findByPk(parseInt(req.params.id));
    if (!game) return response.notFound(res, '服务不存在');

    const { status } = req.body;
    if (status === undefined) return response.badRequest(res, '状态不能为空');

    game.status = parseInt(status);
    await game.save();
    response.success(res, { status: game.status }, '状态更新成功');
  } catch (error) {
    logger.error('更新游戏状态错误:', error);
    response.error(res, error.message);
  }
};

const deleteGame = async (req, res) => {
  try {
    const game = await Game.findByPk(parseInt(req.params.id));
    if (!game) return response.notFound(res, '服务不存在');

    await game.destroy();
    response.success(res, {}, '服务删除成功');
  } catch (error) {
    logger.error('删除游戏错误:', error);
    response.error(res, error.message);
  }
};

const getSystemSettings = async (req, res) => {
  try {
    const defaults = {
      siteName: 'eu搭子',
      siteDescription: 'eu搭子 - 专业游戏搭子平台',
      siteKeywords: '搭子,游戏搭子,搭子平台',
      siteLogo: '',
      siteFavicon: '',
      recordNumber: '粤ICP备xxxxxxxx号',
      contactEmail: 'admin@eudazi.com',
      contactPhone: '400-888-8888',
      userDefaultAvatar: '',
      userInitBalance: 0,
      userInitScore: 0,
      withdrawMinAmount: 50,
      withdrawFeeRate: 0.02,
      withdrawAutoApprove: false,
      registerEnabled: true,
      registerNeedPhone: true,
      registerNeedRealName: false,
      // 实名认证总开关与自动通过（提交即认证，跳过人工审核）
      realNameEnabled: true,
      realNameAutoApprove: false,
      reviewContentEnabled: true,
      giftEnabled: true,
      // 礼物分成比例（收礼方所得，0~1），缺省 0.7
      gift_commission_rate: 0.7,
      // 通话搭子分成比例（0~1），缺省 0.7
      call_commission_rate: 0.7,
      // 付费图片/视频发送方分成比例（0~1），缺省 0.7
      media_income_rate: 0.7,
      voiceChatEnabled: false,
      videoChatEnabled: false,
      shareEnabled: true,
      shareRewardEnabled: false,
      shareRewardAmount: 0,
      wechatLoginEnabled: true,
      qqLoginEnabled: true,
      alipayEnabled: true,
      wechatPayEnabled: true
    };

    try {
      const { SystemSettings } = require('../models');
      const rows = await SystemSettings.findAll({ raw: true });
      const dbSettings = {};
      for (const row of rows) {
        let val = row.value;
        if (val === 'true') val = true;
        else if (val === 'false') val = false;
        else if (!isNaN(val) && val !== '' && val !== null) val = Number(val);
        dbSettings[row.key] = val;
      }
      response.success(res, { ...defaults, ...dbSettings });
    } catch (dbErr) {
      logger.error('[DB_CRITICAL] 数据库读取设置失败，使用默认值:', dbErr.message);
      // 审计 B-20：不再把数据库错误信息回传给客户端
      response.success(res, { ...defaults, _dbFallback: true });
    }
  } catch (error) {
    logger.error('获取系统设置错误:', error);
    response.error(res, error.message);
  }
};

// 审计 B-09：写入键必须收敛在白名单内，否则可注入任意配置键操控业务逻辑
// （例如覆盖 order_commission_rate 影响分账）。白名单来自 getSystemSettings 的 defaults
// 以及服务层实际读取的键。
const ALLOWED_SETTING_KEYS = new Set([
  'siteName', 'siteDescription', 'siteKeywords', 'siteLogo', 'siteFavicon',
  'recordNumber', 'contactEmail', 'contactPhone', 'userDefaultAvatar',
  'userInitBalance', 'userInitScore', 'withdrawMinAmount', 'withdrawFeeRate',
  'withdrawAutoApprove', 'registerEnabled', 'registerNeedPhone', 'registerNeedRealName',
  'realNameEnabled', 'realNameAutoApprove',
  'reviewContentEnabled', 'giftEnabled', 'voiceChatEnabled', 'videoChatEnabled',
  'shareEnabled', 'shareRewardEnabled', 'shareRewardAmount',
  'wechatLoginEnabled', 'qqLoginEnabled', 'alipayEnabled', 'wechatPayEnabled',
  // 服务层读取的键
  'order_commission_rate', 'reserve_commission_rate', 'gift_commission_rate', 'call_commission_rate', 'media_income_rate', 'download_config',
  // 推荐热门（上热门）每小时金币单价（JSON：场景 → 金币/小时）
  'recommend_boost_hour_prices'
]);

const updateSystemSettings = async (req, res) => {
  try {
    const settings = req.body;
    const { SystemSettings } = require('../models');
    const { normalizeHourPrices, PRICE_SETTING_KEY } = require('../services/recommendBoostService');

    const booleanKeys = ['registerEnabled', 'registerNeedPhone', 'registerNeedRealName',
      'realNameEnabled', 'realNameAutoApprove',
      'reviewContentEnabled', 'giftEnabled', 'voiceChatEnabled', 'videoChatEnabled',
      'shareEnabled', 'shareRewardEnabled', 'withdrawAutoApprove',
      'wechatLoginEnabled', 'qqLoginEnabled', 'alipayEnabled', 'wechatPayEnabled'];

    const rejected = [];
    for (const [key, value] of Object.entries(settings)) {
      if (!ALLOWED_SETTING_KEYS.has(key)) {
        rejected.push(key);
        continue;
      }
      let val = String(value);
      if (booleanKeys.includes(key)) {
        val = value === true || value === 'true' ? 'true' : 'false';
      } else if (key === PRICE_SETTING_KEY) {
        // 单价配置：对象或 JSON 字符串都接受，非法值回落默认单价后统一存 JSON
        val = JSON.stringify(normalizeHourPrices(value));
      }
      await SystemSettings.upsert({ key, value: val, group: 'system' });
    }

    if (rejected.length) {
      logger.warn('[settings] 忽略未授权的配置键:', rejected.join(', '));
    }

    response.success(res, settings, rejected.length
      ? '系统设置保存成功（已忽略未授权键: ' + rejected.join(', ') + '）'
      : '系统设置保存成功');
  } catch (error) {
    logger.error('更新系统设置错误:', error);
    response.error(res, error.message);
  }
};

// 运营推荐位：推荐用户ID有序列表按场景分键存于 xn_system_settings，
// 键名映射与 gamesService 保持一致（C 端 /api/games/companions?scene=xxx 消费）
const { RECOMMEND_SCENE_KEYS } = require('../services/gamesService');
const { isVipActive } = require('../utils/vipStatus');
const HOME_RECOMMEND_MAX = 100;

// scene → 存储键；默认 recommend（首页热门推荐），非法 scene 返回 null
const resolveRecommendKey = (scene) => RECOMMEND_SCENE_KEYS[scene || 'recommend'] || null;

const getHomeRecommend = async (req, res) => {
  try {
    const key = resolveRecommendKey(req.query.scene);
    if (!key) return response.badRequest(res, '不支持的推荐场景');
    const { SystemSettings } = require('../models');
    const { normalizeRecommendEntries } = require('../utils/recommendConfig');
    const row = await SystemSettings.findOne({ where: { key } });
    // 兼容历史纯数字数组；已过期的运营推荐位在这里就不返回
    const entries = normalizeRecommendEntries(row && row.value);
    const ids = entries.map(item => item.userId);
    const expireMap = new Map(entries.map(item => [item.userId, item.expireTime]));

    const users = ids.length
      ? await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'nickname', 'avatar', 'city', 'vip', 'vip_expire_time'], raw: true })
      : [];
    // 搭子档案带出标签与价格，管理端表格直接展示
    const profiles = ids.length
      ? await CompanionProfile.findAll({ where: { user_id: { [Op.in]: ids }, status: 2 } })
      : [];
    const profileMap = new Map();
    for (const p of profiles) {
      const key = Number(p.user_id);
      const existing = profileMap.get(key);
      if (!existing || (existing.service_type !== 'online' && p.service_type === 'online')) profileMap.set(key, p);
    }
    const userMap = new Map(users.map(u => [Number(u.id), u]));
    // 按配置顺序返回；已删除的用户自动剔除
    const list = ids.filter(id => userMap.has(id)).map(id => {
      const u = userMap.get(id);
      const p = profileMap.get(id);
      return {
        userId: id,
        nickname: u.nickname || '',
        avatar: u.avatar || '',
        tags: p && p.tags ? p.tags.split(',') : [],
        price: p ? Number(p.price) : 0,
        expireTime: expireMap.get(id) || 0,
        vip: isVipActive(u)
      };
    });
    response.success(res, { userIds: ids, entries, list });
  } catch (error) {
    logger.error('获取首页推荐配置错误:', error);
    response.error(res, error.message);
  }
};

const updateHomeRecommend = async (req, res) => {
  try {
    const key = resolveRecommendKey((req.body || {}).scene);
    if (!key) return response.badRequest(res, '不支持的推荐场景');
    const { SystemSettings } = require('../models');
    const { buildRecommendEntries } = require('../utils/recommendConfig');
    // 新格式 entries=[{userId, durationHours|expireTime}]；旧格式 userIds 仍兼容
    const raw = (req.body || {}).entries !== undefined ? req.body.entries : req.body.userIds;
    if (!Array.isArray(raw)) {
      return response.badRequest(res, 'entries 必须为数组');
    }
    // 去重 + 收敛为正整数，避免脏数据进入配置
    const entries = buildRecommendEntries(raw).slice(0, HOME_RECOMMEND_MAX);
    await SystemSettings.upsert({ key, value: JSON.stringify(entries), group: 'recommend' });
    response.success(res, { userIds: entries.map(item => item.userId), entries }, '保存成功');
  } catch (error) {
    logger.error('更新首页推荐配置错误:', error);
    response.error(res, error.message);
  }
};

const getDashboardStats = async (req, res) => {
  try {
    const today = new Date();
    const todayStart = Math.floor(new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() / 1000);
    
    const totalUsers = await User.count();
    const todayUsers = await User.count({ where: { create_time: { [Op.gte]: todayStart } } });
    
    const totalOrders = await GameOrder.count();
    const todayOrders = await GameOrder.count({ where: { create_time: { [Op.gte]: todayStart } } });
    
    const totalWithdraws = await Withdraw.sum('money') || 0;
    const pendingWithdraws = await Withdraw.count({ where: { is_check: 0 } });
    
    const totalGifts = await GiftLog.sum('totalmoney') || 0;
    const totalPosts = await Post.count();

    // 收入口径与趋势图一致：已接单(1) / 进行中(2) 视为已支付订单金额
    const paidOrderStatus = { [Op.in]: [1, 2] };
    const [todayIncome, totalIncome] = await Promise.all([
      GameOrder.sum('amount', { where: { status: paidOrderStatus, create_time: { [Op.gte]: todayStart } } }),
      GameOrder.sum('amount', { where: { status: paidOrderStatus } })
    ]);
    
    response.success(res, {
      totalUsers: totalUsers || 0,
      todayUsers: todayUsers || 0,
      totalOrders: totalOrders || 0,
      todayOrders: todayOrders || 0,
      todayIncome: parseFloat(todayIncome) || 0,
      totalIncome: parseFloat(totalIncome) || 0,
      totalWithdraws: parseFloat(totalWithdraws) || 0,
      pendingWithdraws: pendingWithdraws || 0,
      totalGifts: parseFloat(totalGifts) || 0,
      totalPosts: totalPosts || 0
    });
  } catch (error) {
    logger.error('获取仪表板统计错误:', error);
    return response.dbError(res, '获取仪表板统计', error.message);
  }
};

// 控制台趋势：近 N 天每日新增用户数与已支付订单金额（默认 7 天，最多 30 天）
const getDashboardTrend = async (req, res) => {
  try {
    const sequelize = require('../config/mysql');
    const requested = parseInt(req.query.days, 10);
    const days = Math.min(Math.max(Number.isFinite(requested) ? requested : 7, 1), 30);

    const today = new Date();
    const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
    const startSec = Math.floor(startDate.getTime() / 1000);

    const [userRows, incomeRows] = await Promise.all([
      sequelize.query(
        "SELECT DATE_FORMAT(FROM_UNIXTIME(create_time), '%Y-%m-%d') AS day, COUNT(*) AS total " +
        'FROM xn_user WHERE create_time >= ? GROUP BY day ORDER BY day',
        { replacements: [startSec], type: sequelize.QueryTypes.SELECT }
      ),
      sequelize.query(
        "SELECT DATE_FORMAT(FROM_UNIXTIME(create_time), '%Y-%m-%d') AS day, COALESCE(SUM(amount), 0) AS total " +
        'FROM xn_game_order WHERE create_time >= ? AND status IN (1, 2) GROUP BY day ORDER BY day',
        { replacements: [startSec], type: sequelize.QueryTypes.SELECT }
      )
    ]);

    const usersByDay = {};
    (userRows || []).forEach((row) => { usersByDay[row.day] = Number(row.total) || 0; });
    const incomeByDay = {};
    (incomeRows || []).forEach((row) => { incomeByDay[row.day] = Number(row.total) || 0; });

    const pad = (n) => String(n).padStart(2, '0');
    const dates = [];
    const newUsers = [];
    const income = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      dates.push(`${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
      newUsers.push(usersByDay[key] || 0);
      income.push(Math.round((incomeByDay[key] || 0) * 100) / 100);
    }

    response.success(res, { days, dates, newUsers, income });
  } catch (error) {
    logger.error('获取控制台趋势错误:', error);
    return response.dbError(res, '获取控制台趋势', error.message);
  }
};

// 财务管理相关函数
const getFinanceStats = async (req, res) => {
  try {
    const sequelize = require('../config/mysql');
    const todayStart = Math.floor(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime() / 1000);
    const [totalRecharge, todayRecharge, rechargeCount, withdrawMoney, withdrawCount, pendingWithdraw, totalGift, totalOrder, totalVip, totalCard] = await Promise.all([
      OrderChong.sum('amount', { where: { status: 1 } }),
      OrderChong.sum('amount', { where: { status: 1, pay_time: { [Op.gte]: todayStart } } }),
      OrderChong.count({ where: { status: 1 } }),
      Withdraw.sum('amount', { where: { status: 1 } }),
      Withdraw.count({ where: { status: 1 } }),
      Withdraw.count({ where: { status: 0 } }),
      sequelize.query("SELECT COALESCE(SUM(totalmoney),0) AS v FROM xn_gift_log", { type: sequelize.QueryTypes.SELECT }).then(r => r[0].v).catch(err => { logger.error('财务统计-礼物汇总查询失败:', err.message); return 0; }),
      GameOrder.sum('amount'),
      sequelize.query("SELECT COALESCE(SUM(price),0) AS v FROM xn_vip_order WHERE status = 1", { type: sequelize.QueryTypes.SELECT }).then(r => r[0].v).catch(err => { logger.error('财务统计-VIP汇总查询失败:', err.message); return 0; }),
      sequelize.query("SELECT COALESCE(SUM(value),0) AS v FROM xn_card WHERE status = 1", { type: sequelize.QueryTypes.SELECT }).then(r => r[0].v).catch(err => { logger.error('财务统计-卡密汇总查询失败:', err.message); return 0; })
    ]);

    response.success(res, {
      totalRecharge: parseFloat(totalRecharge) || 0,
      todayRecharge: parseFloat(todayRecharge) || 0,
      rechargeCount: rechargeCount || 0,
      totalWithdraw: parseFloat(withdrawMoney) || 0,
      withdrawCount: withdrawCount || 0,
      pendingWithdraw: pendingWithdraw || 0,
      totalGift: parseFloat(totalGift) || 0,
      totalOrder: parseFloat(totalOrder) || 0,
      totalVip: parseFloat(totalVip) || 0,
      totalCard: parseFloat(totalCard) || 0
    });
  } catch (error) {
    logger.error('获取财务统计错误:', error);
    return response.dbError(res, '获取财务统计', error.message);
  }
};

// 虚拟用户管理相关函数
const virtualUserService = require('../services/virtualUserService');
const { VirtualChatHistory } = require('../models');

const getVirtualUserList = async (req, res) => {
  try {
    const result = await virtualUserService.getAllVirtualUsers(req.query);
    response.success(res, result);
  } catch (error) {
    logger.error(`获取虚拟用户列表失败: ${error.message}`);
    response.error(res, error.message);
  }
};

const getVirtualUserDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await virtualUserService.getVirtualUserById(parseInt(id));
    response.success(res, result);
  } catch (error) {
    logger.error(`获取虚拟用户详情失败: ${error.message}`);
    response.notFound(res, error.message);
  }
};

const createVirtualUser = async (req, res) => {
  try {
    const data = { ...req.body };
    if (!data.name) {
      return response.badRequest(res, '姓名不能为空');
    }
    const result = await virtualUserService.createVirtualUser(data);
    response.created(res, result, '虚拟用户创建成功');
  } catch (error) {
    logger.error(`创建虚拟用户失败: ${error.message}`);
    response.unprocessableEntity(res, error.message);
  }
};

const updateVirtualUser = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await virtualUserService.updateVirtualUser(parseInt(id), req.body);
    response.success(res, result, '虚拟用户更新成功');
  } catch (error) {
    logger.error(`更新虚拟用户失败: ${error.message}`);
    response.unprocessableEntity(res, error.message);
  }
};

const deleteVirtualUser = async (req, res) => {
  try {
    const { id } = req.params;
    await virtualUserService.deleteVirtualUser(parseInt(id));
    response.success(res, {}, '虚拟用户删除成功');
  } catch (error) {
    logger.error(`删除虚拟用户失败: ${error.message}`);
    response.notFound(res, error.message);
  }
};

const toggleVirtualUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const result = await virtualUserService.updateVirtualUser(parseInt(id), { status });
    response.success(res, result, `虚拟用户已${status === 1 ? '启用' : '禁用'}`);
  } catch (error) {
    logger.error(`更新虚拟用户状态失败: ${error.message}`);
    response.notFound(res, error.message);
  }
};

const getVirtualUserChatHistory = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, pageSize = 20, type, userId } = req.query;
    const offset = (page - 1) * pageSize;

    const where = { virtual_user_id: parseInt(id) };
    if (type !== undefined && type !== '') {
      where.type = parseInt(type);
    }
    if (userId !== undefined && userId !== '') {
      where.user_id = parseInt(userId);
    }

    const { count, rows } = await VirtualChatHistory.findAndCountAll({
      where,
      offset,
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    });

    const totalPages = Math.ceil(count / pageSize);
    response.success(res, {
      list: rows,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total: count,
        totalPages
      }
    });
  } catch (error) {
    logger.error(`获取虚拟用户聊天记录失败: ${error.message}`);
    response.error(res, error.message);
  }
};

// 礼物管理相关函数
const { Gift } = require('../models');

const getGiftList = async (req, res) => {
  try {
    const { Gift } = require('../models');
    const { page = 1, pageSize = 20, keyword, status } = req.query;
    const offset = (page - 1) * pageSize;
    
    const where = {};
    if (keyword) {
      where.title = keyword;
    }
    if (status !== undefined && status !== '') {
      where.status = status;
    }
    
    const { count, rows } = await Gift.findAndCountAll({
      where,
      offset,
      limit: parseInt(pageSize),
      order: [['sort', 'ASC']]
    });
    
    const totalPages = Math.ceil(count / pageSize);
    const { toFullUrl } = require('../utils/url');
    const list = rows.map(g => {
      const d = g.toJSON();
      d.image = toFullUrl(d.image);
      d.svga = toFullUrl(d.svga);
      return d;
    });
    response.success(res, {
      list,
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total: count,
        totalPages
      }
    });
  } catch (error) {
    logger.error(`获取礼物列表失败: ${error.message}`);
    response.error(res, error.message);
  }
};

const getGiftDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const gift = await Gift.findByPk(parseInt(id));
    
    if (!gift) {
      return response.notFound(res, '礼物不存在');
    }
    
    response.success(res, gift);
  } catch (error) {
    logger.error(`获取礼物详情失败: ${error.message}`);
    response.error(res, error.message);
  }
};

const createGift = async (req, res) => {
  try {
    const { title, image, svga, money, type, is_vip, tian, status, sort } = req.body;
    
    if (!title || !image || money === undefined) {
      return response.unprocessableEntity(res, '礼物名称、图片和价格不能为空');
    }
    
    const gift = await Gift.create({
      title,
      image,
      svga: svga || '',
      money: parseFloat(money),
      type: parseInt(type) || 0,
      is_vip: parseInt(is_vip) || 0,
      tian: parseInt(tian) || 0,
      status: status !== undefined ? parseInt(status) : 1,
      sort: parseInt(sort) || 0
    });
    
    response.created(res, gift, '礼物创建成功');
  } catch (error) {
    logger.error(`创建礼物失败: ${error.message}`);
    response.unprocessableEntity(res, error.message);
  }
};

const updateGift = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, image, svga, money, type, is_vip, tian, status, sort } = req.body;
    
    const gift = await Gift.findByPk(parseInt(id));
    if (!gift) {
      return response.notFound(res, '礼物不存在');
    }
    
    const updateData = {};
    if (title !== undefined) updateData.title = title;
    if (image !== undefined) updateData.image = image;
    if (svga !== undefined) updateData.svga = svga;
    if (money !== undefined) updateData.money = parseFloat(money);
    if (type !== undefined) updateData.type = type;
    if (is_vip !== undefined) updateData.is_vip = is_vip;
    if (tian !== undefined) updateData.tian = tian;
    if (status !== undefined) updateData.status = status;
    if (sort !== undefined) updateData.sort = sort;
    
    await Gift.update(updateData, { where: { id: parseInt(id) } });
    
    const updatedGift = await Gift.findByPk(parseInt(id));
    response.success(res, updatedGift, '礼物更新成功');
  } catch (error) {
    logger.error(`更新礼物失败: ${error.message}`);
    response.unprocessableEntity(res, error.message);
  }
};

const deleteGift = async (req, res) => {
  try {
    const { id } = req.params;
    
    const gift = await Gift.findByPk(parseInt(id));
    if (!gift) {
      return response.notFound(res, '礼物不存在');
    }
    
    await Gift.destroy({ where: { id: parseInt(id) } });
    response.success(res, {}, '礼物删除成功');
  } catch (error) {
    logger.error(`删除礼物失败: ${error.message}`);
    response.error(res, error.message);
  }
};

// ==================== 搭子申请管理 ====================
// 已对接 CompanionProfile / xn_companion_profile 数据表

// 补全申请人的昵称/头像与游戏名，避免后台只看到一串 ID 无法审核
const loadCompanionRefs = async (rows) => {
  const gameIds = [...new Set(rows.map(r => Number(r.game_id)).filter(Boolean))];
  const userIds = [...new Set(rows.map(r => Number(r.user_id)).filter(Boolean))];
  const [gameList, userList] = await Promise.all([
    gameIds.length ? Game.findAll({ where: { id: gameIds }, attributes: ['id', 'name'] }) : [],
    userIds.length ? User.findAll({ where: { id: userIds }, attributes: ['id', 'nickname', 'avatar'] }) : []
  ]);
  return {
    gameMap: new Map((gameList || []).map(g => [Number(g.id), g.name])),
    userMap: new Map((userList || []).map(u => [Number(u.id), u]))
  };
};

const mapCompanionApplication = (cp, refs) => {
  const user = refs.userMap.get(Number(cp.user_id));
  return {
    id: cp.id,
    userId: cp.user_id,
    userName: user?.nickname || '',
    userAvatar: user?.avatar || '',
    gameId: cp.game_id,
    gameName: refs.gameMap.get(Number(cp.game_id)) || '',
    serviceType: cp.service_type === 'offline' ? 'offline' : 'online',
    price: cp.price ? parseFloat(cp.price) : 0,
    description: cp.description || '',
    tags: cp.tags || '',
    icon: cp.icon || '',
    voiceIntro: cp.voice_intro || '',
    voiceTime: cp.voice_time || 0,
    city: cp.city || '',
    skillLevel: cp.skill_level || '',
    zone: cp.zone || '',
    position: cp.position || '',
    playType: cp.play_type || '',
    status: Number(cp.status),
    approveTime: cp.approve_time,
    rejectReason: cp.reject_reason || '',
    createTime: cp.create_time ? cp.create_time * 1000 : Date.now()
  };
};

// 全局「暂停业务申请」开关：只控制是否接收用户新的入驻申请，
// 不改变已通过搭子的状态，已通过的搭子仍可正常接单。
const COMPANION_PAUSE_ALL_KEY = 'companionAllPaused';

// 管理端强操作留痕：写库失败不阻断业务，只记 error 日志
const recordAdminOperation = async (req, { action, target = '', detail = '' }) => {
  try {
    const { AdminOperationLog } = require('../models');
    const admin = req.admin || {};
    await AdminOperationLog.create({
      admin_id: Number(admin.id) || 0,
      admin_name: String(admin.username || admin.name || (admin.id ? '' : 'admin')).slice(0, 64),
      action: String(action || '').slice(0, 64),
      target: String(target || '').slice(0, 64),
      detail: String(detail || '').slice(0, 500),
      ip: String(req.ip || '').slice(0, 45),
      create_time: Math.floor(Date.now() / 1000)
    });
  } catch (error) {
    logger.error('[adminOperationLog] 写入操作日志失败:', error.message);
  }
};

const getAdminOperationLogs = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, action } = req.query;
    const { AdminOperationLog } = require('../models');
    const where = {};
    if (action) where.action = String(action);

    const { count, rows } = await AdminOperationLog.findAndCountAll({
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC'], ['id', 'DESC']]
    });

    response.success(res, {
      list: rows.map(row => ({
        id: row.id,
        adminId: row.admin_id,
        adminName: row.admin_name || (row.admin_id ? '' : 'admin'),
        action: row.action,
        target: row.target || '',
        detail: row.detail || '',
        ip: row.ip || '',
        createTime: row.create_time ? row.create_time * 1000 : 0
      })),
      pagination: {
        page: parseInt(page),
        pageSize: parseInt(pageSize),
        total: count,
        totalPages: Math.max(1, Math.ceil(count / parseInt(pageSize)))
      }
    });
  } catch (error) {
    logger.error('获取操作日志错误:', error);
    response.error(res, error.message);
  }
};

const getCompanionGlobalStatus = async (req, res) => {
  try {
    const { SystemSettings } = require('../models');
    const row = await SystemSettings.findOne({ where: { key: COMPANION_PAUSE_ALL_KEY } });
    response.success(res, { paused: String(row?.value) === 'true' });
  } catch (error) {
    logger.error('获取全部业务暂停状态错误:', error);
    response.error(res, error.message);
  }
};

const setCompanionGlobalStatus = async (req, res) => {
  try {
    const paused = req.body?.paused === true || req.body?.paused === 'true';
    const { SystemSettings } = require('../models');

    await SystemSettings.upsert({ key: COMPANION_PAUSE_ALL_KEY, value: paused ? 'true' : 'false', group: 'system' });

    await recordAdminOperation(req, {
      action: paused ? 'companion_global_pause' : 'companion_global_resume',
      target: 'companion',
      detail: paused ? '开启业务申请暂停：不再接收新的入驻申请' : '关闭业务申请暂停：恢复接收入驻申请'
    });

    response.success(res, { paused }, paused ? '已暂停业务申请' : '已恢复业务申请');
  } catch (error) {
    logger.error('切换业务申请暂停状态错误:', error);
    response.error(res, error.message);
  }
};

const getCompanionApplicationList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20, keyword, status } = req.query;
    const where = {};
    if (status !== undefined && status !== '') where.status = parseInt(status);

    let queryOptions = {
      where,
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    };

    if (keyword) {
      const { Op } = require('sequelize');
      where.tags = { [Op.like]: `%${keyword}%` };
    }

    try {
      const { count, rows } = await CompanionProfile.findAndCountAll(queryOptions);
      const refs = await loadCompanionRefs(rows);
      const list = rows.map(cp => mapCompanionApplication(cp, refs));

      response.success(res, {
        list,
        pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count, totalPages: Math.ceil(count / parseInt(pageSize)) }
      });
    } catch (dbErr) {
      logger.error('[DB] CompanionProfile 查询失败:', dbErr.message);
      return dbErrorResponse(res, '获取搭子申请列表', dbErr);
    }
  } catch (error) {
    logger.error('获取服务申请列表错误:', error);
    response.error(res, error.message);
  }
};

const getCompanionApplicationDetail = async (req, res) => {
  try {
    const cp = await CompanionProfile.findByPk(parseInt(req.params.id));
    if (!cp) return response.notFound(res, '申请不存在');

    const refs = await loadCompanionRefs([cp]);
    response.success(res, mapCompanionApplication(cp, refs));
  } catch (error) {
    logger.error('获取服务申请详情错误:', error);
    response.error(res, error.message);
  }
};

const approveCompanionApplication = async (req, res) => {
  try {
    const cp = await CompanionProfile.findByPk(parseInt(req.params.id));
    if (!cp) return response.notFound(res, '申请不存在');

    await cp.update({
      // 全仓口径：1=审核中、2=接单中（审核通过）、3=已暂停；审核通过必须写 2，
      // 否则 getCompanions 的 status=2 过滤看不到该搭子、C 端仍显示审核中。
      status: 2,
      approve_time: Math.floor(Date.now() / 1000)
    });

    response.success(res, {}, '审核通过成功');
  } catch (error) {
    logger.error('审核通过错误:', error);
    response.error(res, error.message);
  }
};

const rejectCompanionApplication = async (req, res) => {
  try {
    const cp = await CompanionProfile.findByPk(parseInt(req.params.id));
    if (!cp) return response.notFound(res, '申请不存在');

    const { reason } = req.body;
    await cp.update({
      // 拒绝回到 0（C 端以「0 + 有 gameId」判定未通过并允许重新申请）；不能写 2，
      // 2 在 C 端/列表代表审核通过，会导致被拒用户显示已通过且无法重新申请。
      status: 0,
      reject_reason: String(reason || '').trim().slice(0, 255),
      approve_time: Math.floor(Date.now() / 1000)
    });

    response.success(res, {}, '审核拒绝成功');
  } catch (error) {
    logger.error('审核拒绝错误:', error);
    response.error(res, error.message);
  }
};

// 已通过 ↔ 已暂停接单：后台直接管控该搭子是否继续接单（3 时 C 端搭子列表不再展示）
const setCompanionApplicationStatus = async (req, res, status, message) => {
  try {
    const cp = await CompanionProfile.findByPk(parseInt(req.params.id));
    if (!cp) return response.notFound(res, '申请不存在');

    const current = Number(cp.status);
    if (status === 3 && current !== 2) return response.badRequest(res, '只有已通过的申请才能暂停接单');
    if (status === 2 && current !== 3) return response.badRequest(res, '只有已暂停的申请才能恢复接单');

    await cp.update({ status, update_time: Math.floor(Date.now() / 1000) });
    response.success(res, {}, message);
  } catch (error) {
    logger.error('更新服务申请接单状态错误:', error);
    response.error(res, error.message);
  }
};

const pauseCompanionApplication = (req, res) => setCompanionApplicationStatus(req, res, 3, '已暂停接单');

const resumeCompanionApplication = (req, res) => setCompanionApplicationStatus(req, res, 2, '已恢复接单');

const deleteCompanionApplication = async (req, res) => {
  try {
    const cp = await CompanionProfile.findByPk(parseInt(req.params.id));
    if (!cp) return response.notFound(res, '申请不存在');

    await cp.destroy();
    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除服务申请错误:', error);
    response.error(res, error.message);
  }
};

// ==================== 卡密管理 ====================
// 注意: 卡密功能已对接 Card 模型数据库

const { Card } = require('../models');

// 卡号/卡密密码取样字符集：去掉 I O（与 1 0 易混淆）后共 32 个字符。
const CARD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// 逐字符用 crypto.randomInt 取样：crypto.randomInt(n) 本身即拒绝采样，无取模偏置。
const randomFromAlphabet = (alphabet, length) => {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet.charAt(crypto.randomInt(alphabet.length));
  }
  return out;
};


const getCardList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20 } = req.query;

    const { count, rows } = await Card.findAndCountAll({
      offset: (parseInt(page) - 1) * parseInt(pageSize),
      limit: parseInt(pageSize),
      order: [['create_time', 'DESC']]
    });
    
    response.success(res, {
      list: rows.map(c => ({
        id: c.id,
        cardNo: c.card_no,
        // B-10：库里是密文（存量明文行由 decryptField 原样返回）
        cardPwd: pii.decryptField(c.card_password),
        cardKey: c.card_key || '',
        faceValue: parseFloat(c.value) || 0,
        coinAmount: parseInt(c.coin_amount) || 0,
        type: c.type || 1,
        status: c.status,
        useTime: c.use_time || 0,
        useUserId: c.use_user_id || 0,
        adminId: c.admin_id || 0,
        adminName: c.admin_name || '',
        createTime: c.create_time || 0
      })),
      pagination: { page: parseInt(page), pageSize: parseInt(pageSize), total: count }
    });
  } catch (error) {
    logger.error('获取卡密列表错误:', error);
    return dbErrorResponse(res, '获取卡密列表', error);
  }
};

const createCard = async (req, res) => {
  try {
    const { faceValue, coinAmount, count = 1, adminId = 0, adminName = '' } = req.body;
    if (!faceValue || faceValue <= 0) return response.badRequest(res, '请输入有效面值');
    const genCount = Math.min(parseInt(count) || 1, 100);

    // 审计 C-3：卡号/密码/密钥是唯一的兑现凭证，必须用密码学安全随机数生成。
    //   原实现三处都用 Math.random（32bit 内部状态、可被复现），且卡号还以 Date.now() 开头
    //   —— 已知发卡时间即可把卡号空间缩到几个随机字符，配合原先不校验密码的核销逻辑等于可预测资产。
    //   统一改用 crypto.randomInt 逐字符取样；卡号与密码用去掉易混淆 I/O 的 32 字符集，密钥用 25 位数字。
    const generateCardNo = () => `DK${randomFromAlphabet(CARD_ALPHABET, 14)}`;
    const generateCardPwd = () => randomFromAlphabet(CARD_ALPHABET, 12);
    const generateCardKey = () => randomFromAlphabet('0123456789', 25);

    const createdCards = [];
    const now = Math.floor(Date.now() / 1000);

    for (let i = 0; i < genCount; i++) {
      // 卡号与 25 位密钥都必须全局唯一；冲突则整组重新生成
      let cardNo = generateCardNo();
      let cardKey = generateCardKey();
      for (let retry = 0; retry < 5; retry++) {
        const dup = await Card.findOne({
          where: { [Op.or]: [{ card_no: cardNo }, { card_key: cardKey }] }
        });
        if (!dup) break;
        cardNo = generateCardNo();
        cardKey = generateCardKey();
      }
      const cardPwd = generateCardPwd();
      const card = await Card.create({
        card_no: cardNo,
        // B-10：密码静态加密落库；返回给发卡方的仍是刚生成的明文（见 createdCards）
        card_password: pii.encryptField(cardPwd),
        card_key: cardKey,
        value: parseFloat(faceValue),
        coin_amount: parseInt(coinAmount) || 0,
        type: 1,
        status: 0,
        admin_id: adminId ? parseInt(adminId) : null,
        admin_name: adminName || null,
        create_time: now
      });
      createdCards.push({
        id: card.id,
        cardKey,
        cardNo: card.card_no,
        // 明文来自生成变量而不是落库行——落库值是密文，展示密文会让发卡方无法交付
        cardPwd,
        faceValue: parseFloat(card.value) || parseFloat(faceValue),
        coinAmount: parseInt(card.coin_amount) || 0
      });
    }

    response.success(res, { list: createdCards }, `成功生成 ${genCount} 张卡密`);
  } catch (error) {
    logger.error('生成卡密错误:', error);
    response.error(res, `生成卡密失败: ${error.message}`);
  }
};

const deleteCard = async (req, res) => {
  try {
    const { id } = req.params;

    const card = await Card.findByPk(parseInt(id));
    if (!card) return response.notFound(res, '卡密不存在');
    if (card.status !== 0) return response.badRequest(res, '只能删除未使用的卡密');
    await card.destroy();

    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除卡密错误:', error);
    response.error(res, `删除卡密失败: ${error.message}`);
  }
};

// 批量清除卡密：支持按状态 / 负责管理员 / 创建时间 筛选
const clearCards = async (req, res) => {
  try {
    const { status, adminId, beforeTime } = req.body;
    const where = {};

    // status: 0 未使用 / 1 已使用 / 2 已过期；不传或为 -1/空 表示全部
    if (status !== undefined && status !== null && status !== '' && parseInt(status) !== -1) {
      where.status = parseInt(status);
    }
    if (adminId && parseInt(adminId) !== 0) {
      where.admin_id = parseInt(adminId);
    }
    if (beforeTime) {
      where.create_time = { [Op.lt]: parseInt(beforeTime) };
    }

    const count = await Card.count({ where });
    if (!count) return response.success(res, { count: 0 }, '没有符合条件的卡密可清除');

    await Card.destroy({ where });
    response.success(res, { count }, `已清除 ${count} 张卡密`);
  } catch (error) {
    logger.error('清除卡密错误:', error);
    response.error(res, `清除卡密失败: ${error.message}`);
  }
};

// 卡密分配用：返回可选的负责管理员列表（含管理员账号与角色账号）
const getCardAdminOptions = async (req, res) => {
  try {
    const [admins, roles] = await Promise.all([
      Admin.findAll({
        where: { status: 1 },
        attributes: ['id', 'username', 'nickname'],
        order: [['id', 'ASC']]
      }),
      AdminRole.findAll({
        where: {
          status: 1,
          username: { [Op.ne]: null, [Op.ne]: '' }
        },
        attributes: ['id', 'username', 'name'],
        order: [['id', 'ASC']]
      })
    ]);
    const list = [];
    admins.forEach(a => {
      list.push({ id: a.id, username: a.username, name: a.nickname || a.username, type: 'admin' });
    });
    roles.forEach(r => {
      // 角色账号 id 加偏移（100000+），避免与管理员账号 id 冲突
      list.push({ id: 100000 + r.id, username: r.username, name: r.name || r.username, type: 'role' });
    });
    response.success(res, { list });
  } catch (error) {
    logger.error('获取卡密管理员选项错误:', error);
    response.error(res, `获取管理员列表失败: ${error.message}`);
  }
};

const getCardAdminStats = async (req, res) => {
  try {
    // 1. 按管理员汇总卡密数量
    const adminRows = await Card.findAll({
      attributes: [
        'admin_id',
        [fn('MAX', col('admin_name')), 'admin_name'],
        [fn('COUNT', col('id')), 'total'],
        [literal('SUM(status = 0)'), 'unused'],
        [literal('SUM(status = 1)'), 'used'],
        [literal('SUM(status = 2)'), 'expired']
      ],
      where: { admin_id: { [Op.ne]: null } },
      group: ['admin_id'],
      order: [[fn('COUNT', col('id')), 'DESC']],
      raw: true
    });

    // 2. 按管理员 + 面值/金币数 + 状态分组统计类型
    const typeRows = await Card.findAll({
      attributes: [
        'admin_id',
        'value',
        'coin_amount',
        'status',
        [fn('COUNT', col('id')), 'cnt']
      ],
      where: { admin_id: { [Op.ne]: null } },
      group: ['admin_id', 'value', 'coin_amount', 'status'],
      raw: true
    });

    const typeMap = {};
    (typeRows || []).forEach(r => {
      const aKey = String(r.admin_id);
      if (!typeMap[aKey]) typeMap[aKey] = {};
      const tKey = `${r.value}|${r.coin_amount}`;
      if (!typeMap[aKey][tKey]) {
        typeMap[aKey][tKey] = { faceValue: parseFloat(r.value) || 0, coinAmount: parseInt(r.coin_amount) || 0, total: 0, unused: 0, used: 0, expired: 0 };
      }
      const cnt = parseInt(r.cnt) || 0;
      const item = typeMap[aKey][tKey];
      item.total += cnt;
      const st = parseInt(r.status);
      if (st === 0) item.unused += cnt;
      else if (st === 1) item.used += cnt;
      else if (st === 2) item.expired += cnt;
    });

    // 3. 管理员池：管理员账号 + 角色账号（与发卡时的「负责管理员」下拉一致）。
    //    没有密卡的管理员也返回，统计值全为 0，避免列表在无卡密时整块空白。
    const [admins, roles] = await Promise.all([
      Admin.findAll({ attributes: ['id', 'username', 'nickname'], raw: true }),
      AdminRole.findAll({
        where: { username: { [Op.ne]: null, [Op.ne]: '' } },
        attributes: ['id', 'username', 'name'],
        raw: true
      })
    ]);

    const pool = new Map();
    (admins || []).forEach(a => {
      pool.set(String(a.id), {
        adminId: a.id,
        adminName: a.nickname || a.username || '',
        username: a.username || '',
        nickname: a.nickname || ''
      });
    });
    (roles || []).forEach(r => {
      // 角色账号 id 加偏移（100000+），与发卡下拉里的 id 口径保持一致
      const id = 100000 + Number(r.id);
      pool.set(String(id), {
        adminId: id,
        adminName: r.name || r.username || '',
        username: r.username || '',
        nickname: r.name || ''
      });
    });
    // 卡密记录里出现、但账号已被删除的管理员也保留，避免历史数据凭空消失
    (adminRows || []).forEach(r => {
      if (!pool.has(String(r.admin_id))) {
        pool.set(String(r.admin_id), {
          adminId: r.admin_id,
          adminName: r.admin_name || '',
          username: '',
          nickname: ''
        });
      }
    });

    const statsMap = new Map((adminRows || []).map(r => [String(r.admin_id), r]));

    const list = Array.from(pool.values()).map(a => {
      const r = statsMap.get(String(a.adminId)) || {};
      return {
        ...a,
        total: parseInt(r.total) || 0,
        unused: parseInt(r.unused) || 0,
        used: parseInt(r.used) || 0,
        expired: parseInt(r.expired) || 0,
        types: Object.values(typeMap[String(a.adminId)] || {}).sort((x, y) => x.faceValue - y.faceValue)
      };
    }).sort((a, b) => b.total - a.total || a.adminId - b.adminId);

    // 导出用：withCards=1 时附带逐张卡密明细（卡号/密钥/状态/时间）
    let cards = [];
    if (String(req.query?.withCards || '') === '1') {
      const cardRows = await Card.findAll({
        attributes: ['id', 'card_no', 'card_key', 'value', 'coin_amount', 'status', 'admin_id', 'create_time', 'use_time'],
        where: { admin_id: { [Op.ne]: null } },
        order: [['admin_id', 'ASC'], ['id', 'ASC']],
        raw: true
      });
      cards = (cardRows || []).map(c => ({
        id: c.id,
        cardNo: c.card_no || '',
        cardKey: c.card_key || '',
        faceValue: parseFloat(c.value) || 0,
        coinAmount: parseInt(c.coin_amount) || 0,
        status: parseInt(c.status) || 0,
        adminId: c.admin_id,
        createTime: c.create_time || 0,
        useTime: c.use_time || 0
      }));
    }

    response.success(res, { list, cards });
  } catch (error) {
    logger.error('获取卡密管理员统计错误:', error);
    return dbErrorResponse(res, '获取卡密管理员统计', error);
  }
};

// 《未完成事项清单》B-2：实名审核列表/详情/审核。
// C 端提交后状态停在 1（审核中），此前后台没有入口，状态永远不会变 2。
const getRealNameList = async (req, res) => {
  try {
    const { status, keyword, page = 1, pageSize = 20 } = req.query;
    const result = await realNameService.listRealNames({ status, keyword, page, pageSize });
    response.success(res, result);
  } catch (error) {
    logger.error('获取实名审核列表错误:', error);
    if (error.code === 'INVALID_ACTION') {
      return response.badRequest(res, error.message);
    }
    return response.error(res, error.message);
  }
};

const getRealNameDetail = async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (!userId) {
      return response.badRequest(res, '用户ID不能为空');
    }
    const result = await realNameService.getRealNameDetail(userId);
    response.success(res, result);
  } catch (error) {
    logger.error('获取实名审核详情错误:', error);
    if (error.code === 'USER_NOT_FOUND') {
      return response.notFound(res, error.message);
    }
    return response.error(res, error.message);
  }
};

const reviewRealName = async (req, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (!userId) {
      return response.badRequest(res, '用户ID不能为空');
    }
    const { action } = req.body || {};
    const result = await realNameService.reviewRealName(userId, action);
    response.success(res, result, action === 'approve' ? '已通过实名认证' : '已拒绝实名认证');
  } catch (error) {
    logger.error('实名审核错误:', error);
    if (error.code === 'USER_NOT_FOUND') {
      return response.notFound(res, error.message);
    }
    if (error.code === 'INVALID_ACTION') {
      return response.badRequest(res, error.message);
    }
    if (error.code === 'ALREADY_VERIFIED' || error.code === 'NOT_REVIEWABLE') {
      return response.conflict(res, error.message);
    }
    return response.error(res, error.message);
  }
};

// 《未完成事项清单》B-3/B-4：平台公告 CRUD + socket 全服广播。
// 广播是「尽力而为」：推送失败不影响公告落库（在线用户仍可在下次拉列表时看到），只记告警。
const broadcastNotice = (event, payload) => {
  try {
    const { broadcastToAll } = require('../socket');
    broadcastToAll(event, payload);
  } catch (error) {
    logger.warn('[公告] socket 全服广播失败:', error.message);
  }
};

const getNoticeList = async (req, res) => {
  try {
    const { status, keyword, page = 1, pageSize = 20 } = req.query;
    const result = await noticeService.listForAdmin({ status, keyword, page, pageSize });
    response.success(res, result);
  } catch (error) {
    logger.error('获取公告列表错误:', error);
    if (error.code === 'INVALID_STATUS') return response.badRequest(res, error.message);
    return response.error(res, error.message);
  }
};

const getNoticeDetail = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return response.badRequest(res, '公告ID不能为空');
    const result = await noticeService.getNotice(id);
    response.success(res, result);
  } catch (error) {
    if (error.code === noticeService.NOTICE_NOT_FOUND) return response.notFound(res, error.message);
    logger.error('获取公告详情错误:', error);
    return response.error(res, error.message);
  }
};

const createNotice = async (req, res) => {
  try {
    const creatorId = req.admin && req.admin.id ? req.admin.id : 0;
    const result = await noticeService.createNotice(req.body || {}, creatorId);
    if (result.status === 1) broadcastNotice('notice_created', { notice: result });
    response.success(res, result, '公告已发布');
  } catch (error) {
    logger.error('创建公告错误:', error);
    if (error.code === 'INVALID_PAYLOAD') return response.badRequest(res, error.message);
    return response.error(res, error.message);
  }
};

const updateNotice = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return response.badRequest(res, '公告ID不能为空');
    const result = await noticeService.updateNotice(id, req.body || {});
    // 发布中的公告变更即时同步到在线客户端；下线的公告用 notice_deleted 让客户端移除
    if (result.status === 1) broadcastNotice('notice_updated', { notice: result });
    else broadcastNotice('notice_deleted', { id: result.id });
    response.success(res, result, '公告已更新');
  } catch (error) {
    logger.error('更新公告错误:', error);
    if (error.code === noticeService.NOTICE_NOT_FOUND) return response.notFound(res, error.message);
    if (error.code === 'INVALID_PAYLOAD') return response.badRequest(res, error.message);
    return response.error(res, error.message);
  }
};

const deleteNotice = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return response.badRequest(res, '公告ID不能为空');
    const result = await noticeService.deleteNotice(id);
    broadcastNotice('notice_deleted', { id: result.id });
    response.success(res, result, '公告已删除');
  } catch (error) {
    logger.error('删除公告错误:', error);
    if (error.code === noticeService.NOTICE_NOT_FOUND) return response.notFound(res, error.message);
    return response.error(res, error.message);
  }
};

module.exports = {
  adminLogin,
  refreshAdminToken,
  getRealNameList,
  getRealNameDetail,
  reviewRealName,
  getNoticeList,
  getNoticeDetail,
  createNotice,
  updateNotice,
  deleteNotice,
  getUserList,
  getUserDetail,
  createUser,
  updateUser,
  updateUserStatus,
  deleteUser,
  getOrderList,
  getOrderDetail,
  createOrder,
  updateOrderStatus,
  deleteOrder,
  getWithdrawList,
  getWithdrawDetail,
  createWithdraw,
  approveWithdraw,
  rejectWithdraw,
  deleteWithdraw,
  getPostList,
  getPostDetail,
  deletePost,
  getReportList,
  getReportDetail,
  handleReport,
  deleteReport,
  getBannerList,
  getBannerDetail,
  createBanner,
  updateBanner,
  updateBannerStatus,
  deleteBanner,
  getSplashList,
  getSplashDetail,
  createSplash,
  updateSplash,
  updateSplashStatus,
  deleteSplash,
  getVipPackageList,
  getVipPackageDetail,
  createVipPackage,
  updateVipPackage,
  updateVipPackageStatus,
  deleteVipPackage,
  getRechargePackageList,
  getRechargePackageDetail,
  createRechargePackage,
  updateRechargePackage,
  updateRechargePackageStatus,
  deleteRechargePackage,
  getGiftList,
  getGiftDetail,
  createGift,
  updateGift,
  deleteGift,
  getGiftLogList,
  getGiftLogDetail,
  getRedPacketList,
  getRedPacketDetail,
  deleteRedPacket,
  getRechargeRecordList,
  getRechargeRecordDetail,
  deleteRechargeRecord,
  getGameList,
  getGameDetail,
  createGame,
  updateGame,
  updateGameStatus,
  deleteGame,
  getSystemSettings,
  updateSystemSettings,
  getHomeRecommend,
  updateHomeRecommend,
  getDashboardStats,
  getDashboardTrend,
  getFinanceStats,
  getCompanionApplicationList,
  getCompanionApplicationDetail,
  getCompanionGlobalStatus,
  setCompanionGlobalStatus,
  getAdminOperationLogs,
  approveCompanionApplication,
  rejectCompanionApplication,
  pauseCompanionApplication,
  resumeCompanionApplication,
  deleteCompanionApplication,
  getVirtualUserList,
  getVirtualUserDetail,
  createVirtualUser,
  updateVirtualUser,
  deleteVirtualUser,
  toggleVirtualUserStatus,
  getVirtualUserChatHistory,
  getCardList,
  createCard,
  deleteCard,
  clearCards,
  getCardAdminOptions,
  getCardAdminStats
};