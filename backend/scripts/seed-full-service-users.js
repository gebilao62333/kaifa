#!/usr/bin/env node
/**
 * 生成 N 个「开通所有服务」的测试用户（默认 50，可用 SEED_COUNT 覆盖）。
 *
 *   cd backend && node scripts/seed-full-service-users.js
 *   SEED_COUNT=50 node scripts/seed-full-service-users.js
 *
 * 与 seed-test-data.js 的区别：那批是混合状态（1/3 VIP、单条搭子档案），
 * 用于真实业务分布联调；本脚本每个用户都开通全部服务，用于全功能演示/验收：
 *   - VIP 会员：vip=1，有效期 +365 天，并写入一条已支付 VIP 订单
 *   - 搭子服务：线上 + 线下两条档案（uk_user_service_type），status=2 审核通过
 *   - 实名认证：real_name_status=2 已认证（姓名/证件号按 PII 口径加密）
 *   - 钱包：money=10000 金币、gift_money=1000，可直接消费全部付费服务
 *
 * 幂等：用户名固定 seed_full_ 前缀、VIP 单号固定 SEEDFULLVIP 前缀、
 * 手机号固定 1390009 前缀；每次执行先删上一批（仅这些标记），再重新生成。
 * 不会删除/修改真实用户与其他 seed 数据（seed-test-data.js 用 1390001 前缀，互不冲突）。
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') })
const mysql = require('mysql2/promise')
const bcrypt = require('bcryptjs')
// B-7：手机号加密 + 盲索引（与线上写法一致，保证能按手机号登录）
const { mobileFields } = require('../src/utils/mobile')
// M-8：实名姓名/证件号 PII 加密（与线上写法一致，后台审核页可正常解密展示）
const pii = require('../src/utils/pii')

const COUNT = Math.max(1, Number(process.env.SEED_COUNT) || 50)
const TEST_PASSWORD = 'Test@123456'
const MOBILE_PREFIX = '1390009'
const USERNAME_PREFIX = 'seed_full_'
const VIP_ORDER_PREFIX = 'SEEDFULLVIP'
const VIP_DAYS = 365
const SLOGANS = ['真诚交友', '有趣的灵魂', '一起上分', '干饭搭子', '话痨上线', '慢热但靠谱', '周末去哪玩', '夜猫子出没', '随缘遇见']
const now = Math.floor(Date.now() / 1000)
const day = 86400

const DB = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'eudazi',
  multipleStatements: true,
  charset: 'utf8mb4'
}

const q = (conn, sql, params) => conn.query(sql, params)
const insert = async (conn, table, rows) => {
  if (!rows.length) return []
  const cols = Object.keys(rows[0])
  const values = rows.map((r) => cols.map((c) => (r[c] === undefined ? null : r[c])))
  const sql = 'INSERT INTO `' + table + '` (' + cols.map((c) => '`' + c + '`').join(',') + ') VALUES ?'
  const [res] = await conn.query(sql, [values])
  return Array.from({ length: rows.length }, (_, i) => res.insertId + i)
}

;(async () => {
  if (!DB.host || !DB.user || !DB.password) {
    console.error('缺少 DB_HOST/DB_USER/DB_PASSWORD（backend/.env）'); process.exit(1)
  }
  const conn = await mysql.createConnection(DB)
  try {
    await conn.beginTransaction()

    // ===== 1. 清理上一批本脚本数据（仅按 seed_full_ / SEEDFULLVIP 标记）=====
    const [old] = await q(conn, 'SELECT id FROM xn_user WHERE username LIKE ?', [USERNAME_PREFIX + '%'])
    const oldIds = old.map((r) => r.id)
    if (oldIds.length) {
      for (const [table, col] of [
        ['xn_companion_profile', 'user_id'],
        ['xn_vip_order', 'user_id'],
        ['xn_user_pref', 'user_id']
      ]) {
        await q(conn, 'DELETE FROM `' + table + '` WHERE `' + col + '` IN (?)', [oldIds])
      }
      await q(conn, 'DELETE FROM xn_user WHERE id IN (?)', [oldIds])
    }
    await q(conn, 'DELETE FROM xn_vip_order WHERE order_no LIKE ?', [VIP_ORDER_PREFIX + '%'])
    console.log('[seed-full] cleaned', oldIds.length, 'old seed_full users')

    // ===== 2. 参考资料（不存在则补最小数据）=====
    let [games] = await q(conn, 'SELECT id, name FROM xn_game WHERE status = 1 LIMIT 20')
    if (!games.length) {
      const ids = await insert(conn, 'xn_game', Array.from({ length: 5 }, (_, i) => ({ name: '测试游戏' + (i + 1), image: 'https://picsum.photos/200/200?random=' + (8000 + i), status: 1, sort: i, create_time: now })))
      games = ids.map((id, i) => ({ id, name: '测试游戏' + (i + 1) }))
    }
    let [vipPkgs] = await q(conn, 'SELECT id, name, price, duration FROM xn_vip_package WHERE status = 1 ORDER BY duration DESC LIMIT 1')
    if (!vipPkgs.length) {
      const ids = await insert(conn, 'xn_vip_package', [{ name: '测试年卡', price: 365, duration: 365, status: 1, create_time: now }])
      vipPkgs = [{ id: ids[0], name: '测试年卡', price: 365, duration: 365 }]
    }
    const vipPkg = vipPkgs[0]
    const cities = ['北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '南京', '西安', '重庆']

    // ===== 3. N 个用户（全部服务开通）=====
    const passwordHash = bcrypt.hashSync(TEST_PASSWORD, 10)
    const userRows = Array.from({ length: COUNT }, (_, i) => ({
      username: USERNAME_PREFIX + String(i + 1).padStart(3, '0'),
      nickname: '测试用户全服' + String(i + 1).padStart(3, '0'),
      avatar: 'https://picsum.photos/200/200?random=' + (6000 + i),
      ...mobileFields(MOBILE_PREFIX + String(1000 + i)),
      password: passwordHash,
      money: 10000,
      gift_money: 1000,
      gift_money_zong: 1000,
      // VIP：全站唯一判定口径 isVipActive = vip=1 且未过期
      vip: 1,
      vip_expire_time: now + VIP_DAYS * day,
      sex: (i % 2) + 1,
      city: cities[i % cities.length],
      status: 1,
      fans_num: 100 + i * 3,
      create_time: now - i * day,
      last_login_time: now - i * 3600,
      ip: '10.1.0.' + (i + 1),
      platform: 'seed',
      dec: 'Sealos 测试数据',
      // 实名认证：已认证（2），字段按 PII 口径加密落库
      real_name: pii.encryptField('测试实名' + String(i + 1).padStart(3, '0')),
      id_card: pii.encryptField('1101011990' + String(10000000 + i).slice(-8)),
      real_name_status: 2,
      real_name_time: now - day
    }))
    const userIds = await insert(conn, 'xn_user', userRows)
    console.log('[seed-full] users:', userIds.length)

    // ===== 4. VIP 已支付订单（每人一条，财务/订单列表有据可查）=====
    await insert(conn, 'xn_vip_order', userIds.map((uid, i) => ({
      user_id: uid,
      order_no: VIP_ORDER_PREFIX + String(100000 + i),
      package_id: vipPkg.id,
      price: vipPkg.price,
      duration: vipPkg.duration,
      pay_type: 1,
      status: 1,
      pay_no: 'SEEDFULLPAY' + i,
      create_time: now - day,
      pay_time: now - day
    })))
    console.log('[seed-full] vip orders:', userIds.length)

    // ===== 5. 搭子档案：线上 + 线下各一条，status=2 审核通过 =====
    const profileRows = []
    const skillLevels = ['semi-pro', 'professional', 'master', 'god']
    const playTypes = ['entertainment', 'carry', 'teaching', 'rank', 'chat']
    userIds.forEach((uid, i) => {
      for (const serviceType of ['online', 'offline']) {
        profileRows.push({
          user_id: uid,
          game_id: games[i % games.length].id,
          price: 50 + (i % 50),
          tags: '王者荣耀,和平精英,聊天',
          voice_intro: 'https://seed.local/voice' + i + '.mp3',
          voice_time: 15,
          icon: 'https://picsum.photos/200/200?random=' + (6000 + i),
          description: '全服务测试搭子（' + (serviceType === 'online' ? '线上' : '线下') + '）' + (i + 1),
          service_type: serviceType,
          city: cities[i % cities.length],
          skill_level: skillLevels[i % skillLevels.length],
          zone: 'china-east',
          position: ['top', 'jungle', 'mid', 'adc', 'support'][i % 5],
          play_type: playTypes[i % playTypes.length],
          order_num: i % 20,
          income_total: 1000 + i * 50,
          pingjia_num: i % 10,
          star: 5,
          status: 2,
          approve_time: now - day,
          create_time: now - day,
          update_time: now
        })
      }
    })
    await insert(conn, 'xn_companion_profile', profileRows)
    console.log('[seed-full] companion profiles:', profileRows.length)

    // ===== 6. 用户偏好（交友口号热度标签有内容可展示）=====
    await insert(conn, 'xn_user_pref', userIds.map((uid, i) => ({
      user_id: uid,
      data: JSON.stringify({ privacy: { showOnline: true, showLocation: true, allowVisit: true, allowSearch: true }, seed: true, profileExtra: { slogans: [SLOGANS[i % SLOGANS.length], SLOGANS[(i + 3) % SLOGANS.length]] } }),
      update_time: now
    })))

    await conn.commit()

    const [[uc]] = await q(conn, 'SELECT COUNT(*) c FROM xn_user WHERE username LIKE ?', [USERNAME_PREFIX + '%'])
    const [[pc]] = await q(conn, 'SELECT COUNT(*) c FROM xn_companion_profile WHERE user_id IN (SELECT id FROM xn_user WHERE username LIKE ?)', [USERNAME_PREFIX + '%'])
    const [[vc]] = await q(conn, 'SELECT COUNT(*) c FROM xn_vip_order WHERE order_no LIKE ?', [VIP_ORDER_PREFIX + '%'])
    console.log('\n[seed-full] 完成：')
    console.log('  用户(seed_full):', uc.c)
    console.log('  搭子档案(线上+线下):', pc.c)
    console.log('  VIP 已支付订单:', vc.c)
    console.log('\n测试账号：' + MOBILE_PREFIX + '1000 ~ ' + MOBILE_PREFIX + String(1000 + COUNT - 1) + '，统一密码 ' + TEST_PASSWORD)
    console.log('每个账号：VIP(' + VIP_DAYS + '天) + 线上/线下搭子服务(已审核) + 实名已认证 + 10000金币/1000礼物币')
  } catch (err) {
    try { await conn.rollback() } catch (e) {}
    console.error('[seed-full] 失败，已回滚:', err.message)
    process.exitCode = 1
  } finally {
    await conn.end()
  }
})()
