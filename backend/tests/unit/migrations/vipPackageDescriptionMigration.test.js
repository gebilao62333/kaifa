jest.mock('../../../src/config/mysql', () => ({ query: jest.fn() }));

const sequelize = require('../../../src/config/mysql');
const migration = require('../../../src/migrations/20261028000001_add_vip_package_description');

const TABLE = 'xn_vip_package';
const COLUMN = 'description';

const rowsResult = (names) => [names.map((name) => ({ col: name }))];
const tableResult = (exists) => [exists ? [{ t: TABLE }] : []];

describe('migrations - VIP 套餐描述字段（xn_vip_package.description）', () => {
  beforeEach(() => {
    sequelize.query.mockReset();
  });

  it('缺列时先判表存在、再判列、最后一次性 ALTER 补列', async () => {
    sequelize.query
      .mockResolvedValueOnce(tableResult(true)) // tableExists
      .mockResolvedValueOnce(rowsResult([]))     // columnExists
      .mockResolvedValueOnce([{}]);               // ALTER

    await migration.up();

    const [selectSql, selectOptions] = sequelize.query.mock.calls[1];
    expect(selectSql).toContain('INFORMATION_SCHEMA.COLUMNS');
    expect(selectOptions).toEqual({ replacements: [TABLE, COLUMN] });

    const [alterSql] = sequelize.query.mock.calls[2];
    expect(alterSql).toContain(`ALTER TABLE ${TABLE} ADD COLUMN ${COLUMN}`);
  });

  it('列已存在时不执行 ALTER（重复执行安全 / 幂等）', async () => {
    sequelize.query
      .mockResolvedValueOnce(tableResult(true))
      .mockResolvedValueOnce(rowsResult([COLUMN]));

    await migration.up();

    expect(sequelize.query).toHaveBeenCalledTimes(2);
  });

  it('表不存在时抛出清晰错误，不执行 ALTER', async () => {
    sequelize.query.mockResolvedValueOnce(tableResult(false));

    await expect(migration.up()).rejects.toThrow(/表 .* 不存在/);
    expect(sequelize.query).toHaveBeenCalledTimes(1);
  });

  it('down 在表/列不存在时不执行 ALTER', async () => {
    sequelize.query
      .mockResolvedValueOnce(tableResult(true))
      .mockResolvedValueOnce(rowsResult([]));

    await migration.down();

    expect(sequelize.query).toHaveBeenCalledTimes(2);
  });

  it('down 在列存在时 DROP', async () => {
    sequelize.query
      .mockResolvedValueOnce(tableResult(true))
      .mockResolvedValueOnce(rowsResult([COLUMN]))
      .mockResolvedValueOnce([{}]);

    await migration.down();

    const [alterSql] = sequelize.query.mock.calls[2];
    expect(alterSql).toContain(`DROP COLUMN ${COLUMN}`);
  });
});
