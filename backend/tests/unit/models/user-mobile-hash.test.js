const User = require('../../../src/models/mysql/User');
const { mobileFields, hashMobile } = require('../../../src/utils/mobile');

describe('User 模型 - mobile_hash 盲索引属性（B-7 回归）', () => {
  // Sequelize v6 的 set() 对未声明的属性直接 return：读写不对称会静默丢 hash，
  // 而 where:{mobile_hash} 仍按同名列查询。必须把 mobile_hash 声明为模型属性。
  it('rawAttributes 必须声明 mobile_hash（STRING(64) / 允许 NULL）', () => {
    const attr = User.rawAttributes.mobile_hash;
    expect(attr).toBeDefined();
    expect(attr.type.key).toBe('STRING');
    expect(attr.type.options.length).toBe(64);
    expect(attr.allowNull).toBe(true);
  });

  it('mobileFields 产出的 mobile_hash 会被 User.build 保留，且等于 hashMobile', () => {
    const fields = mobileFields('13800138001');
    const user = User.build(fields);

    expect(fields.mobile_hash).toHaveLength(64);
    expect(user.get('mobile_hash')).toBe(fields.mobile_hash);
    expect(user.get('mobile_hash')).toBe(hashMobile('13800138001'));
  });
});
