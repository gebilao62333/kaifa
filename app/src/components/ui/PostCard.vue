<template>
  <!--
    广场动态卡片：头像/正文/转发/九图/互动栏一次封装，
    页面只负责数据与跳转，卡片内部结构不再散落在页面里。
  -->
  <view class="post-card" role="article" @click="emit('click', post)">
    <view class="post-header">
      <SafeImage
        :src="post.avatar || defaultAvatar"
        class="post-avatar"
        :fallback="post.nickName || '用户'"
        mode="aspectFill"
        lazy
      />
      <view class="post-user-info">
        <text class="post-nickname">{{ authorName }}</text>
        <text class="post-time">{{ timeText }}</text>
      </view>
      <text class="post-tag" v-if="post.tagName">{{ post.tagName }}</text>
    </view>

    <view class="post-content">{{ post.content }}</view>

    <!-- 转发展示 -->
    <view
      v-if="post.repostId && post.repostContent"
      class="repost-card"
      @click.stop="emit('click', { postId: post.repostId, id: post.repostId })"
    >
      <view class="repost-header">
        <AppIcon name="refresh" :size="14" class="repost-icon" />
        <text class="repost-nickname">{{ post.repostNickname || '原作者' }}</text>
      </view>
      <view class="repost-content">{{ post.repostContent }}</view>
    </view>

    <view class="post-images" v-if="imageList.length > 0">
      <SafeImage
        mode="aspectFill"
        v-for="(img, idx) in imageList.slice(0, 3)"
        :key="idx"
        :src="img"
        :fallback="authorName"
        class="post-image"
        :class="{ single: imageList.length === 1 }"
        lazy
      />
      <view class="image-more" v-if="imageList.length > 3">+{{ imageList.length - 3 }}</view>
    </view>

    <view class="post-actions">
      <view class="action-item" :class="{ active: post.isLiked }" role="button" @click.stop="emit('like', post)">
        <AppIcon :name="post.isLiked ? 'heart-filled' : 'heart'" :size="16" />
        <text>{{ post.likes || 0 }}</text>
      </view>
      <view class="action-item">
        <AppIcon name="message" :size="16" />
        <text>{{ post.comments || 0 }}</text>
      </view>
      <view class="action-item" role="button" @click.stop="emit('share', post)">
        <AppIcon name="share" :size="16" />
        <text>{{ post.shares || 0 }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import { genAvatar } from '@/utils/placeholder'
import { formatTimeAgo } from '@/common/time'

const props = defineProps({
  post: { type: Object, required: true }
})

const emit = defineEmits(['click', 'like', 'share'])

const defaultAvatar = genAvatar('default')

const authorName = computed(() => props.post.nickName || props.post.nickname || '用户')
const imageList = computed(() => (Array.isArray(props.post.images) ? props.post.images : []))
const timeText = computed(() =>
  formatTimeAgo(props.post.createTime || props.post.createdAt, { fallback: 'locale' })
)
</script>

<style scoped>
.post-card {
  background: var(--card-bg, #fff);
  padding: var(--space-xs);
  margin-bottom: var(--space-xs);
  cursor: pointer;
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
  transition: border-color var(--duration-base) var(--ease-standard);
}

@media (hover: hover) {
  .post-card:hover {
    border-color: var(--border-strong);
  }
}

.post-card:active {
  background: var(--surface-sunken, #fafafa);
}

.post-header {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.post-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  flex: none;
}

.post-user-info {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.post-nickname {
  /* 昵称字体优先取系统 UI 字体，中文与英文都用系统默认字形 */
  font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: var(--font-lg);
  font-weight: 400;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-time {
  font-size: var(--font-xs);
  color: var(--text-muted);
  margin-top: 2px;
}

.post-tag {
  flex: none;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}

.post-content {
  font-size: var(--font-base);
  line-height: 1.6;
  color: var(--text-primary);
  margin-bottom: var(--space-sm);
  display: -webkit-box;
  -webkit-line-clamp: 4;
  line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.post-images {
  position: relative;
  display: flex;
  gap: var(--space-2xs);
  margin-bottom: var(--space-sm);
  flex-wrap: wrap;
}

.post-image {
  width: calc(33.33% - 4px);
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: var(--radius-sm);
}

.post-image.single {
  width: 50%;
  max-width: 240px;
}

.image-more {
  position: absolute;
  bottom: 0;
  right: 0;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-sm);
  font-size: var(--font-xs);
}

.post-actions {
  display: flex;
  gap: var(--space-xl);
}

.action-item {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-sm);
  color: var(--text-muted);
  cursor: pointer;
  transition: color var(--duration-fast) var(--ease-standard);
  /* 命中区 ≥44×44：图标+数字本身只有 27×17，手指难点中。
     负外边距抵消内边距，视觉位置与外间距保持不变 */
  min-width: 44px;
  min-height: 44px;
  justify-content: center;
  padding: 8px 8px;
  margin: -12px -8px;
}

.action-item:active {
  opacity: 0.7;
}

.action-item.active {
  color: var(--color-danger);
}

/* 转发卡片 */
.repost-card {
  margin: var(--space-xs) 0 var(--space-sm);
  padding: var(--space-sm);
  background: var(--surface-sunken, #f8f9fa);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.repost-card:active {
  opacity: 0.7;
}

.repost-header {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  margin-bottom: var(--space-2xs);
}

.repost-icon,
.repost-nickname {
  color: var(--color-primary);
}

.repost-nickname {
  font-size: var(--font-xs);
  font-weight: 500;
}

.repost-content {
  font-size: var(--font-sm);
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* 移动端字号：昵称 12px、正文 10px（桌面端保持原口径） */
@media (max-width: 767px) {
  .post-nickname {
    font-size: 12px;
  }

  .post-content {
    font-size: 12px;
  }
}
</style>
