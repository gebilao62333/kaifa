const albumController = require('../../../src/controllers/album');

jest.mock('../../../src/services', () => ({
  cosSignedUrlService: {
    getSignedAccessUrl: jest.fn(url => Promise.resolve('signed:' + url)),
    resolveUrls: jest.fn(urls => Promise.resolve(urls || []))
  }
}));

jest.mock('../../../src/services/albumService', () => ({
  getPhotos: jest.fn(),
  getAlbumNames: jest.fn(),
  uploadPhoto: jest.fn(),
  deleteAlbumName: jest.fn(),
  deletePhoto: jest.fn(),
  likePhoto: jest.fn()
}));

jest.mock('../../../src/models', () => ({
  AlbumPhoto: { count: jest.fn() },
  User: { findByPk: jest.fn() }
}));

const { cosSignedUrlService } = require('../../../src/services');
const albumService = require('../../../src/services/albumService');
const { AlbumPhoto, User } = require('../../../src/models');

const VIP_USER = { id: 100001, vip: 1, vip_expire_time: Math.floor(Date.now() / 1000) + 86400 };
const NORMAL_USER = { id: 100001, vip: 0, vip_expire_time: 0 };

const mockReq = (overrides = {}) => ({ userId: 100001, body: {}, query: {}, params: {}, ...overrides });
const mockRes = () => {
  const res = {};
  res.setHeader = jest.fn().mockReturnValue(res);
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Controller - Album', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // 相册额度：默认按 VIP 处理，让非额度用例聚焦各自断言
    User.findByPk.mockResolvedValue(VIP_USER);
    AlbumPhoto.count.mockResolvedValue(0);
  });

  describe('getPhotos', () => {
    it('signs each photo url and thumbnail', async () => {
      albumService.getPhotos.mockResolvedValue({
        list: [
          { id: 1, url: 'a.jpg', thumbnail: 'a_t.jpg' },
          { id: 2, url: 'b.jpg' }
        ],
        total: 2
      });
      const req = mockReq({ query: { page: '1', pageSize: '12' } });
      const res = mockRes();

      await albumController.getPhotos(req, res);

      expect(albumService.getPhotos).toHaveBeenCalledWith(100001, 1, 12, undefined);
      expect(cosSignedUrlService.getSignedAccessUrl).toHaveBeenCalledWith('a.jpg');
      expect(cosSignedUrlService.getSignedAccessUrl).toHaveBeenCalledWith('a_t.jpg');
      expect(res.status).toHaveBeenCalledWith(200);
      const payload = res.json.mock.calls[0][0];
      expect(payload.data.list[0].url).toBe('signed:a.jpg');
    });

    it('handles result without list', async () => {
      albumService.getPhotos.mockResolvedValue([{ id: 1 }]);
      const req = mockReq();
      const res = mockRes();

      await albumController.getPhotos(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('returns 500 on service error', async () => {
      albumService.getPhotos.mockRejectedValue(new Error('db fail'));
      const req = mockReq();
      const res = mockRes();

      await albumController.getPhotos(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('uploadPhoto', () => {
    it('rejects missing url', async () => {
      const req = mockReq({ body: {} });
      const res = mockRes();

      await albumController.uploadPhoto(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('uploads successfully', async () => {
      albumService.uploadPhoto.mockResolvedValue({ id: 9 });
      const req = mockReq({ body: { url: 'x.jpg', description: 'd', privacy: 0, password: '', price: 0 } });
      const res = mockRes();

      await albumController.uploadPhoto(req, res);

      expect(albumService.uploadPhoto).toHaveBeenCalledWith(100001, 'x.jpg', 'd', 0, '', 0, undefined);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: '上传成功' }));
    });

    it('maps error to 400', async () => {
      albumService.uploadPhoto.mockRejectedValue(new Error('bad'));
      const req = mockReq({ body: { url: 'x.jpg' } });
      const res = mockRes();

      await albumController.uploadPhoto(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('普通用户相册上限为 20 张', async () => {
      User.findByPk.mockResolvedValue(NORMAL_USER);
      AlbumPhoto.count.mockResolvedValue(20);
      const req = mockReq({ body: { url: 'x.jpg' } });
      const res = mockRes();

      await albumController.uploadPhoto(req, res);

      expect(albumService.uploadPhoto).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(422);
      expect(res.json.mock.calls[0][0].message).toContain('开通 VIP 可扩容至 50 张');
    });

    it('VIP 用户相册上限放宽至 50 张', async () => {
      User.findByPk.mockResolvedValue(VIP_USER);
      AlbumPhoto.count.mockResolvedValue(49);
      albumService.uploadPhoto.mockResolvedValue({ id: 10 });
      const req = mockReq({ body: { url: 'y.jpg' } });
      const res = mockRes();

      await albumController.uploadPhoto(req, res);

      expect(albumService.uploadPhoto).toHaveBeenCalledWith(100001, 'y.jpg', undefined, undefined, undefined, undefined, undefined);
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe('albumName 分组', () => {
    it('getPhotos 显式传 albumName 时透传给 service 作筛选', async () => {
      albumService.getPhotos.mockResolvedValue({ list: [], total: 0 });
      const req = mockReq({ query: { page: '1', pageSize: '12', albumName: '旅行' } });
      const res = mockRes();

      await albumController.getPhotos(req, res);

      expect(albumService.getPhotos).toHaveBeenCalledWith(100001, 1, 12, '旅行');
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('getPhotos 未传 albumName 时按 undefined 处理（不筛选）', async () => {
      albumService.getPhotos.mockResolvedValue({ list: [], total: 0 });
      const req = mockReq({ query: {} });
      const res = mockRes();

      await albumController.getPhotos(req, res);

      expect(albumService.getPhotos).toHaveBeenCalledWith(100001, 1, 12, undefined);
    });

    it('uploadPhoto 透传 albumName 落库', async () => {
      albumService.uploadPhoto.mockResolvedValue({ id: 11 });
      const req = mockReq({ body: { url: 'z.jpg', albumName: '旅行' } });
      const res = mockRes();

      await albumController.uploadPhoto(req, res);

      expect(albumService.uploadPhoto).toHaveBeenCalledWith(100001, 'z.jpg', undefined, undefined, undefined, undefined, '旅行');
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('getAlbumNames 返回相册名列表，封面走 COS 签名', async () => {
      albumService.getAlbumNames.mockResolvedValue([{ name: '旅行', count: 3, cover: 'c.jpg' }]);
      const req = mockReq();
      const res = mockRes();

      await albumController.getAlbumNames(req, res);

      expect(albumService.getAlbumNames).toHaveBeenCalledWith(100001);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json.mock.calls[0][0].data).toEqual([{ name: '旅行', count: 3, cover: 'signed:c.jpg' }]);
    });
  });

  describe('deleteAlbumName 分组删除', () => {
    it('相册名为空返回 400', async () => {
      const req = mockReq({ body: { name: '  ' } });
      const res = mockRes();

      await albumController.deleteAlbumName(req, res);

      expect(albumService.deleteAlbumName).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('purge=false 仅移出分组', async () => {
      albumService.deleteAlbumName.mockResolvedValue({ affected: 3, purged: false });
      const req = mockReq({ body: { name: '旅行' } });
      const res = mockRes();

      await albumController.deleteAlbumName(req, res);

      expect(albumService.deleteAlbumName).toHaveBeenCalledWith(100001, '旅行', false);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json.mock.calls[0][0].message).toBe('已移出分组');
    });

    it('purge=true 连照片一起删除', async () => {
      albumService.deleteAlbumName.mockResolvedValue({ affected: 3, purged: true });
      const req = mockReq({ body: { name: '旅行', purge: true } });
      const res = mockRes();

      await albumController.deleteAlbumName(req, res);

      expect(albumService.deleteAlbumName).toHaveBeenCalledWith(100001, '旅行', true);
      expect(res.json.mock.calls[0][0].message).toBe('分组及照片已删除');
    });
  });

  describe('deletePhoto', () => {
    it('rejects missing id', async () => {
      const req = mockReq({ body: {} });
      const res = mockRes();

      await albumController.deletePhoto(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('deletes successfully', async () => {
      albumService.deletePhoto.mockResolvedValue(true);
      const req = mockReq({ body: { id: '5' } });
      const res = mockRes();

      await albumController.deletePhoto(req, res);

      expect(albumService.deletePhoto).toHaveBeenCalledWith(100001, 5);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('maps error to 422', async () => {
      albumService.deletePhoto.mockRejectedValue(new Error('not found'));
      const req = mockReq({ body: { id: 5 } });
      const res = mockRes();

      await albumController.deletePhoto(req, res);

      expect(res.status).toHaveBeenCalledWith(422);
    });
  });

  describe('likePhoto', () => {
    it('rejects missing id', async () => {
      const req = mockReq({ body: {} });
      const res = mockRes();

      await albumController.likePhoto(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('likes successfully', async () => {
      albumService.likePhoto.mockResolvedValue({ isLiked: true });
      const req = mockReq({ body: { id: 3 } });
      const res = mockRes();

      await albumController.likePhoto(req, res);

      expect(albumService.likePhoto).toHaveBeenCalledWith(100001, 3);
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('maps error to 422', async () => {
      albumService.likePhoto.mockRejectedValue(new Error('bad'));
      const req = mockReq({ body: { id: 3 } });
      const res = mockRes();

      await albumController.likePhoto(req, res);

      expect(res.status).toHaveBeenCalledWith(422);
    });
  });
});
