/**
 * 账本模型与真实表的一致性自检（只针对本地库，写一条后立即删除）
 *
 * 单测里 WalletLog 是被 jest.mock 掉的，跑到真实库才发现列名对不上就晚了。
 * 这里用 Sequelize 走一遍控制器/服务真正会发的语句，验证 model ↔ table 映射。
 */
const path = require('path')
require(path.join(__dirname, '..', 'node_modules', 'dotenv')).config({
  path: path.join(__dirname, '..', '.env')
})

const sequelize = require(path.join(__dirname, '..', 'src', 'config', 'mysql'))
const { WalletLog } = require(path.join(__dirname, '..', 'src', 'models'))

const run = async () => {
  await sequelize.authenticate()

  // ref_id 是 INT(10)（对应 xn_withdraw.id），标记值必须落在 32 位范围内
  const marker = 900000000 + (Date.now() % 100000)
  const created = await WalletLog.create({
    user_id: 1,
    type: 'withdraw_apply',
    amount: 12.34,
    ref_type: 'withdraw',
    ref_id: marker,
    remark: 'model-check',
    create_time: Math.floor(Date.now() / 1000)
  })
  console.log(`PASS create -> id=${created.id}`)

  const found = await WalletLog.findOne({
    where: { type: 'withdraw_apply', ref_type: 'withdraw', ref_id: marker }
  })
  if (!found) throw new Error('findOne 查不到刚写入的流水')
  console.log(`PASS findOne -> amount=${found.amount} remark=${found.remark}`)

  // 唯一键：同 (type, ref_type, ref_id) 再插一条必须失败，这是「不会退两次」的基础
  let duplicated = false
  try {
    await WalletLog.create({
      user_id: 1,
      type: 'withdraw_apply',
      amount: 12.34,
      ref_type: 'withdraw',
      ref_id: marker,
      create_time: Math.floor(Date.now() / 1000)
    })
  } catch (err) {
    duplicated = err.name === 'SequelizeUniqueConstraintError' || err.parent?.code === 'ER_DUP_ENTRY'
  }
  if (!duplicated) throw new Error('唯一键未生效：重复流水竟然写入成功')
  console.log('PASS 唯一键 uk_wallet_log_ref 生效（重复写入被拒绝）')

  await WalletLog.destroy({ where: { ref_id: marker } })
  const left = await WalletLog.count({ where: { ref_id: marker } })
  console.log(`PASS cleanup -> 剩余 ${left} 条`)

  await sequelize.close()
}

run().catch(async (err) => {
  console.error('自检失败:', err.message)
  process.exitCode = 1
  try { await sequelize.close() } catch (e) { /* ignore */ }
})
