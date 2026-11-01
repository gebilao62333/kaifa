/**
 * T-3 存量单「是否已扣款」的证据核对（只读）
 *
 * 背景：xn_wallet_log 是账本上线后才有的表，上线前的待审单没有扣款流水。
 * 但旧代码（C-2 修复前）根本不写 shouxufei / channel，落库是 fee=0、channel='gift'；
 * 而新代码 applyWithdraw 必然写入 fee=5%、pay_money=金额-手续费、channel='wallet'，
 * 且在同一事务里做 money 条件扣减。
 *
 * 因此「公式吻合」= 该单由新代码创建 = 申请时确实扣过款，可安全 forceRefund。
 * 本脚本把每一单的证据逐条打出来，供人工确认；不做任何写操作。
 */
const path = require('path')
const mysql = require(path.join(__dirname, '..', 'node_modules', 'mysql2', 'promise'))

const option = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3307,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'eudazi',
  connectTimeout: 8000
}

const FEE_RATE = 0.05

const run = async () => {
  const conn = await mysql.createConnection(option)
  try {
    const [rows] = await conn.query(`
      SELECT w.id, w.user_id, w.money, w.pay_money, w.shouxufei, w.channel, w.state,
             w.create_time, u.money AS user_money,
             l.id AS ledger_id
      FROM xn_withdraw w
      LEFT JOIN xn_user u ON u.id = w.user_id
      LEFT JOIN xn_wallet_log l
        ON l.type = 'withdraw_apply' AND l.ref_type = 'withdraw' AND l.ref_id = w.id
      WHERE w.is_check = 0
      ORDER BY w.id ASC
    `)

    const line = (r) => {
      const money = Number(r.money)
      const fee = Number(r.shouxufei)
      const pay = Number(r.pay_money)
      const expectFee = Math.round(money * FEE_RATE * 100) / 100
      const feeOk = Math.abs(fee - expectFee) < 0.005
      const payOk = Math.abs(pay - (money - expectFee)) < 0.005
      const verdict = r.ledger_id
        ? '有账本流水'
        : (feeOk && payOk && r.channel === 'wallet'
          ? '公式吻合(新代码创建，申请即扣款)'
          : '无法自证(需人工)')
      return { ...r, feeOk, payOk, verdict }
    }

    const checked = rows.map(line)
    const tally = checked.reduce((acc, r) => {
      acc[r.verdict] = (acc[r.verdict] || 0) + 1
      return acc
    }, {})

    console.log(`待审单共 ${checked.length} 条，证据分布：`)
    Object.entries(tally).forEach(([k, v]) => console.log(`  ${k}: ${v}`))
    console.log('')

    const unable = checked.filter((r) => r.verdict === '无法自证(需人工)')
    if (!unable.length) {
      console.log('结论：全部待审单均可证明「申请时已扣款」，可安全 forceRefund。')
    } else {
      console.log('需人工核对的单：')
      unable.forEach((r) => {
        console.log(`  #${r.id} user=${r.user_id} money=${r.money} fee=${r.shouxufei} channel=${r.channel}`)
      })
    }

    // 抽样打印前 5 条明细，便于肉眼复核
    console.log('\n抽样明细（前 5 条）：')
    checked.slice(0, 5).forEach((r) => {
      console.log(`  #${r.id} money=${r.money} fee=${r.shouxufei} pay=${r.pay_money} ` +
        `channel=${r.channel} → ${r.verdict}`)
    })

    if (process.env.OUT) {
      const fs = require('fs')
      const target = path.isAbsolute(process.env.OUT) ? process.env.OUT : path.join(__dirname, '..', process.env.OUT)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, JSON.stringify({ generatedAt: new Date().toISOString(), tally, checked }, null, 2), 'utf8')
      console.log(`\n报告已写入 ${target}`)
    }
  } finally {
    await conn.end()
  }
}

run().catch((err) => {
  console.error('核对失败:', err.message)
  process.exitCode = 1
})
