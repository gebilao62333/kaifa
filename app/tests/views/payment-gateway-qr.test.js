import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import qrcode from 'qrcode-generator'

describe('PaymentGateway 微信二维码本地生成', () => {
  it('支付页不再依赖第三方二维码服务', () => {
    const src = readFileSync(resolve(__dirname, '../../src/pages/PaymentGateway.vue'), 'utf8')
    expect(src).not.toContain('api.qrserver.com')
    expect(src).toContain("qrcode-generator")
    expect(src).toContain('createDataURL')
  })

  it('qrcode-generator 可为微信 codeUrl 生成 data URL', () => {
    const qr = qrcode(0, 'M')
    qr.addData('weixin://wxpay/bizpayurl?pr=test-code-url')
    qr.make()
    const dataUrl = qr.createDataURL(4, 2)
    expect(dataUrl.startsWith('data:image/')).toBe(true)
    expect(dataUrl.length).toBeGreaterThan(200)
  })
})

describe('支付宝与微信支付入口保持一致', () => {
  it('充值页不再单独禁用支付宝，两种方式都进入统一支付页', () => {
    const src = readFileSync(resolve(__dirname, '../../src/pages/Recharge.vue'), 'utf8')
    expect(src).not.toContain("desc: 'SDK 未预埋，需接入商户参数', disabled: true")
    expect(src).not.toContain("if (payMethod.value === 'alipay')")
    expect(src).toContain("if (m.id === 'alipay') return { ...m, desc: 'SDK 已预留，即将开放' }")
  })

  it('支付页允许支付宝以套餐金额发起支付，并按法币展示', () => {
    const src = readFileSync(resolve(__dirname, '../../src/pages/PaymentGateway.vue'), 'utf8')
    expect(src).toContain("['wechat', 'alipay'].includes(methodId.value)")
    expect(src).toContain("if (methodId.value === 'wechat' || methodId.value === 'alipay') {")
    expect(src).toContain("if (methodId.value === 'alipay') return '支付宝支付'")
  })

  it('支付页支持 packageId=0「不指定套餐」：0 是合法值且必须带自定义金额', () => {
    const src = readFileSync(resolve(__dirname, '../../src/pages/PaymentGateway.vue'), 'utf8')
    // canPay：packageId=0 时要求路由 amount > 0，不得用 !!Number(packageId) 把 0 拦截
    expect(src).toContain("if (Number(pkgRaw) === 0) return Number(route.query.amount) > 0")
    // 微信下单：packageId=0 时把自定义金额随请求传给服务端
    expect(src).toContain("if (packageId === 0) orderOptions.amount = customAmount")
    // 支付宝下单：packageId=0 时附带自定义金额
    expect(src).toContain("packageId === 0 ? Number(route.query.amount) : undefined")
  })
})
