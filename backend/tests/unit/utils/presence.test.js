jest.mock('../../../src/models', () => ({
  UserSession: { find: jest.fn() }
}));
jest.mock('../../../src/utils/privacyPrefs', () => ({
  getOnlineVisibilityForUsers: jest.fn()
}));
jest.mock('../../../src/utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const { UserSession } = require('../../../src/models');
const { getOnlineVisibilityForUsers } = require('../../../src/utils/privacyPrefs');
const { getPublicOnlineMap } = require('../../../src/utils/presence');

describe('utils/presence 批量在线状态', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getOnlineVisibilityForUsers.mockResolvedValue({});
  });

  it('有 socket 会话且隐私可见才算在线', async () => {
    UserSession.find.mockResolvedValue([{ userId: 2 }, { userId: 3 }]);
    getOnlineVisibilityForUsers.mockResolvedValue({ 2: true, 3: true, 4: false });

    const map = await getPublicOnlineMap([2, 3, 4, 5]);

    expect(map).toEqual({ 2: true, 3: true, 4: false, 5: false });
    expect(UserSession.find).toHaveBeenCalledWith({ userId: { $in: [2, 3, 4, 5] } });
    expect(getOnlineVisibilityForUsers).toHaveBeenCalledWith([2, 3, 4, 5]);
  });

  it('关闭展示在线 / 隐身时按离线返回', async () => {
    UserSession.find.mockResolvedValue([{ userId: 2 }, { userId: 3 }]);
    getOnlineVisibilityForUsers.mockResolvedValue({ 2: false, 3: true });

    expect(await getPublicOnlineMap([2, 3])).toEqual({ 2: false, 3: true });
  });

  it('会话查询失败时全部按离线，不抛错', async () => {
    UserSession.find.mockRejectedValue(new Error('mongo down'));

    const map = await getPublicOnlineMap([2]);

    expect(map).toEqual({ 2: false });
    expect(getOnlineVisibilityForUsers).not.toHaveBeenCalled();
  });

  it('空或非法 id 不查库', async () => {
    expect(await getPublicOnlineMap([])).toEqual({});
    expect(await getPublicOnlineMap([0, -1, 'x'])).toEqual({});
    expect(UserSession.find).not.toHaveBeenCalled();
  });
});
