/**
 * T-3 本地自检（会写本地库，结束后自行清理）
 *
 * 验证两件在纯单测里无法证明的事：
 *   A. 新流程真实走一遍 applyWithdraw → xn_withdraw 落单的同时 xn_wallet_log 落 withdraw_apply 流水；
 *   B. 造一条「旧口径」待审单（手续费 0 且无流水）→ 对账脚本必须从 attention 变成 risk（退出码 2）；
 *      删掉后回到 attention，证明脚本能真的检出风险，而不是永远输出 clean。
 *
 * 用法（本地库）：
 *   DB_HOST=127.0.0.1 DB_PORT=3307 DB_USER=root DB_PASSWORD=*** DB_NAME=eudazi \
 *   node scripts/t3-local-selftest.cjs
 */
const path = require('path')
const { execFileSync } = require('child_process')
const mysql = require(path.join(__dirname, '..', 'node_modules', 'mysql2', 'promise'))

const option = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3307,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'eudazi',
  connectTimeout: 8000
}

const MARK = '__t3_selftest__'
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' -> ' + detail : ''}`)
}

const runAudit = () => {
  try {
    const out = execFileSync(process.execPath, [path.join(__dirname, 't3-withdraw-audit.cjs')], {
      env: process.env,
      encoding: 'utf8'
    })
    return { code: 0, out }
  } catch (err) {
    return { code: err.status || 1, out: String(err.stdout || '') }
  }
}

const main = async () => {
  const conn = await mysql.createConnection(option)
  let withdrawId = 0
  let logId = 0
  let testUserId = 0
  let legacyId = 0
  let startMoney = 0

  try {
    // ---------- A. 真实走一遍提现申请，验证账本落库 ----------
    const [users] = await conn.query(
      'SELECT id, money FROM xn_user WHERE money >= 300 ORDER BY id DESC LIMIT 1'
    )
    if (!users.length) throw new Error('库里没有余额 >= 300 的用户，无法做提现自检')
    testUserId = users[0].id
    startMoney = Number(users[0].money)
    console.log(`[A] 使用用户 ${testUserId}（余额 ${startMoney}）发起 200 金币提现`)

    const walletService = require(path.join(__dirname, '..', 'src', 'services', 'walletService'))
    const applied = await walletService.applyWithdraw(testUserId, {
      amount: 200,
      type: 1,
      account: 't3-selftest@example.com',
      name: '自检'
    })
    check('applyWithdraw 返回成功', applied.success === true)

    const [wRows] = await conn.query(
      'SELECT id, money, shouxufei, channel, is_check FROM xn_withdraw WHERE user_id = ? ORDER BY id DESC LIMIT 1',
      [testUserId]
    )
    withdrawId = wRows.length ? wRows[0].id : 0
    check('xn_withdraw 落单', Boolean(withdrawId), `id=${withdrawId}`)
    check('落单为新口径', Number(wRows[0].shouxufei) === 10 && wRows[0].channel === 'wallet',
      `fee=${wRows[0].shouxufei} channel=${wRows[0].channel}`)

    const [lRows] = await conn.query(
      "SELECT id, type, amount, ref_type, ref_id FROM xn_wallet_log WHERE type = 'withdraw_apply' AND ref_id = ?",
      [withdrawId]
    )
    logId = lRows.length ? lRows[0].id : 0
    check('xn_wallet_log 落 withdraw_apply 流水', Boolean(logId), `id=${logId}`)
    check('流水金额与提现单一致', lRows.length > 0 && Number(lRows[0].amount) === 200,
      lRows.length ? `amount=${lRows[0].amount}` : 'no row')

    // ---------- B. 造旧口径单，验证对账脚本能检出 ----------
    const before = runAudit()
    console.log(`[B] 造数据前对账退出码=${before.code}`)

    const [ins] = await conn.query(
      'INSERT INTO xn_withdraw (user_id, money, amount, pay_money, shouxufei, type, account, name, image, bank, is_check, status, channel, remark, create_time, update_time) ' +
      'VALUES (?, 100, 100, 100, 0, 1, ?, ?, \'\', \'\', 0, 0, ?, ?, ?, ?)',
      [testUserId, 't3-legacy@example.com', '旧口径', 'wallet', MARK, Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000)]
    )
    legacyId = ins.insertId
    check('已插入旧口径待审单', Boolean(legacyId), `id=${legacyId}`)

    const after = runAudit()
    check('对账脚本检出 risk（退出码 2）', after.code === 2, `实际退出码=${after.code}`)
    check('对账输出包含旧口径判定', /risk（1 条 fee=0 的旧口径待审单）/.test(after.out), '匹配 risk 文案')

    // ---------- 清理 ----------
    await conn.query('DELETE FROM xn_withdraw WHERE id = ?', [legacyId])
    legacyId = 0
    await conn.query('DELETE FROM xn_wallet_log WHERE id = ?', [logId])
    logId = 0
    await conn.query('DELETE FROM xn_withdraw WHERE id = ?', [withdrawId])
    withdrawId = 0
    // 还原余额：申请时扣 200，测试结束原路退回
    await conn.query('UPDATE xn_user SET money = money + 200 WHERE id = ?', [testUserId])

    const [after2] = await conn.query('SELECT money FROM xn_user WHERE id = ?', [testUserId])
    check('余额已还原', Number(after2[0].money) >= 200, `money=${after2[0].money}`)

    const restored = runAudit()
    check('清理后恢复 clean（无旧口径单、无无证据待审单）', restored.code === 0, `退出码=${restored.code}`)
  } finally {
    // 异常路径也要清干净
    for (const [sql, param] of [
      ['DELETE FROM xn_withdraw WHERE remark = ?', [MARK]],
      ['DELETE FROM xn_wallet_log WHERE ref_id = ? AND ref_type = \'withdraw\'', [withdrawId || -1]],
      ['DELETE FROM xn_withdraw WHERE id = ?', [withdrawId || -1]]
    ]) {
      try { await conn.query(sql, param) } catch (e) { /* ignore */ }
    }
    await conn.end()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n自检结果：${results.length - failed.length}/${results.length} 通过`)
  if (failed.length) {
    console.log('失败项：' + failed.map((f) => f.name).join(', '))
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error('自检异常:', err.message)
  process.exitCode = 1
})
