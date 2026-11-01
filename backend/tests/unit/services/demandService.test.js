jest.mock('../../../src/models', () => ({
  Demand: {
    create: jest.fn(),
    findAndCountAll: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn()
  }
}));

const { Demand } = require('../../../src/models');
const demandService = require('../../../src/services/demandService');

const baseRow = (overrides = {}) => ({
  id: 1,
  user_id: 11108,
  service_type: 'online',
  game_id: 0,
  game_name: '王者荣耀',
  date: '2026-11-02',
  start_time: '09:30:00',
  end_time: '11:00:00',
  duration: 1.5,
  budget: 75,
  remark: '',
  offline_location: '',
  status: 'active',
  create_time: 1793341719,
  update_time: 1793341719,
  ...overrides
});

describe('services/demandService - 服务端精确时间计算', () => {
  beforeEach(() => jest.clearAllMocks());

  it('创建需求时以服务端计算的分钟时长落库，并返回时间戳与分钟数', async () => {
    Demand.create.mockImplementation(async (payload) => baseRow({ ...payload, id: 1 }));

    const result = await demandService.createDemand(
      11108, 'online', '王者荣耀', '2026-11-02', '2026-11-02', '09:30', '11:00', 75
    );

    expect(Demand.create).toHaveBeenCalledTimes(1);
    const payload = Demand.create.mock.calls[0][0];
    expect(payload.duration).toBe(1.5);
    expect(payload.date).toBe('2026-11-02');
    expect(payload.end_date).toBe('2026-11-02');
    expect(payload.start_time).toBe('09:30');
    expect(payload.end_time).toBe('11:00');

    expect(result.duration).toBe(1.5);
    expect(result.durationMinutes).toBe(90);
    expect(result.date).toBe('2026-11-02');
    expect(result.endDate).toBe('2026-11-02');
    expect(result.startTimestamp).toBe(new Date(2026, 10, 2, 9, 30, 0, 0).getTime());
    expect(result.endTimestamp).toBe(new Date(2026, 10, 2, 11, 0, 0, 0).getTime());
  });

  it('非整刻时段（09:05-11:00）落库 1.92 小时、返回 115 分钟', async () => {
    Demand.create.mockImplementation(async (payload) => baseRow({
      ...payload,
      start_time: '09:05:00',
      end_time: '11:00:00',
      id: 2
    }));

    const result = await demandService.createDemand(
      11108, 'online', '王者荣耀', '2026-11-02', '2026-11-02', '09:05', '11:00', 96
    );

    expect(Demand.create.mock.calls[0][0].duration).toBe(1.92);
    expect(result.durationMinutes).toBe(115);
  });

  it('跨天单按总跨度计算：11-01 16:00 → 11-03 23:00 = 55 小时', async () => {
    Demand.create.mockImplementation(async (payload) => baseRow({ ...payload, id: 3 }));

    const result = await demandService.createDemand(
      11108, 'online', '王者荣耀', '2026-11-01', '2026-11-03', '16:00', '23:00', 700
    );

    const payload = Demand.create.mock.calls[0][0];
    expect(payload.end_date).toBe('2026-11-03');
    expect(payload.duration).toBe(55);
    expect(result.duration).toBe(55);
    expect(result.durationMinutes).toBe(55 * 60);
    expect(result.date).toBe('2026-11-01');
    expect(result.endDate).toBe('2026-11-03');
    expect(result.endTimestamp).toBe(new Date(2026, 10, 3, 23, 0, 0, 0).getTime());
  });

  it('结束时间早于开始时间时拒绝创建（不落库）', async () => {
    await expect(
      demandService.createDemand(11108, 'online', '王者荣耀', '2026-11-02', '2026-11-02', '11:00', '09:30', 100)
    ).rejects.toThrow('结束时间必须晚于开始时间');
    expect(Demand.create).not.toHaveBeenCalled();
  });

  // BUG-04：过去日期不得发布
  it('过去日期拒绝创建（不落库）', async () => {
    const d = new Date(Date.now() - 86400000);
    const past = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await expect(
      demandService.createDemand(11108, 'online', '王者荣耀', past, past, '10:00', '12:00', 10)
    ).rejects.toThrow('不可发布过去日期的需求');
    expect(Demand.create).not.toHaveBeenCalled();
  });

  // BUG-05：预算必须为正数
  it.each([0, -5])('预算为 %s 时拒绝创建', async (budget) => {
    await expect(
      demandService.createDemand(11108, 'online', '王者荣耀', '2026-11-02', '2026-11-02', '09:00', '11:00', budget)
    ).rejects.toThrow('预算金额必须大于0');
    expect(Demand.create).not.toHaveBeenCalled();
  });

  // BUG-06：线下需求必须填写服务地点
  it('线下需求缺服务地点拒绝创建（不落库）', async () => {
    await expect(
      demandService.createDemand(11108, 'offline', '密室逃脱', '2026-11-02', '2026-11-02', '09:00', '11:00', 100)
    ).rejects.toThrow('线下需求必须填写服务地点');
    expect(Demand.create).not.toHaveBeenCalled();
  });

  it('列表返回 durationMinutes / startTimestamp / endTimestamp', async () => {
    Demand.findAndCountAll.mockResolvedValue({ rows: [baseRow()], count: 1 });

    const result = await demandService.getDemandList(11108, 1, 10);

    expect(result.list).toHaveLength(1);
    expect(result.list[0]).toMatchObject({
      demandId: 1,
      game: '王者荣耀',
      date: '2026-11-02',
      endDate: '2026-11-02',
      startTime: '09:30',
      endTime: '11:00',
      duration: 1.5,
      durationMinutes: 90,
      startTimestamp: new Date(2026, 10, 2, 9, 30, 0, 0).getTime(),
      endTimestamp: new Date(2026, 10, 2, 11, 0, 0, 0).getTime()
    });
    expect(result.pagination).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
  });

  it('详情对非发布者隐藏线下地址，并保留分钟级字段', async () => {
    Demand.findByPk.mockResolvedValue(baseRow({ offline_location: '上海市浦东新区', tags: '["温柔"]' }));

    const result = await demandService.getDemandDetail(1, 99999);

    expect(result.offlineLocation).toBe('');
    expect(result.tags).toEqual(['温柔']);
    expect(result.durationMinutes).toBe(90);
    expect(result.startTimestamp).toBeGreaterThan(0);
  });
});
