const { AlbumPhoto, AlbumLike } = require('../models');
const mediaAssetService = require('./mediaAssetService');
const { getTimestamp, parseQuery } = require('../utils/helper');
const logger = require('../utils/logger');
const { Op } = require('sequelize');

// 相册照片列表（当前用户的相册），带点赞数与"我是否点过赞"；
// albumName 传入时按相册名筛选（空串 = 只看未分组）
const getPhotos = async (userId, page = 1, pageSize = 12, albumName) => {
  const { offset, limit } = parseQuery({ page, pageSize });

  const where = { user_id: userId, status: 1 };
  if (albumName !== undefined && albumName !== null) where.album_name = String(albumName).slice(0, 50);

  const { count, rows } = await AlbumPhoto.findAndCountAll({
    where,
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });

  // 批量查询当前用户对这批照片的点赞，避免逐条 N+1
  const likedSet = new Set();
  if (userId && rows.length > 0) {
    const likes = await AlbumLike.findAll({
      where: { user_id: userId, photo_id: { [Op.in]: rows.map(r => r.id) } },
      attributes: ['photo_id']
    });
    likes.forEach(l => likedSet.add(Number(l.photo_id)));
  }

  return {
    total: count,
    page: Number(page),
    pageSize: Number(pageSize),
    list: rows.map(p => ({
      id: p.id,
      url: p.image_url,
      thumbnail: p.image_url,
      description: p.description || '',
      albumName: p.album_name || '',
      privacy: p.privacy,
      likeCount: p.likes || 0,
      isLiked: likedSet.has(Number(p.id)),
      createTime: p.create_time
    }))
  };
};

// 当前用户已用过的相册名（去重，附带张数与封面=该组最新照片），用于前端分组筛选 chips 与封面墙
const getAlbumNames = async (userId) => {
  const rows = await AlbumPhoto.findAll({
    where: { user_id: userId, status: 1, album_name: { [Op.ne]: '' } },
    attributes: [
      'album_name',
      [AlbumPhoto.sequelize.fn('COUNT', AlbumPhoto.sequelize.col('id')), 'count'],
      // 分组内最新一张照片作为封面；MAX(create_time) 同秒时取 id 更大者兜底
      [AlbumPhoto.sequelize.literal(`(SELECT p.image_url FROM xn_album_photo p WHERE p.user_id = xn_album_photo.user_id AND p.album_name = xn_album_photo.album_name AND p.status = 1 ORDER BY p.create_time DESC, p.id DESC LIMIT 1)`), 'cover']
    ],
    group: ['album_name'],
    order: [[AlbumPhoto.sequelize.literal('count'), 'DESC']],
    raw: true
  });
  return rows.map(r => ({ name: r.album_name, count: Number(r.count) || 0, cover: r.cover || '' }));
};

// U-13：他人主页相册——只返回 public 照片（password/paid/private 需单独解锁，当前不暴露）
const getUserPublicPhotos = async (targetUserId, viewerId, page = 1, pageSize = 12) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  const { count, rows } = await AlbumPhoto.findAndCountAll({
    where: { user_id: Number(targetUserId), status: 1, privacy: 'public' },
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });
  const likedSet = new Set();
  if (viewerId && rows.length > 0) {
    const likes = await AlbumLike.findAll({
      where: { user_id: Number(viewerId), photo_id: { [Op.in]: rows.map(r => r.id) } },
      attributes: ['photo_id']
    });
    likes.forEach(l => likedSet.add(Number(l.photo_id)));
  }
  return {
    total: count,
    page: Number(page),
    pageSize: Number(pageSize),
    list: rows.map(p => ({
      id: p.id,
      url: p.image_url,
      thumbnail: p.image_url,
      description: p.description || '',
      albumName: p.album_name || '',
      privacy: p.privacy,
      likeCount: p.likes || 0,
      isLiked: likedSet.has(Number(p.id)),
      createTime: p.create_time
    }))
  };
};

const uploadPhoto = async (userId, url, description, privacy, password, price, albumName = '') => {
  const photo = await AlbumPhoto.create({
    user_id: userId,
    image_url: url,
    description: description || '',
    album_name: String(albumName || '').trim().slice(0, 50),
    privacy: privacy || 'public',
    password: password || null,
    price: price ? parseFloat(price) : 0,
    likes: 0,
    status: 1,
    create_time: getTimestamp()
  });

  // 登记媒资，便于审计与级联删除
  try {
    await mediaAssetService.register({
      userId,
      url,
      fileType: 'image',
      bizType: 'album',
      bizId: photo.id,
      storage: url.includes('.myqcloud.com') ? 'cos' : 'local'
    });
  } catch (e) {
    logger.error('[相册] 登记媒资失败:', e.message);
  }

  return { id: photo.id, url: photo.image_url };
};

// 删除相册名分组：purge=false 仅把照片移出分组（变为未分组）；purge=true 连分组内照片一起删除
const deleteAlbumName = async (userId, name, purge = false) => {
  const trimmed = String(name || '').trim().slice(0, 50);
  if (!trimmed) throw new Error('相册名不能为空');

  const where = { user_id: userId, album_name: trimmed, status: 1 };
  if (!purge) {
    const [affected] = await AlbumPhoto.update({ album_name: '' }, { where });
    return { affected, purged: false };
  }

  const photos = await AlbumPhoto.findAll({ where, attributes: ['id'] });
  const ids = photos.map(p => p.id);
  if (ids.length === 0) return { affected: 0, purged: true };

  // 逐张清理底层存储与媒资登记，容忍单张失败，避免孤儿文件阻塞整组删除
  for (const id of ids) {
    try {
      await mediaAssetService.removeByBiz('album', id);
    } catch (e) {
      logger.error('[相册] 分组删除清理媒资失败:', e.message);
    }
  }
  await AlbumLike.destroy({ where: { photo_id: { [Op.in]: ids } } });
  const affected = await AlbumPhoto.destroy({ where: { id: { [Op.in]: ids } } });
  return { affected, purged: true };
};

const deletePhoto = async (userId, photoId) => {
  const photo = await AlbumPhoto.findOne({ where: { id: photoId, user_id: userId } });

  if (!photo) {
    throw new Error('照片不存在或无权删除');
  }

  // 同步清理底层存储（COS或本地）与媒资登记表，避免孤儿文件
  try {
    await mediaAssetService.removeByBiz('album', photoId);
  } catch (e) {
    logger.error('[相册] 清理媒资失败:', e.message);
  }

  await AlbumLike.destroy({ where: { photo_id: photoId } });
  await photo.destroy();
  return true;
};

const likePhoto = async (userId, photoId) => {
  const photo = await AlbumPhoto.findByPk(photoId);

  if (!photo) {
    throw new Error('照片不存在');
  }

  const existing = await AlbumLike.findOne({
    where: { photo_id: photoId, user_id: userId }
  });

  if (existing) {
    await existing.destroy();
    await photo.decrement('likes');
  } else {
    await AlbumLike.create({
      photo_id: photoId,
      user_id: userId,
      create_time: getTimestamp()
    });
    await photo.increment('likes');
  }

  await photo.reload();
  return { isLiked: !existing, likeCount: photo.likes || 0 };
};

module.exports = {
  getPhotos,
  getAlbumNames,
  getUserPublicPhotos,
  uploadPhoto,
  deleteAlbumName,
  deletePhoto,
  likePhoto
};
