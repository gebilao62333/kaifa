const { normalizeRecommendEntries, buildRecommendEntries } = require('../../../src/utils/recommendConfig');

const now = 1770000000;

describe('utils - recommendConfig', () => {
  it('兼容历史纯数字数组，视为长期有效', () => {
    expect(normalizeRecommendEntries('[1, 2]', now)).toEqual([
      { userId: 1, expireTime: 0 },
      { userId: 2, expireTime: 0 }
    ]);
  });

  it('新格式保留到期时间，并剔除已过期与重复项', () => {
    const value = JSON.stringify([
      { userId: 1, expireTime: now + 100 },
      { userId: 2, expireTime: now - 1 },
      { userId: 1, expireTime: now + 999 },
      { userId: 3, expireTime: 0 },
      { userId: 0, expireTime: 0 }
    ]);
    expect(normalizeRecommendEntries(value, now)).toEqual([
      { userId: 1, expireTime: now + 100 },
      { userId: 3, expireTime: 0 }
    ]);
  });

  it('非法 JSON / 非数组返回空列表', () => {
    expect(normalizeRecommendEntries('{bad json', now)).toEqual([]);
    expect(normalizeRecommendEntries(null, now)).toEqual([]);
    expect(normalizeRecommendEntries({ userId: 1 }, now)).toEqual([]);
  });

  it('保存：durationHours 按当前时间换算到期时间，0 表示长期', () => {
    expect(buildRecommendEntries([
      { userId: 5, durationHours: 3 },
      { userId: 6, durationHours: 0 },
      { userId: 7, expireTime: now + 50 },
      8
    ], now)).toEqual([
      { userId: 5, expireTime: now + 3 * 3600 },
      { userId: 6, expireTime: 0 },
      { userId: 7, expireTime: now + 50 },
      { userId: 8, expireTime: 0 }
    ]);
  });

  it('保存：时长上限 1 年，非法用户去重收敛', () => {
    const entries = buildRecommendEntries([
      { userId: 9, durationHours: 100000 },
      { userId: '9', durationHours: 1 },
      { userId: 'x', durationHours: 1 }
    ], now);
    expect(entries).toEqual([{ userId: 9, expireTime: now + 365 * 24 * 3600 }]);
  });
});
