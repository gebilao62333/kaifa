const express = require('express');
const router = express.Router();
const albumController = require('../controllers/album');
const { authMiddleware } = require('../middlewares');
const upload = require('../config/upload');

router.get('/photos', authMiddleware, albumController.getPhotos);
// 相册名分组列表（筛选 chips 数据源）
router.get('/names', authMiddleware, albumController.getAlbumNames);
// 删除相册名分组（purge=true 连照片一起删）
router.post('/name/delete', authMiddleware, albumController.deleteAlbumName);
// U-13：他人主页公开相册
router.get('/user/:userId', authMiddleware, albumController.getUserPhotos);
router.post('/upload', authMiddleware, albumController.uploadPhoto);
router.post('/delete', authMiddleware, albumController.deletePhoto);
router.post('/like', authMiddleware, albumController.likePhoto);

module.exports = router;
