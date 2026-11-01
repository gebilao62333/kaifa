const { Post, PostLike, PostComment, PostUnlock, User, UserFollow, VirtualUserTag, UserPref } = require('../models');
const mediaAssetService = require('./mediaAssetService');
const notificationCenterService = require('./notificationCenterService');
const { parsePrefData, PROFILE_EXTRA_KEY } = require('./userPrefService');
const { getTimestamp, parseQuery } = require('../utils/helper');
const logger = require('../utils/logger');
const { Op } = require('sequelize');
const crypto = require('crypto');
const sequelize = require('../config/mysql');
const bcrypt = require('bcryptjs');
const { moneyMinus } = require('../utils/sql');

// 兼容逗号分隔字符串和 JSON 数组两种 images 存储格式
const parseImages = (raw) => {
  if (!raw) return [];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try { const arr = JSON.parse(trimmed); return Array.isArray(arr) ? arr.filter(Boolean) : []; } catch {}
    }
    return trimmed.split(',').map(s => s.trim()).filter(Boolean);
  }
  if (Array.isArray(raw)) return raw.filter(Boolean);
  return [];
};

// videos 列是 STRING：前端可能传数组（无视频时为 []）或字符串。
// 不能直接用 `videos || ''`——空数组是 truthy，会被 Sequelize 以
// "string violation: videos cannot be an array or an object" 拒绝并抛出 500。
const normalizeVideos = (raw) => {
  if (!raw) return '';
  if (Array.isArray(raw)) return raw.filter(Boolean).join(',');
  return String(raw);
};

// ===== 动态可见范围（前后端唯一口径）=====
// C 端 visibility：0 公开 / 1 仅关注 / 2 私密 / 3 密码查看 / 4 付费查看
// 落库 xn_post.is_private：0 公开 / 1 密码 / 2 付费 / 3 仅关注 / 4 私密
// 1/2 沿用历史值，3/4 为新增语义（Post.is_private 是 TINYINT，追加值不需要改表结构）。
const VISIBILITY = Object.freeze({ PUBLIC: 0, FRIENDS: 1, PRIVATE: 2, PASSWORD: 3, PAY: 4 });
const PRIVATE_FLAG = Object.freeze({ PUBLIC: 0, PASSWORD: 1, PAY: 2, FRIENDS: 3, PRIVATE: 4 });

const toPrivateFlag = (visibility) => {
  switch (Number(visibility)) {
    case VISIBILITY.FRIENDS: return PRIVATE_FLAG.FRIENDS;
    case VISIBILITY.PRIVATE: return PRIVATE_FLAG.PRIVATE;
    case VISIBILITY.PASSWORD: return PRIVATE_FLAG.PASSWORD;
    case VISIBILITY.PAY: return PRIVATE_FLAG.PAY;
    default: return PRIVATE_FLAG.PUBLIC;
  }
};

const isFollowing = async (followerId, followingId) => {
  if (!followerId || !followingId) return false;
  try {
    const row = await UserFollow.findOne({
      where: { follower_id: followerId, following_id: followingId }
    });
    return !!row;
  } catch (e) {
    return false;
  }
};

// 列表/搜索可见范围：公开动态 + 自己的仅关注/私密动态 + 已关注作者的仅关注动态
const buildVisibilityWhere = async (viewerId) => {
  const or = [{ is_private: PRIVATE_FLAG.PUBLIC }];
  if (viewerId) {
    or.push({
      user_id: viewerId,
      is_private: { [Op.in]: [PRIVATE_FLAG.FRIENDS, PRIVATE_FLAG.PRIVATE] }
    });
    let rows = [];
    try {
      rows = await UserFollow.findAll({
        where: { follower_id: viewerId },
        attributes: ['following_id'],
        raw: true
      });
    } catch (e) {
      rows = [];
    }
    const followingIds = (rows || []).map(row => row.following_id).filter(Boolean);
    if (followingIds.length > 0) {
      or.push({
        is_private: PRIVATE_FLAG.FRIENDS,
        user_id: { [Op.in]: followingIds }
      });
    }
  }
  return { [Op.or]: or };
};

// 评论等附属资源：密码/付费帖需已解锁；仅关注/私密按作者与关注关系判断
const canViewPost = async (post, viewerId) => {
  if (!post) return false;
  const privateFlag = Number(post.is_private) || PRIVATE_FLAG.PUBLIC;
  if (privateFlag === PRIVATE_FLAG.PUBLIC) return true;
  if (viewerId && String(post.user_id) === String(viewerId)) return true;
  if (privateFlag === PRIVATE_FLAG.FRIENDS) {
    return isFollowing(viewerId, post.user_id);
  }
  if (privateFlag === PRIVATE_FLAG.PASSWORD || privateFlag === PRIVATE_FLAG.PAY) {
    if (!viewerId) return false;
    const unlock = await PostUnlock.findOne({
      where: { post_id: post.id, user_id: viewerId }
    });
    return !!unlock;
  }
  return false;
};

// 发布动态的话题：动态表只存一个 tag_id（保持现状）。
// 优先用前端传的标签 id；若用户选的是资料里的「交友口号/兴趣爱好/擅长游戏」等自定义词（没有标签库 id），
// 按名称复用已有标签，查不到则落一条标签库记录，保证广场筛选能按该话题统计到这条动态。
const TOPIC_NAME_MAX_LENGTH = 30;
const normalizeTopicName = (value) => (typeof value === 'string' ? value.trim().slice(0, TOPIC_NAME_MAX_LENGTH) : '');

const resolvePostTagId = async (tagIds, topicNames) => {
  const firstId = Array.isArray(tagIds) ? Number(tagIds[0]) : 0;
  if (Number.isInteger(firstId) && firstId > 0) return firstId;

  const name = Array.isArray(topicNames) ? normalizeTopicName(topicNames[0]) : '';
  if (!name) return 0;

  const existed = await VirtualUserTag.findOne({ where: { name }, attributes: ['id'] });
  if (existed) return existed.id;

  const now = getTimestamp();
  try {
    const created = await VirtualUserTag.create({
      name,
      category: null,
      is_default: 0,
      sort_order: 0,
      status: 1,
      create_time: now,
      update_time: now
    });
    return created.id;
  } catch (error) {
    // 并发发帖可能同时创建同名标签：回查一次，仍失败则按无标签发布，不影响主流程
    const retry = await VirtualUserTag.findOne({ where: { name }, attributes: ['id'] });
    if (retry) return retry.id;
    logger.warn('[动态] 创建话题标签失败:', error.message);
    return 0;
  }
};

const createPost = async (userId, content, images, videos, tagIds, location, visibility, password, price, topicNames = []) => {
  // 仅写入模型实际存在的列；visibility 映射为 is_private/private_password/private_price
  const post = await Post.create({
    user_id: userId,
    content,
    images: Array.isArray(images) ? images.filter(Boolean).join(',') : (images || ''),
    videos: normalizeVideos(videos),
    tag_id: await resolvePostTagId(tagIds, topicNames),
    is_private: toPrivateFlag(visibility),
    // 审计 M8：私密帖密码原先用 MD5（可被彩虹表/暴力破解），改为 bcrypt
    private_password: (visibility === 3 && password)
      ? await bcrypt.hash(String(password), 10)
      : null,
    private_price: visibility === 4 ? (price || 0) : 0,
    create_time: getTimestamp()
  });

  // 登记媒体资，供 deletePost 级联清理底层存储，避免 COS 孤儿文件
  const imageList = Array.isArray(images) ? images.filter(Boolean) : (images ? String(images).split(',').filter(Boolean) : []);
  const videoList = Array.isArray(videos) ? videos.filter(Boolean) : (videos ? String(videos).split(',').filter(Boolean) : []);
  const mediaItems = [];
  imageList.forEach(url => mediaItems.push({ userId, url, fileType: 'image', bizType: 'circle', bizId: post.id }));
  videoList.forEach(url => mediaItems.push({ userId, url, fileType: 'video', bizType: 'circle', bizId: post.id }));
  if (mediaItems.length) {
    try {
      await mediaAssetService.registerBatch(mediaItems);
    } catch (e) {
      logger.error('[动态] 登记媒资失败:', e.message);
    }
  }

  return {
    postId: post.id
  };
};

const repostPost = async (userId, repostId, comment = '') => {  // 找原帖
  const original = await Post.findByPk(repostId);
  if (!original) throw new Error('原帖不存在或已删除');
  // 仅公开动态可转发：密码/付费/仅关注/私密一律拦截，避免把私密内容扩散出去
  if (Number(original.is_private) !== PRIVATE_FLAG.PUBLIC) throw new Error('不能转发私密帖子');

  // 创建转发帖子
  const post = await Post.create({
    user_id: userId,
    content: comment || '转发动态',
    repost_id: repostId,
    create_time: getTimestamp(),
    status: 1
  });

  // 原帖分享数 +1
  await Post.increment('share_num', { by: 1, where: { id: repostId } });

  return { postId: post.id, repostId };
};

// 广场标签筛选：tagId 精确优先；历史前端仍可能传标签名称，此时按名称反查 id。
// 名称查不到时返回空列表，避免退化成「忽略筛选、返回全部动态」误导用户。
const resolveTagFilter = async (tagFilter) => {
  if (tagFilter === undefined || tagFilter === null) return { matched: true, tagId: null };
  const raw = typeof tagFilter === 'string' ? tagFilter.trim() : tagFilter;
  if (raw === '' || raw === 0) return { matched: true, tagId: null };

  const numeric = Number(raw);
  if (Number.isInteger(numeric) && numeric > 0) {
    return { matched: true, tagId: numeric };
  }

  const tag = await VirtualUserTag.findOne({
    where: { name: String(raw) },
    attributes: ['id']
  });
  return tag ? { matched: true, tagId: tag.id } : { matched: false, tagId: null };
};

const getPosts = async (userId, tagId, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  
  const where = {
    status: 1,
    ...(await buildVisibilityWhere(userId))
  };
  
  const tagFilter = await resolveTagFilter(tagId);
  if (!tagFilter.matched) {
    return { total: 0, list: [] };
  }
  if (tagFilter.tagId) {
    where.tag_id = tagFilter.tagId;
  }
  
  const { count, rows } = await Post.findAndCountAll({
    where,
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });
  
  const posts = await Promise.all(rows.map(async (post) => {
    const author = await User.findByPk(post.user_id);
    const isLiked = userId ? await PostLike.findOne({
      where: { post_id: post.id, user_id: userId }
    }) : false;

    // 如果是转发贴，获取原帖信息
    let repostInfo = {};
    if (post.repost_id && post.repost_id > 0) {
      try {
        const original = await Post.findByPk(post.repost_id);
        if (original) {
          const originalAuthor = await User.findByPk(original.user_id);
          repostInfo = {
            repostId: post.repost_id,
            repostContent: original.content || '',
            repostNickname: originalAuthor?.nickname || '',
            repostUserId: original.user_id
          };
        }
      } catch (e) {
        // 原帖可能已删除
      }
    }
    
    return {
      postId: post.id,
      userId: post.user_id,
      nickname: author?.nickname || '',
      avatar: author?.avatar || '',
      content: post.content,
      images: parseImages(post.images),
      videos: post.videos || '',
      likes: post.thumb_num,
      comments: post.comment_num,
      shares: post.share_num,
      repostId: post.repost_id || 0,
      repostContent: repostInfo.repostContent || '',
      repostNickname: repostInfo.repostNickname || '',
      tagId: post.tag_id,
      type: post.type,
      isLiked: !!isLiked,
      createTime: post.create_time
    };
  }));
  
  return {
    total: count,
    list: posts
  };
};

// 关键词搜索公开动态（仅 status=1 且非私密），按时间倒序
const searchPosts = async (userId, keyword, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });

  const kw = String(keyword || '').trim();
  if (!kw) {
    return { total: 0, list: [] };
  }

  const { count, rows } = await Post.findAndCountAll({
    where: {
      status: 1,
      ...(await buildVisibilityWhere(userId)),
      content: { [Op.like]: `%${kw}%` }
    },
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });

  const posts = await Promise.all(rows.map(async (post) => {
    const author = await User.findByPk(post.user_id);
    return {
      postId: post.id,
      userId: post.user_id,
      nickname: author?.nickname || '',
      avatar: author?.avatar || '',
      content: post.content,
      images: parseImages(post.images),
      videos: post.videos || '',
      likes: post.thumb_num,
      comments: post.comment_num,
      createTime: post.create_time
    };
  }));

  return { total: count, list: posts };
};

const getPostDetail = async (userId, postId) => {
  const post = await Post.findByPk(postId);
  
  if (!post) {
    throw new Error('帖子不存在');
  }
  
  const privateFlag = Number(post.is_private) || PRIVATE_FLAG.PUBLIC;

  // 密码/付费：未解锁只返回锁定占位（可解锁）
  if (privateFlag === PRIVATE_FLAG.PASSWORD || privateFlag === PRIVATE_FLAG.PAY) {
    if (String(post.user_id) !== String(userId)) {
      const unlock = await PostUnlock.findOne({
        where: { post_id: postId, user_id: userId }
      });
      if (!unlock) {
        return {
          postId: post.id,
          isPrivate: true,
          privateType: privateFlag,
          privatePrice: post.private_price,
          locked: true
        };
      }
    }
  }

  // 仅关注：非作者且未关注作者时只返回锁定占位（不支持解锁）
  if (privateFlag === PRIVATE_FLAG.FRIENDS) {
    if (String(post.user_id) !== String(userId) && !(await isFollowing(userId, post.user_id))) {
      return {
        postId: post.id,
        isPrivate: true,
        privateType: PRIVATE_FLAG.FRIENDS,
        privatePrice: 0,
        locked: true
      };
    }
  }

  // 私密：仅作者本人可见
  if (privateFlag === PRIVATE_FLAG.PRIVATE && String(post.user_id) !== String(userId)) {
    return {
      postId: post.id,
      isPrivate: true,
      privateType: PRIVATE_FLAG.PRIVATE,
      privatePrice: 0,
      locked: true
    };
  }
  
  const author = await User.findByPk(post.user_id);
  const isLiked = userId ? await PostLike.findOne({
    where: { post_id: postId, user_id: userId }
  }) : false;
  
  return {
    postId: post.id,
    userId: post.user_id,
    nickname: author?.nickname || '',
    avatar: author?.avatar || '',
    content: post.content,
    // 与列表/搜索共用 parseImages：兼容逗号分隔与 JSON 数组两种历史存储格式
    images: parseImages(post.images),
    videos: post.videos || '',
    likes: post.thumb_num,
    comments: post.comment_num,
    shares: post.share_num,
    tagId: post.tag_id,
    type: post.type,
    repostId: post.repost_id || 0,
    isLiked: !!isLiked,
    createTime: post.create_time,
    locked: false
  };
};

const unlockPost = async (userId, postId, unlockType, password) => {
  const post = await Post.findByPk(postId);
  
  if (!post) {
    throw new Error('帖子不存在');
  }
  
  if (Number(post.is_private) === PRIVATE_FLAG.PUBLIC) {
    throw new Error('帖子不需要解锁');
  }

  if (Number(post.is_private) === PRIVATE_FLAG.FRIENDS || Number(post.is_private) === PRIVATE_FLAG.PRIVATE) {
    throw new Error('该动态不支持解锁');
  }
  
  const existing = await PostUnlock.findOne({
    where: { post_id: postId, user_id: userId }
  });
  
  if (existing) {
    throw new Error('已解锁过该帖子');
  }
  
  if (post.is_private === 1) {
    const stored = String(post.private_password || '');
    let matched = false;

    if (stored.startsWith('$2')) {
      matched = await bcrypt.compare(String(password), stored);
    } else if (stored) {
      // 兼容历史 MD5 记录：校验通过后顺手升级为 bcrypt，避免继续沿用弱哈希
      matched = crypto.createHash('md5').update(String(password)).digest('hex') === stored;
      if (matched) {
        try {
          await post.update({ private_password: await bcrypt.hash(String(password), 10) });
        } catch (upgradeError) {
          logger.warn('[动态] 私密帖密码升级 bcrypt 失败:', upgradeError.message);
        }
      }
    }

    if (!matched) {
      throw new Error('密码错误');
    }
  }

  // 事务内先写解锁记录（唯一键 post_id+user_id 拦截并发重复解锁），再执行扣费
  const transaction = await sequelize.transaction();
  try {
    await PostUnlock.create({
      post_id: postId,
      user_id: userId,
      price: post.private_price,
      create_time: getTimestamp()
    }, { transaction });

    if (post.is_private === 2) {
      // 原子扣款：余额不足则不扣并回滚（连同上面的解锁记录）
      const [affected] = await User.update(
        { money: moneyMinus('money', post.private_price) },
        { where: { id: userId, money: { [Op.gte]: post.private_price } }, transaction }
      );
      if (!affected) {
        throw new Error('虚拟币不足');
      }

      await User.increment('money', {
        by: post.private_price,
        where: { id: post.user_id },
        transaction
      });
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new Error('已解锁过该帖子');
    }
    throw error;
  }

  return true;
};

const getMyPosts = async (userId, page, pageSize) => {
  const { offset, limit } = parseQuery({ page, pageSize });
  
  const { count, rows } = await Post.findAndCountAll({
    where: { user_id: userId },
    offset,
    limit,
    order: [['create_time', 'DESC']]
  });
  
  const posts = rows.map(post => ({
    postId: post.id,
    content: post.content,
    // 与列表/详情共用 parseImages，避免 JSON 数组被 split 成一段 URL
    images: parseImages(post.images),
    videos: post.videos || '',
    likes: post.thumb_num,
    comments: post.comment_num,
    shares: post.share_num,
    // 0/未设置按已发布处理；2 为未通过，其余（1）为已发布
    status: Number(post.status) === 2 ? 'rejected' : (Number(post.status) === 0 ? 'review' : 'published'),
    createTime: post.create_time
  }));
  
  return {
    total: count,
    list: posts
  };
};

const likePost = async (userId, postId) => {
  const post = await Post.findByPk(postId);
  
  if (!post) {
    throw new Error('帖子不存在');
  }
  
  const existing = await PostLike.findOne({
    where: { post_id: postId, user_id: userId }
  });
  
  if (existing) {
    await existing.destroy();
    await post.decrement('thumb_num');
    return { isLiked: false };
  }
  
  await PostLike.create({
    post_id: postId,
    user_id: userId,
    create_time: getTimestamp()
  });
  
  await post.increment('thumb_num');
  // U-12：给作者写一条点赞互动通知（自己赞自己不通知）
  if (Number(post.user_id) !== Number(userId)) {
    try {
      const liker = await User.findByPk(userId);
      await notificationCenterService.create(
        post.user_id,
        'like',
        '收到赞',
        `${liker?.nickname || '有人'} 赞了你的动态`,
        { postId: Number(postId) }
      );
    } catch (e) { /* 通知失败不影响点赞 */ }
  }
  
  return { isLiked: true };
};

const commentPost = async (userId, postId, content, replyId) => {
  const post = await Post.findByPk(postId);
  
  if (!post) {
    throw new Error('帖子不存在');
  }
  
  const comment = await PostComment.create({
    post_id: postId,
    user_id: userId,
    content,
    reply_id: replyId || 0,
    reply_user_id: replyId ? (await PostComment.findByPk(replyId))?.user_id : 0,
    create_time: getTimestamp()
  });
  
  await post.increment('comment_num');
  // U-12：评论通知作者；回复时额外通知被回复人
  try {
    const commenter = await User.findByPk(userId);
    const name = commenter?.nickname || '有人';
    if (Number(post.user_id) !== Number(userId)) {
      await notificationCenterService.create(
        post.user_id,
        'comment',
        '收到评论',
        `${name} 评论了你的动态：${String(content).slice(0, 50)}`,
        { postId: Number(postId), commentId: comment.id }
      );
    }
    if (comment.reply_user_id && Number(comment.reply_user_id) !== Number(userId)) {
      await notificationCenterService.create(
        comment.reply_user_id,
        'comment',
        '收到回复',
        `${name} 回复了你：${String(content).slice(0, 50)}`,
        { postId: Number(postId), commentId: comment.id }
      );
    }
  } catch (e) { /* 通知失败不影响评论 */ }
  
  return {
    commentId: comment.id
  };
};

const getComments = async (userId, postId, page, pageSize) => {
  const post = await Post.findByPk(postId);
  if (!post) throw new Error('帖子不存在');
  if (!(await canViewPost(post, userId))) throw new Error('无权查看该动态评论');

  const { offset, limit } = parseQuery({ page, pageSize });
  
  const { count, rows } = await PostComment.findAndCountAll({
    where: { post_id: postId },
    offset,
    limit,
    order: [['create_time', 'ASC']]
  });
  
  const comments = await Promise.all(rows.map(async (comment) => {
    const user = await User.findByPk(comment.user_id);
    let replyUser = null;
    
    if (comment.reply_user_id) {
      const reply = await User.findByPk(comment.reply_user_id);
      replyUser = {
        userId: reply?.id,
        nickname: reply?.nickname || ''
      };
    }
    
    return {
      commentId: comment.id,
      userId: comment.user_id,
      nickname: user?.nickname || '',
      avatar: user?.avatar || '',
      content: comment.content,
      replyId: comment.reply_id,
      replyUser,
      createTime: comment.create_time
    };
  }));
  
  return {
    total: count,
    list: comments
  };
};

// 广场标签：真实标签表为 xn_virtual_user_tag（与 /api/tag 标签库同源）。
// 只下发「热度 Top10」：热度 = 该标签下正常动态数（xn_post.status=1）。
// 无动态的标签不下发（点了也是空列表）；前端拿到空数组时会整体隐藏标签栏。
// 每项同时给 id/name 与前端历史字段 tagId/tagName。
const getTags = async () => {
  const tags = await VirtualUserTag.findAll({
    where: { status: 1 },
    order: [['sort_order', 'ASC'], ['id', 'ASC']],
    raw: true
  });
  if (!tags.length) return [];

  const counts = await Post.findAll({
    attributes: ['tag_id', [sequelize.fn('COUNT', sequelize.col('id')), 'cnt']],
    where: { status: 1, tag_id: { [Op.in]: tags.map(t => t.id) } },
    group: ['tag_id'],
    raw: true
  });
  const countMap = new Map(counts.map(c => [c.tag_id, Number(c.cnt)]));

  return tags
    .map(tag => ({
      id: tag.id,
      tagId: tag.id,
      name: tag.name,
      tagName: tag.name,
      icon: tag.icon || '',
      sortOrder: tag.sort_order,
      postCount: countMap.get(tag.id) || 0
    }))
    .filter(t => t.postCount > 0)
    .sort((a, b) => b.postCount - a.postCount || a.sortOrder - b.sortOrder || a.id - b.id)
    .slice(0, 10);
};

// 发布动态的「混合话题池」：全站用户资料里的交友口号/兴趣爱好/擅长游戏（按出现次数降序）
// + 平台标签库。广场筛选仍走 getTags（只下发有动态的标签），本接口只回答「发布时能选哪些话题」。
const TOPIC_POOL_PER_SOURCE = 10;
const TOPIC_POOL_TAG_LIMIT = 50;

const collectTopicNames = (counter, list) => {
  if (!Array.isArray(list)) return;
  for (const raw of list) {
    const name = normalizeTopicName(raw);
    if (name) counter.set(name, (counter.get(name) || 0) + 1);
  }
};

const rankTopicNames = (counter) => [...counter.entries()]
  .map(([name, count]) => ({ name, count }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  .slice(0, TOPIC_POOL_PER_SOURCE);

const getTopicTagPool = async () => {
  const tags = await VirtualUserTag.findAll({
    where: { status: 1 },
    order: [['sort_order', 'ASC'], ['id', 'ASC']],
    attributes: ['id', 'name'],
    raw: true,
    limit: TOPIC_POOL_TAG_LIMIT
  });
  const tagIdByName = new Map(tags.map((tag) => [tag.name, tag.id]));

  const prefRows = await UserPref.findAll({ attributes: ['data'], raw: true });
  const sloganCounter = new Map();
  const hobbyCounter = new Map();
  const gameCounter = new Map();
  for (const row of prefRows) {
    const extra = parsePrefData(row)[PROFILE_EXTRA_KEY];
    if (!extra || typeof extra !== 'object') continue;
    collectTopicNames(sloganCounter, extra.slogans);
    collectTopicNames(hobbyCounter, extra.hobbies);
    collectTopicNames(gameCounter, extra.games);
  }

  // 同名话题只出现一次：交友口号 > 兴趣爱好 > 擅长游戏 > 平台标签
  const seen = new Set();
  const pick = (list) => list
    .filter((item) => {
      if (seen.has(item.name)) return false;
      seen.add(item.name);
      return true;
    })
    .map((item) => ({ ...item, id: tagIdByName.get(item.name) || item.id || null }));

  return {
    slogans: pick(rankTopicNames(sloganCounter)),
    hobbies: pick(rankTopicNames(hobbyCounter)),
    games: pick(rankTopicNames(gameCounter)),
    tags: pick(tags.map((tag) => ({ name: tag.name, count: 0, id: tag.id })))
  };
};

// 删除动态：同时级联清理底层存储（COS/本地）与媒资登记，避免孤儿文件
const deletePost = async (userId, postId) => {
  const post = await Post.findOne({ where: { id: postId, user_id: userId } });

  if (!post) {
    throw new Error('动态不存在或无权删除');
  }

  try {
    await mediaAssetService.removeByBiz('circle', postId);
  } catch (e) {
    logger.error('[动态] 清理媒资失败:', e.message);
  }

  await post.destroy();
  return true;
};

module.exports = {
  createPost,
  repostPost,
  getPosts,
  searchPosts,
  getPostDetail,
  unlockPost,
  getMyPosts,
  deletePost,
  likePost,
  commentPost,
  getComments,
  getTags,
  getTopicTagPool
};
