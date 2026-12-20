// B-22 资金/订单写接口幂等挂载回归
// 背景：幂等中间件已存在，但若某条资金路由忘记挂载，重复提交会重复扣款/重复下单，
// 单测只测控制器发现不了。这里把「资金写路由必须带 idempotency」固化成测试。
jest.mock('../../../src/models', () => {
  const handler = {
    get: () => new Proxy(function () {}, handler)
  };
  return new Proxy({}, handler);
});

const gift = require('../../../src/routes/gift');
const pay = require('../../../src/routes/pay');
const vip = require('../../../src/routes/vip');
const wallet = require('../../../src/routes/wallet');

const scopeOf = (router, method, path) => {
  const layer = router.stack.find(
    (l) => l.route && l.route.path === path && l.route.methods[method.toLowerCase()]
  );
  if (!layer) throw new Error(`路由未注册: ${method} ${path}`);
  const mw = layer.route.stack.map((s) => s.handle).find((h) => h && h.__idempotencyScope);
  return mw ? mw.__idempotencyScope : null;
};

describe('B-22 资金写接口幂等挂载', () => {
  it.each([
    [gift, 'POST', '/send', 'gift.send'],
    [gift, 'POST', '/withdraw', 'gift.withdraw'],
    [gift, 'POST', '/redpacket/send', 'redpacket.send'],
    [pay, 'POST', '/create-order', 'pay.create-order'],
    [pay, 'POST', '/wx-order', 'pay.wx-order'],
    [pay, 'POST', '/alipay-order', 'pay.alipay-order'],
    [pay, 'POST', '/use-card', 'pay.use-card'],
    [pay, 'POST', '/redeem-key', 'pay.redeem-key'],
    [pay, 'POST', '/pay/create', 'pay.create'],
    [vip, 'POST', '/order', 'vip.order'],
    [wallet, 'POST', '/withdraw', 'wallet.withdraw']
  ])('%s %s 必须挂载幂等（scope=%s）', (router, method, path, scope) => {
    expect(scopeOf(router, method, path)).toBe(scope);
  });
});
