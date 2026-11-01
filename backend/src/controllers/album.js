const albumService = require('../services/albumService');
const { cosSignedUrlService } = require('../services');
const { AlbumPhoto, User } = require('../models');
const response = require('../utils/response');
const logger = require('../utils/logger');
const { isVipActive } = require('../utils/vipStatus');

// 相册张数上限：基础 20 张，VIP 扩容至 50 张（用户体系二元化后不再按成长等级解锁）
const ALBUM_LIMIT_BASE = 20;
const ALBUM_LIMIT_EXPANDED = 50;

const getPhotos = async (req, res) => {
  try {
    const { page = 1, pageSize = 12, albumName } = req.query;
    // albumName 仅在显式传参时作为筛选条件（空串 = 未分组），缺省返回全部
    const result = await albumService.getPhotos(
      req.userId,
      parseInt(page),
      parseInt(pageSize),
      albumName !== undefined ? String(albumName) : undefined
    );
    // 对相册图片做COS访问签名（防盗刷）
    if (result && Array.isArray(result.list)) {
      result.list = await Promise.all(result.list.map(async (p) => {
        if (p.url) p.url = await cosSignedUrlService.getSignedAccessUrl(p.url);
        if (p.thumbnail) p.thumbnail = await cosSignedUrlService.getSignedAccessUrl(p.thumbnail);
        return p;
      }));
    }
    response.success(res, result);
  } catch (error) {
    logger.error('获取相册错误:', error);
    response.error(res, error.message);
  }
};

// U-13：查看他人主页公开相册
const getUserPhotos = async (req, res) => {
  try {
    const targetUserId = parseInt(req.params.userId);
    if (!targetUserId) return response.badRequest(res, '用户ID不能为空');
    const { page = 1, pageSize = 12 } = req.query;
    const result = await albumService.getUserPublicPhotos(
      targetUserId,
      req.userId,
      parseInt(page),
      parseInt(pageSize)
    );
    if (result && Array.isArray(result.list)) {
      result.list = await Promise.all(result.list.map(async (p) => {
        if (p.url) p.url = await cosSignedUrlService.getSignedAccessUrl(p.url);
        if (p.thumbnail) p.thumbnail = await cosSignedUrlService.getSignedAccessUrl(p.thumbnail);
        return p;
      }));
    }
    response.success(res, result);
  } catch (error) {
    logger.error('获取用户相册错误:', error);
    response.error(res, error.message);
  }
};

// 当前用户已用过的相册名（分组筛选 chips 数据源），封面同样走 COS 签名
const getAlbumNames = async (req, res) => {
  try {
    const result = await albumService.getAlbumNames(req.userId);
    if (Array.isArray(result)) {
      await Promise.all(result.map(async (a) => {
        if (a.cover) a.cover = await cosSignedUrlService.getSignedAccessUrl(a.cover);
      }));
    }
    response.success(res, result);
  } catch (error) {
    logger.error('获取相册名列表错误:', error);
    response.error(res, error.message);
  }
};

// 删除相册名分组：purge=true 连分组内照片一起删除，否则仅移出分组
const deleteAlbumName = async (req, res) => {
  try {
    const { name, purge } = req.body || {};
    if (!name || !String(name).trim()) {
      return response.badRequest(res, '相册名不能为空');
    }
    const result = await albumService.deleteAlbumName(req.userId, String(name), purge === true || purge === 'true');
    response.success(res, result, result.purged ? '分组及照片已删除' : '已移出分组');
  } catch (error) {
    logger.error('删除相册分组错误:', error);
    response.badRequest(res, error.message);
  }
};

const uploadPhoto = async (req, res) => {
  try {
    const { url, description, privacy, password, price, albumName } = req.body;

    if (!url) {
      return response.badRequest(res, '缺少图片地址');
    }

    // VIP 相册扩容：普通用户 20 张，有效 VIP 50 张
    const user = await User.findByPk(req.userId, { attributes: ['id', 'vip', 'vip_expire_time'] });
    const limit = isVipActive(user) ? ALBUM_LIMIT_EXPANDED : ALBUM_LIMIT_BASE;
    const used = await AlbumPhoto.count({ where: { user_id: req.userId } });
    if (used >= limit) {
      return response.unprocessableEntity(
        res,
        `相册最多 ${limit} 张，开通 VIP 可扩容至 ${ALBUM_LIMIT_EXPANDED} 张`,
        { album: [`当前 ${used} 张，已达上限 ${limit} 张`] }
      );
    }

    const result = await albumService.uploadPhoto(req.userId, url, description, privacy, password, price, albumName);
    response.success(res, result, '上传成功');
  } catch (error) {
    logger.error('上传照片错误:', error);
    response.badRequest(res, error.message);
  }
};

const deletePhoto = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) {
      return response.badRequest(res, '照片ID不能为空');
    }

    await albumService.deletePhoto(req.userId, parseInt(id));
    response.success(res, {}, '删除成功');
  } catch (error) {
    logger.error('删除照片错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

const likePhoto = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) {
      return response.badRequest(res, '照片ID不能为空');
    }

    const result = await albumService.likePhoto(req.userId, parseInt(id));
    response.success(res, result);
  } catch (error) {
    logger.error('点赞照片错误:', error);
    response.unprocessableEntity(res, error.message);
  }
};

module.exports = {
  getPhotos,
  getAlbumNames,
  getUserPhotos,
  uploadPhoto,
  deleteAlbumName,
  deletePhoto,
  likePhoto
};
