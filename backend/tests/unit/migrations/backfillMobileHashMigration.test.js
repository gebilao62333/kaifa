jest.mock('../../../src/config/mysql', () => ({ query: jest.fn() }));
jest.mock('../../../src/utils/pii', () => ({ looksEncrypted: jest.fn(), decryptField: jest.fn() }));
jest.mock('../../../src/utils/mobile', () => ({
  hashMobile: jest.fn(),
  normalize: jest.fn((value) => String(value).trim())
}));

const sequelize = require('../../../src/config/mysql');
const pii = require('../../../src/utils/pii');
const { hashMobile } = require('../../../src/utils/mobile');
const migration = require('../../../src/migrations/20261022000000_backfill_mobile_hash');

const HASH = 'a'.repeat(64);

const installQueryMock = ({ columnExists = true, batches = [], updateError = null, remaining = 0 } = {}) => {
  let batchIndex = 0;
  sequelize.query.mockImplementation(async (sql) => {
    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) {
      return [columnExists ? [{ DATA_TYPE: 'varchar' }] : []];
    }
    if (sql.includes('COUNT(*)')) {
      return [[{ c: remaining }]];
    }
    if (sql.startsWith('SELECT id, mobile')) {
      const rows = batches[batchIndex] || [];
      batchIndex += 1;
      return [rows];
    }
    if (sql.startsWith('UPDATE')) {
      if (updateError) throw updateError;
      return [{}];
    }
    throw new Error('unexpected sql: ' + sql);
  });
};

const updateCalls = () => sequelize.query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE'));

describe('migrations - 回填 xn_user.mobile_hash（B-7 回归修复）', () => {
  beforeEach(() => {
    sequelize.query.mockReset();
    pii.looksEncrypted.mockReset().mockReturnValue(true);
    pii.decryptField.mockReset().mockReturnValue('13800138000');
    hashMobile.mockReset().mockReturnValue(HASH);
  });

  it('缺列时跳过（依赖 encrypt_mobile 先建列），不执行回填', async () => {
    installQueryMock({ columnExists: false });

    const stats = await migration.up();

    expect(stats).toEqual({ updated: 0, skipped: 0, duplicates: 0, remaining: null });
    expect(updateCalls()).toHaveLength(0);
  });

  it('只回填 hash 为 NULL/空的行，解密后写入 64 位盲索引', async () => {
    installQueryMock({
      batches: [[{ id: 11393, mobile: 'cipher-a' }, { id: 11394, mobile: 'cipher-b' }], []],
      remaining: 0
    });

    const stats = await migration.up();
    const calls = updateCalls();

    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toEqual({ replacements: [HASH, 11393] });
    expect(calls[1][1]).toEqual({ replacements: [HASH, 11394] });
    expect(calls[0][0]).toContain('mobile_hash IS NULL');
    expect(stats.updated).toBe(2);
    expect(stats.remaining).toBe(0);
  });

  it('重复执行安全：没有待回填行时不产生 UPDATE', async () => {
    installQueryMock({ batches: [[]], remaining: 0 });

    const stats = await migration.up();

    expect(updateCalls()).toHaveLength(0);
    expect(stats.updated).toBe(0);
  });

  it('同号多账号撞唯一索引时只告警跳过，不中断迁移', async () => {
    installQueryMock({
      batches: [[{ id: 20001, mobile: 'cipher-a' }], []],
      updateError: new Error('ER_DUP_ENTRY: Duplicate entry for key uk_user_mobile_hash'),
      remaining: 1
    });

    const stats = await migration.up();

    expect(stats.duplicates).toBe(1);
    expect(stats.remaining).toBe(1);
  });

  it('密文解不开（缺钥/换钥）时跳过，不覆盖原值', async () => {
    pii.decryptField.mockReturnValue('');
    installQueryMock({ batches: [[{ id: 20002, mobile: 'cipher-broken' }], []], remaining: 1 });

    const stats = await migration.up();

    expect(updateCalls()).toHaveLength(0);
    expect(stats.skipped).toBe(1);
  });
});
