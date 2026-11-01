#!/usr/bin/env node
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Op } = require('sequelize');

const APPLY = process.argv.includes('--apply');
const DIRECT_TTL = 30 * 60;
const POOL_TTL = 24 * 60 * 60;
const RESERVE_TTL = 24 * 60 * 60;

const main = async () => {
  const sequelize = require('../src/config/mysql');
  const GameOrder = require('../src/models/mysql/GameOrder');
  const Reserve = require('../src/models/mysql/Reserve');

  await sequelize.authenticate();
  console.log(`DB ${process.env.DB_HOST || '127.0.0.1'}:${process.env.DB_PORT || 3306}/${process.env.DB_NAME || 'eudazi'} NODE_ENV=${process.env.NODE_ENV || ''}`);

  const now = Math.floor(Date.now() / 1000);
  const orderWhere = {
    status: 0,
    [Op.or]: [
      { target_user_id: { [Op.ne]: 0 }, create_time: { [Op.lt]: now - DIRECT_TTL } },
      { target_user_id: 0, create_time: { [Op.lt]: now - POOL_TTL } }
    ]
  };
  const orderCount = await GameOrder.count({ where: orderWhere });
  const reserveCount = await Reserve.count({
    where: { status: 0, create_time: { [Op.lt]: now - RESERVE_TTL } }
  });
  console.log(`候选：直单/悬赏单 ${orderCount} 笔，待确认预约 ${reserveCount} 笔`);

  if (!APPLY) {
    console.log('DRY-RUN：未修改数据。确认无误后加 --apply 执行。');
    if (sequelize.close) await sequelize.close();
    return;
  }

  const connectMongo = require('../src/config/mongo');
  const mongoose = require('mongoose');
  await connectMongo();
  if (mongoose.connection.readyState !== 1) {
    console.error('FAILED MongoDB 未连接，通知写入会超时；请先修复 MONGO_URI');
    if (sequelize.close) await sequelize.close();
    process.exitCode = 1;
    return;
  }

  const { runPendingExpiryCleanupOnce } = require('../src/services/pendingExpiryCleanup');
  const result = await runPendingExpiryCleanupOnce();
  console.log(`RESULT ${JSON.stringify(result)}`);
  await mongoose.disconnect();
  if (sequelize.close) await sequelize.close();
};

main().catch(async (e) => {
  console.error(`FAILED ${e.message}`);
  process.exitCode = 1;
  try {
    const sequelize = require('../src/config/mysql');
    if (sequelize.close) await sequelize.close();
  } catch (_) { /* ignore */ }
  try {
    await require('mongoose').disconnect();
  } catch (_) { /* ignore */ }
});
