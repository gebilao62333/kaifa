/**
 * 待处理订单/预约超时清理器
 *
 * 问题：指定搭子订单与预约都在创建时立即扣款；若搭子不接单/不确认，
 * 过去没有超时机制，用户余额会被无限期占用。
 * 策略：定时调用服务层过期函数，订单直单 30 分钟、悬赏单 24 小时、预约 24 小时，
 *       超时后条件更新状态并全额退款（退款与状态迁移在同一事务内完成）。
 */
const gamesService = require('./gamesService');
const reserveService = require('./reserveService');
const logger = require('../utils/logger');

const TICK_INTERVAL = 5 * 60 * 1000;
let timer = null;
let running = false;

const runPendingExpiryCleanupOnce = async () => {
  if (running) return { orders: 0, reserves: 0 };
  running = true;
  try {
    const orders = await gamesService.expirePendingOrders();
    const reserves = await reserveService.expirePendingReserves();
    if (orders > 0 || reserves > 0) {
      logger.info(`待处理超时清理：取消订单 ${orders} 笔、预约 ${reserves} 笔`);
    }
    return { orders, reserves };
  } catch (e) {
    logger.error('待处理超时清理失败:', e.message);
    return { orders: 0, reserves: 0 };
  } finally {
    running = false;
  }
};

const startPendingExpiryCleanup = () => {
  if (timer) return timer;
  timer = setInterval(() => {
    runPendingExpiryCleanupOnce().catch(() => {});
  }, TICK_INTERVAL);
  if (timer.unref) timer.unref();
  logger.info('待处理超时清理器已启动（每 5 分钟检查一次）');
  return timer;
};

const stopPendingExpiryCleanup = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};

module.exports = {
  runPendingExpiryCleanupOnce,
  startPendingExpiryCleanup,
  stopPendingExpiryCleanup,
  TICK_INTERVAL
};
