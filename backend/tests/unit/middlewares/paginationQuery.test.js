// B-12：全局分页参数校验回归
// 路由层在 /api 前缀统一挂 validateQuery(PAGINATION_QUERY_SCHEMA)，
// 这里直接验证该 schema 的边界行为，避免各列表接口自行解析导致口径漂移。
const { validateQuery, PAGINATION_QUERY_SCHEMA } = require('../../../src/middlewares/validation');

const run = (query) => {
  const req = { query: { ...query }, method: 'GET', path: '/api/user/likes', originalUrl: '/api/user/likes' };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  let nextCalled = false;
  validateQuery(PAGINATION_QUERY_SCHEMA)(req, res, () => { nextCalled = true; });
  return { req, res, nextCalled };
};

describe('B-12 全局分页参数校验', () => {
  it('未携带 page/pageSize 时直接放行', () => {
    const { nextCalled } = run({});
    expect(nextCalled).toBe(true);
  });

  it('合法分页被归一为数字并放行', () => {
    const { req, nextCalled } = run({ page: '2', pageSize: '20' });
    expect(nextCalled).toBe(true);
    expect(req.query.page).toBe(2);
    expect(req.query.pageSize).toBe(20);
  });

  it('page=0 被拒绝', () => {
    const { res, nextCalled } = run({ page: '0' });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(400);
  });

  it('pageSize=101 被拒绝', () => {
    const { res, nextCalled } = run({ pageSize: '101' });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(400);
  });

  it('非数字分页被拒绝', () => {
    const { res, nextCalled } = run({ page: 'abc' });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(400);
  });
});
