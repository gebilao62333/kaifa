const {
  normalizeDateValue,
  parseMinuteOfDay,
  formatMinuteTime,
  getDemandTimestamp,
  computeDemandWindow,
  getDemandWindow
} = require('../../../src/utils/demandTime');

describe('utils/demandTime - 分钟级时间计算', () => {
  const localMs = (year, month, day, hour, minute) => new Date(year, month - 1, day, hour, minute, 0, 0).getTime();

  it('09:30 - 11:00 精确到分钟：90 分钟、1.5 小时、起止毫秒时间戳', () => {
    const window = computeDemandWindow('2026-11-02', '09:30', '2026-11-02', '11:00');

    expect(window.durationMinutes).toBe(90);
    expect(window.durationHours).toBe(1.5);
    expect(window.startDate).toBe('2026-11-02');
    expect(window.endDate).toBe('2026-11-02');
    expect(window.startTimestamp).toBe(localMs(2026, 11, 2, 9, 30));
    expect(window.endTimestamp).toBe(localMs(2026, 11, 2, 11, 0));
    // 同一需求的时间差直接等于分钟时长 × 60000
    expect(window.endTimestamp - window.startTimestamp).toBe(90 * 60000);
  });

  it('09:05 - 11:00 这种非整刻时段按分钟计算：115 分钟、1.92 小时', () => {
    const window = computeDemandWindow('2026-11-02', '09:05', '2026-11-02', '11:00');

    expect(window.durationMinutes).toBe(115);
    expect(window.durationHours).toBe(1.92);
    expect(window.endTimestamp - window.startTimestamp).toBe(115 * 60000);
  });

  it('带秒的 HH:mm:ss 入参归一到分钟（09:00:00 - 11:00:00 = 120 分钟）', () => {
    expect(computeDemandWindow('2026-11-02', '09:00:00', '2026-11-02', '11:00:00').durationMinutes).toBe(120);
  });

  it('不传结束日期时按同一天处理', () => {
    const window = computeDemandWindow('2026-11-02', '09:30', undefined, '11:00');
    expect(window.endDate).toBe('2026-11-02');
    expect(window.durationMinutes).toBe(90);
  });

  it('支持跨月、跨年日期（时间戳按本地日历计算）', () => {
    expect(computeDemandWindow('2026-10-31', '23:00', '2026-10-31', '23:30').startTimestamp)
      .toBe(localMs(2026, 10, 31, 23, 0));
    expect(computeDemandWindow('2026-12-31', '22:00', '2026-12-31', '23:00').durationMinutes).toBe(60);
    expect(computeDemandWindow('2028-02-29', '09:00', '2028-02-29', '10:00').durationMinutes).toBe(60);
  });

  it('跨天单：11-01 16:00 → 11-03 23:00 = 55 小时', () => {
    const window = computeDemandWindow('2026-11-01', '16:00', '2026-11-03', '23:00');

    expect(window.durationMinutes).toBe(2 * 1440 + 7 * 60);
    expect(window.durationHours).toBe(55);
    expect(window.startTimestamp).toBe(localMs(2026, 11, 1, 16, 0));
    expect(window.endTimestamp).toBe(localMs(2026, 11, 3, 23, 0));
  });

  it('跨天单允许结束时刻早于开始时刻（次日 09:00 结束）', () => {
    const window = computeDemandWindow('2026-11-01', '20:00', '2026-11-02', '09:00');
    expect(window.durationMinutes).toBe(13 * 60);
    expect(window.durationHours).toBe(13);
  });

  it('跨年跨天单：12-31 20:00 → 01-01 09:00 = 13 小时', () => {
    const window = computeDemandWindow('2026-12-31', '20:00', '2027-01-01', '09:00');
    expect(window.durationMinutes).toBe(13 * 60);
    expect(window.endTimestamp).toBe(localMs(2027, 1, 1, 9, 0));
  });

  it('结束必须晚于开始：同日等时刻/倒序、跨天但结束日期更早都抛错', () => {
    expect(() => computeDemandWindow('2026-11-02', '11:00', '2026-11-02', '11:00')).toThrow('结束时间必须晚于开始时间');
    expect(() => computeDemandWindow('2026-11-02', '11:00', '2026-11-02', '09:30')).toThrow('结束时间必须晚于开始时间');
    expect(() => computeDemandWindow('2026-11-02', '09:00', '2026-11-01', '10:00')).toThrow('结束时间必须晚于开始时间');
  });

  it('拒绝非法日期与时间（含越界日期、24:00、09:60）', () => {
    expect(() => computeDemandWindow('2026-02-30', '09:00', '2026-02-30', '10:00')).toThrow('日期不合法');
    expect(() => computeDemandWindow('2026-13-01', '09:00', '2026-13-01', '10:00')).toThrow('日期格式不正确，应为 YYYY-MM-DD');
    expect(() => computeDemandWindow('2026-11-02', '24:00', '2026-11-02', '25:00')).toThrow('开始时间格式不正确，应为 HH:mm');
    expect(() => computeDemandWindow('2026-11-02', '09:60', '2026-11-02', '11:00')).toThrow('开始时间格式不正确，应为 HH:mm');
    expect(() => computeDemandWindow('2026-11-02', '09:00', '2026-11-02', '25:00')).toThrow('结束时间格式不正确，应为 HH:mm');
    expect(() => computeDemandWindow('2026-11-02', '09:00', '2026-02-30', '10:00')).toThrow('日期不合法');
  });

  it('parseMinuteOfDay 与 getDemandTimestamp 对非法入参返回 -1 / 0', () => {
    expect(parseMinuteOfDay('09:30')).toBe(570);
    expect(parseMinuteOfDay('')).toBe(-1);
    expect(parseMinuteOfDay('9:30')).toBe(-1);
    expect(getDemandTimestamp('2026-11-02', '09:30')).toBe(localMs(2026, 11, 2, 9, 30));
    expect(getDemandTimestamp('2026-02-30', '09:30')).toBe(0);
    expect(getDemandTimestamp('2026-11-02', 'bad')).toBe(0);
  });

  it('normalizeDateValue 兼容 Date 对象且不受 UTC 偏移影响', () => {
    expect(normalizeDateValue('2026-11-02')).toBe('2026-11-02');
    expect(normalizeDateValue(new Date(2026, 10, 2))).toBe('2026-11-02');
    expect(normalizeDateValue(null)).toBe('');
  });

  it('formatMinuteTime 把 TIME 列统一成 HH:mm', () => {
    expect(formatMinuteTime('09:05:00')).toBe('09:05');
    expect(formatMinuteTime('09:30')).toBe('09:30');
    expect(formatMinuteTime(null)).toBe('');
  });

  it('getDemandWindow 从库里的 date/end_date/start_time/end_time 还原时间窗', () => {
    const window = getDemandWindow({
      date: '2026-11-01',
      end_date: '2026-11-03',
      start_time: '09:30:00',
      end_time: '11:00:00'
    });

    expect(window.durationMinutes).toBe(2 * 1440 + 90);
    expect(window.durationHours).toBe(49.5);
    expect(window.startTimestamp).toBe(localMs(2026, 11, 1, 9, 30));
  });

  it('getDemandWindow 在 end_date 为空时回落到 date（存量数据）', () => {
    const window = getDemandWindow({ date: '2026-11-01', start_time: '09:30:00', end_time: '11:00:00' });

    expect(window.endDate).toBe('2026-11-01');
    expect(window.durationMinutes).toBe(90);
    expect(window.durationHours).toBe(1.5);
  });

  it('getDemandWindow 对存量异常数据不抛错，回落 0 / null（日期原样返回）', () => {
    expect(getDemandWindow({ date: '2026-02-30', start_time: '09:00', end_time: '10:00' }))
      .toEqual({
        startDate: '2026-02-30',
        endDate: '2026-02-30',
        startTimestamp: 0,
        endTimestamp: 0,
        durationMinutes: null,
        durationHours: null
      });
    expect(getDemandWindow({})).toEqual({
      startDate: '',
      endDate: '',
      startTimestamp: 0,
      endTimestamp: 0,
      durationMinutes: null,
      durationHours: null
    });
  });
});
