/**
 * T-3 只读对账探针：待审核提现单的口径分布与扣款证据。
 * 仅执行 SELECT / SHOW，不做任何写操作。
 *
 * 用法（连接参数走环境变量）：
 *   DB_HOST=127.0.0.1 DB_PORT=3307 DB_USER=root DB_PASSWORD=*** DB_NAME=eudazi \
 *   node scripts/t3-withdraw-audit.cjs
 */
const path = require('path')
const mysql = require(path.join(__dirname, '..', 'node_modules', 'mysql2', 'promise'))
const dotenv = require(path.join(__dirname, '..', 'node_modules', 'dotenv'))

const backendEnv = dotenv.config({ path: path.join(__dirname, '..', '.env') }).parsed || {}
const rootEnv = dotenv.config({ path: path.join(__dirname, '..', '..', '.env') }).parsed || {}

const candidates = [
  {
    label: process.env.DB_HOST ? 'env override' : 'backend/.env',
    host: process.env.DB_HOST || backendEnv.DB_HOST,
    port: Number(process.env.DB_PORT || backendEnv.DB_PORT) || 3306,
    user: process.env.DB_USER || backendEnv.DB_USER,
    password: process.env.DB_PASSWORD ?? backendEnv.DB_PASSWORD,
    database: process.env.DB_NAME || backendEnv.DB_NAME
  },
  {
    label: '127.0.0.1:3307 (root, 根 .env)',
    host: '127.0.0.1',
    port: 3307,
    user: 'root',
    password: rootEnv.MYSQL_ROOT_PASSWORD,
    database: rootEnv.MYSQL_DATABASE || backendEnv.DB_NAME || 'eudazi'
  }
].filter((c) => c.host && c.user)

const connect = async () => {
  const errors = []
  for (const candidate of candidates) {
    const { label, ...options } = candidate
    try {
      const conn = await mysql.createConnection({ ...options, connectTimeout: 6000 })
      console.log(`已连接 [${label}] ${options.host}:${options.port}/${options.database} as ${options.user}`)
      return conn
    } catch (err) {
      errors.push(`${label}: ${err.code || err.message}`)
    }
  }
  throw new Error(`所有连接候选均失败 -> ${errors.join(' | ')}`)
}

const q = async (conn, label, sql, params = []) => {
  const [rows] = await conn.query(sql, params)
  console.log(`\n### ${label}`)
  if (!rows.length) {
    console.log('(0 行)')
  } else {
    console.table(rows)
  }
  return rows
}

const run = async () => {
  const conn = await connect()
  const report = { generatedAt: new Date().toISOString(), ledger: {}, sections: {} }
  try {
    report.sections.pending = await q(conn, '待审核提现单：渠道 / 状态 / 手续费口径', `
      SELECT channel, status, is_check,
             COUNT(*) AS cnt,
             SUM(CASE WHEN shouxufei IS NULL OR shouxufei = 0 THEN 1 ELSE 0 END) AS fee_zero,
             SUM(money) AS pending_money_total,
             MIN(FROM_UNIXTIME(create_time)) AS first_at,
             MAX(FROM_UNIXTIME(create_time)) AS last_at
      FROM xn_withdraw
      WHERE is_check = 0
      GROUP BY channel, status, is_check
    `)

    report.sections.legacyPending = await q(conn, '疑似旧口径明细：待审核且手续费为 0（新流程 5% 必然 >0）', `
      SELECT id, user_id, money, amount, pay_money, shouxufei, channel, type, create_time
      FROM xn_withdraw
      WHERE is_check = 0 AND (shouxufei IS NULL OR shouxufei = 0)
      ORDER BY create_time ASC
      LIMIT 50
    `)

    report.sections.allByFee = await q(conn, '全部提现单按手续费口径分组', `
      SELECT
        CASE WHEN shouxufei IS NULL OR shouxufei = 0 THEN 'fee=0(疑似旧口径)' ELSE 'fee>0(新口径)' END AS \`口径\`,
        channel,
        COUNT(*) AS cnt,
        SUM(CASE WHEN is_check = 0 THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN is_check = 1 THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN is_check = 2 THEN 1 ELSE 0 END) AS rejected
      FROM xn_withdraw
      GROUP BY \`口径\`, channel
    `)

    report.ledger.walletTables = (await q(conn, '是否存在独立的钱包流水表（提现扣款证据）', `
      SHOW TABLES LIKE '%wallet%'
    `)).map((row) => Object.values(row)[0])

    // 账本存在后：待审单能否对上 withdraw_apply 扣款流水
    const hasLedger = report.ledger.walletTables.includes('xn_wallet_log')
    report.ledger.tableExists = hasLedger
    if (hasLedger) {
      // 证据分级：有流水 > 手续费公式吻合（新代码必然写入 5% 与 pay_money=金额-手续费）> 其余
      // 注意：公式不符并不等于旧口径单，也可能是测试种子数据（seed-test-data 写死 shouxufei=1、金额 50~95），
      // 两者都需要人工确认，不能自动退款。
      // 测试种子数据（scripts/seed-test-data.js 写死 shouxufei=1、金额 50~95、account=test*@example.com）
      // 会在本地库里伪装成「待审提现单」，对账时必须先摘出去，否则永远显示 attention。
      report.sections.fixtures = await q(conn, '被识别的测试种子提现单（不计入风险）', `
        SELECT COUNT(*) AS cnt, SUM(w.money) AS total_money
        FROM xn_withdraw w
        WHERE w.is_check = 0
          AND w.account LIKE 'test%@example.com'
          AND w.name LIKE '测试用户%'
      `)

      report.sections.debitProof = await q(conn, '待审 wallet 单的扣款证据分级（已排除种子数据）', `
        SELECT
          CASE
            WHEN l.id IS NOT NULL THEN '有账本流水(可直接退)'
            WHEN ABS(w.shouxufei - ROUND(w.money * 0.05, 2)) < 0.005
             AND ABS(w.pay_money - (w.money - ROUND(w.money * 0.05, 2))) < 0.005
             AND w.channel = 'wallet' THEN '公式吻合(新代码创建，申请即扣款)'
            ELSE '公式不符(非 applyWithdraw 创建，需人工)'
          END AS \`扣款证据\`,
          COUNT(*) AS cnt,
          SUM(w.money) AS total_money
        FROM xn_withdraw w
        LEFT JOIN xn_wallet_log l
          ON l.type = 'withdraw_apply' AND l.ref_type = 'withdraw' AND l.ref_id = w.id
        WHERE w.is_check = 0
          AND (w.channel = 'wallet' OR w.channel IS NULL)
          AND NOT (w.account LIKE 'test%@example.com' AND w.name LIKE '测试用户%')
        GROUP BY \`扣款证据\`
      `)

      report.sections.ledgerSample = await q(conn, '账本最近 10 条流水', `
        SELECT id, user_id, type, amount, ref_type, ref_id, create_time
        FROM xn_wallet_log
        ORDER BY id DESC
        LIMIT 10
      `)
    } else {
      console.log('\n[提示] xn_wallet_log 不存在：先执行 20261028000002_add_wallet_log 迁移再对账')
    }

    await q(conn, '是否存在独立流水/日志类表', `
      SHOW TABLES LIKE '%log%'
    `)

    // 余额口径一致性：用户 money 是否小于其待审提现合计（小于说明申请时确实扣过款）
    report.sections.userBalance = await q(conn, '待审单用户：当前余额 vs 待审提现合计（判断是否申请即扣款）', `
      SELECT w.user_id,
             COUNT(*) AS pending_cnt,
             SUM(w.money) AS pending_total,
             u.money AS user_money,
             CASE WHEN u.money < SUM(w.money) THEN 'money < 待审合计(疑似已扣款)' ELSE 'money >= 待审合计' END AS \`判断\`
      FROM xn_withdraw w
      JOIN xn_user u ON u.id = w.user_id
      WHERE w.is_check = 0
      GROUP BY w.user_id, u.money
      ORDER BY pending_total DESC
      LIMIT 20
    `)
  } finally {
    await conn.end()
  }

  const legacyCount = report.sections.legacyPending.length
  const debitProof = report.sections.debitProof || []
  const countOf = (prefix) => {
    const row = debitProof.find((item) => String(item['扣款证据']).startsWith(prefix))
    return Number(row ? row.cnt : 0) || 0
  }
  const withLedger = countOf('有账本流水')
  const formulaOk = countOf('公式吻合')
  const noProof = countOf('公式不符')

  if (legacyCount > 0) {
    report.verdict = `risk（${legacyCount} 条 fee=0 的旧口径待审单）`
  } else if (noProof > 0) {
    report.verdict = `attention（${noProof} 条待审单既无流水也不符合新流程公式，需人工确认后才能 forceRefund）`
  } else if (formulaOk > 0) {
    report.verdict = `clean-with-caveat（${formulaOk} 条无流水但手续费公式吻合新代码，可安全 forceRefund）`
  } else {
    report.verdict = 'clean（待审单均有扣款流水）'
  }
  report.hasWalletLedger = report.ledger.walletTables.length > 0
  report.legacyPendingCount = legacyCount
  report.pendingWithLedger = withLedger
  report.pendingFormulaOnly = formulaOk
  report.pendingNoProof = noProof

  console.log(`\n### 结论`)
  console.log(`T-3 判定：${report.verdict}`)
  console.log(`提现扣款流水账本：${report.hasWalletLedger ? '存在（xn_wallet_log）' : '不存在（只能靠 create_time / 手续费口径间接推断）'}`)
  console.log(`待审单证据：有流水 ${withLedger} / 仅公式吻合 ${formulaOk} / 都不符合 ${noProof}`)

  const out = process.env.OUT
  if (out) {
    const target = path.isAbsolute(out) ? out : path.join(__dirname, '..', out)
    require('fs').mkdirSync(path.dirname(target), { recursive: true })
    require('fs').writeFileSync(target, JSON.stringify(report, null, 2), 'utf8')
    console.log(`JSON 报告已写入 ${target}`)
  }

  // 有旧口径单时以非零退出码提醒（便于 CI / 定时核对）
  if (legacyCount > 0) process.exitCode = 2
}

run().catch((err) => {
  console.error(`对账失败: ${err.code || ''} ${err.message}`)
  process.exitCode = 1
})
