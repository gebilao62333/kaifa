<template>
  <PageLayout>
    <template #nav>
      <NavBar title="动态详情">
        <template #right>
          <text class="more-btn" role="button" @click="showReport = true">•••</text>
        </template>
      </NavBar>
    </template>
    
    <view class="post-content" v-if="!loading">
      <view class="locked-view" v-if="postData.locked">
        <AppIcon name="lock" :size="56" class="lock-icon" />
        <view class="lock-title">该动态为私密内容</view>
        <view class="lock-desc" v-if="postData.privateType === 2">
          解锁需 {{ postData.privatePrice }} 金币
        </view>
        <view class="lock-desc" v-else-if="postData.privateType === 1">
          输入密码即可查看
        </view>
        <view class="lock-desc" v-else-if="postData.privateType === 3">
          仅关注该作者的人可以查看
        </view>
        <view class="lock-desc" v-else>
          该动态仅作者本人可见
        </view>
        <input 
          class="lock-input" 
          v-if="postData.privateType === 1 || postData.privateType === 2" 
          v-model="unlockPassword"
          type="password" 
          placeholder="请输入解锁密码"
          @keyup.enter="handleUnlock"
        />
        <button
          class="unlock-btn"
          v-if="postData.privateType === 1 || postData.privateType === 2"
          :disabled="unlocking"
          @click="handleUnlock"
        >
          {{ unlocking ? '解锁中...' : (postData.privateType === 2 ? '支付解锁' : '立即解锁') }}
        </button>
      </view>

      <template v-else>
      <view class="user-info" @click="goUserProfile">
        <SafeImage mode="aspectFill" class="avatar" :src="postData.avatar" :fallback="postData.nickname || '用户'" />
        <view class="info">
          <view class="nickname">{{ postData.nickname }}</view>
          <view class="time">{{ formatTime(postData.createTime) }}</view>
        </view>
        <text class="follow-btn" v-if="postData.isFollow">已关注</text>
        <text class="follow-btn not-follow" v-else @click="follow">+ 关注</text>
      </view>
      
      <view class="content-text">{{ postData.content }}</view>
      
      <view class="images-grid" v-if="postData.images && postData.images.length">
        <SafeImage mode="aspectFill" 
          class="image" 
          v-for="(img, index) in postData.images" 
          :key="index" 
          :src="img" 
          :fallback="postData.nickname || '动态'"
          lazy
          @click="previewImage(img)"
        />
      </view>
      
      <view class="post-tag" v-if="postData.tagName">#{{ postData.tagName }}</view>
      
      <view class="action-bar">
        <view class="action-item" @click="toggleLike">
          <AppIcon :name="postData.isLiked ? 'heart-filled' : 'heart'" :size="20" class="icon" :style="postData.isLiked ? 'color:#ef4444' : ''" />
          <text class="count">{{ postData.likes || 0 }}</text>
        </view>
        <view class="action-item">
          <AppIcon name="message" :size="20" class="icon" />
          <text class="count">{{ postData.comments || 0 }}</text>
        </view>
        <view class="action-item" @click="openSharePopup">
          <AppIcon name="share" :size="20" class="icon" />
          <text class="text">分享</text>
        </view>
      </view>
      </template>
    </view>
    
    <StateBlock v-else state="loading" loading-text="加载中..." />
    
    <view class="comments-section">
      <view class="section-header">
        <text class="title">评论 ({{ commentTotal }})</text>
      </view>
      
      <view class="comment-list">
        <view class="comment-item" v-for="comment in commentList" :key="comment.commentId">
          <SafeImage mode="aspectFill" class="comment-avatar" :src="comment.avatar" :fallback="comment.nickname || '用户'" lazy />
          <view class="comment-content">
            <view class="comment-user">
              <text class="comment-nickname">{{ comment.nickname }}</text>
              <text class="reply-target" v-if="comment.replyUser">回复 @{{ comment.replyUser.nickname }}</text>
              <text class="comment-time">{{ formatTime(comment.createTime) }}</text>
            </view>
            <view class="comment-text">{{ comment.content }}</view>
            <view class="comment-actions">
              <text class="comment-reply" @click="replyTo(comment)">回复</text>
            </view>
          </view>
        </view>
      </view>
    </view>
    
    <view class="bottom-bar">
      <view class="input-wrapper">
        <input 
          class="input" 
          :placeholder="'评论...'" 
          v-model="commentText"
          @keyup.enter="sendComment"
        />
        <view class="tools">
          <AppIcon name="smile" :size="20" class="tool" />
          <AppIcon name="camera" :size="20" class="tool" />
          <text class="send-btn" @click="sendComment">发送</text>
        </view>
      </view>
    </view>

    <SharePopup
      :visible="shareVisible"
      :postId="postId"
      :postNickname="postData.nickname || ''"
      :postContent="postData.content || ''"
      :postShareUrl="shareUrl"
      @close="shareVisible = false"
      @shared="onShared"
      @reposted="onReposted"
    />

    <ReportModal
      :visible="showReport"
      :target-type="2"
      :target-id="postId"
      @close="showReport = false"
      @submitted="onReported"
    />
  </PageLayout>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter, useRoute } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import SharePopup from '../components/SharePopup.vue'
import ReportModal from '../components/report-modal/report-modal.vue'
import circleService from '../services/circleService'
import authService from '../services/authService'
import { toast } from '../composables/useToast'
import { isApp } from '../common/platform'
import { formatTimeAgo } from '../common/time'

const router = useRouter()
const route = useRoute()

const loading = ref(true)
const postId = ref(null)
const postData = ref({})
const commentList = ref([])
const commentTotal = ref(0)
const commentText = ref('')
const replyToId = ref(null)
const unlockPassword = ref('')
const unlocking = ref(false)
const showReport = ref(false)

const onReported = () => {
  showReport.value = false
  toast.success('举报已提交，我们会尽快处理')
}

const formatTime = (timestamp) => formatTimeAgo(timestamp, { fallback: 'slash' })

const loadPostDetail = async (silent = false) => {
  try {
    // silent=true：onShow 静默刷新，不闪整页 loading
    if (!silent) loading.value = true
    const res = await circleService.getPostDetail(postId.value)
    const payload0 = res && res.data !== undefined ? res.data : res
    postData.value = (payload0 && typeof payload0 === 'object') ? payload0 : {}
  } catch (err) {
    console.error('加载帖子详情失败:', err)
    if (!silent) toast.error('加载帖子详情失败')
  } finally {
    if (!silent) loading.value = false
  }
}

const loadComments = async () => {
  try {
    const res = await circleService.getComments(postId.value)
    const payload1 = res && res.data !== undefined ? res.data : res
    const list1 = Array.isArray(payload1) ? payload1 : (payload1 && Array.isArray(payload1.list) ? payload1.list : [])
    commentList.value = list1.filter(Boolean)
    // 历史问题：模板读 commentTotal 但这里从未赋值，导致「评论 (0)」恒为 0。
    // 后端 comments 接口返回 { total, list }，优先用服务端 total，缺失时回退实际条数。
    const serverTotal = Number(payload1 && payload1.total)
    commentTotal.value = Number.isFinite(serverTotal) && serverTotal >= 0 ? serverTotal : commentList.value.length
  } catch (err) {
    console.error('加载评论失败:', err)
  }
}

const handleUnlock = async () => {
  try {
    if (postData.value.privateType !== 2 && !unlockPassword.value.trim()) {
      toast.error('请输入解锁密码')
      return
    }
    unlocking.value = true
    await circleService.unlockPost(postId.value, unlockPassword.value.trim())
    toast.success('解锁成功')
    unlockPassword.value = ''
    await loadPostDetail()
    await loadComments()
  } catch (err) {
    toast.error(err.message || '解锁失败，请稍后重试')
  } finally {
    unlocking.value = false
  }
}

const goUserProfile = () => {
  if (postData.value.userId) {
    router.push({ name: 'UserProfile', params: { id: postData.value.userId } })
  }
}

const follow = async () => {
  const uid = Number(postData.value.userId)
  if (!uid) return
  try {
    await authService.follow(uid)
    postData.value.isFollow = true
  } catch (e) {
    toast.error(e.message || '关注失败')
  }
}

const toggleLike = async () => {
  try {
    if (postData.value.isLiked) {
      await circleService.unlikePost(postId.value)
      postData.value.isLiked = false
      postData.value.likes = Math.max(0, (postData.value.likes || 0) - 1)
    } else {
      await circleService.likePost(postId.value)
      postData.value.isLiked = true
      postData.value.likes = (postData.value.likes || 0) + 1
    }
  } catch (err) {
    toast.error('操作失败，请稍后重试')
  }
}

// 分享弹窗状态
const shareVisible = ref(false)
// App 端没有 window.location：详情链接用构建时注入的站点域名（VITE_API_ORIGIN，见 common/config.js）
const siteOrigin = isApp ? String(import.meta.env.VITE_API_ORIGIN || '').replace(/\/+$/, '') : ''
const shareUrl = isApp ? `${siteOrigin}/post-detail/${Number(route.params && route.params.id) || ''}` : window.location.href

const openSharePopup = () => {
  shareVisible.value = true
}

const onShared = () => {
  postData.value.shares = (postData.value.shares || 0) + 1
  toast.success('分享成功')
}

const onReposted = () => {
  postData.value.shares = (postData.value.shares || 0) + 1
  toast.success('转发成功，已发布到你的动态')
}

const previewImage = (img) => {
  // App 端没有 window.open：用 uni.previewImage 打开原生大图预览
  if (isApp) {
    if (typeof uni === 'undefined' || typeof uni.previewImage !== 'function') return
    const images = Array.isArray(postData.value.images) && postData.value.images.length ? postData.value.images : [img]
    uni.previewImage({ urls: images, current: img })
    return
  }
  // 审计低危项：新窗口打开外部图片必须带 noopener/noreferrer，否则被打开页面
  // 可通过 window.opener 反向操纵本页（tabnabbing）。
  window.open(img, '_blank', 'noopener,noreferrer')
}

const replyTo = (comment) => {
  replyToId.value = comment.commentId
  commentText.value = `回复 ${comment.nickname}：`
}

const sendComment = async () => {
  // 空内容点发送此前直接静默 return：用户分不清是没点上还是没输入
  if (!commentText.value.trim()) {
    toast.warning('请输入评论内容')
    return
  }

  const content = commentText.value.replace(/^回复\s*\S+[：:]\s*/, '')
  if (!content.trim()) {
    toast.warning('请输入评论内容')
    return
  }

  try {
    await circleService.commentPost(postId.value, content, replyToId.value)
    toast.success('评论成功')
    commentText.value = ''
    replyToId.value = null
    await loadComments()
    if (postData.value.comments !== undefined) {
      postData.value.comments++
    }
  } catch (err) {
    toast.error('评论失败，请稍后重试')
  }
}

onMounted(() => {
  postId.value = Number(route.params && route.params.id)
  if (postId.value) {
    loadPostDetail()
    loadComments()
  } else {
    toast.error('帖子不存在')
    router.back()
  }
})

// 首次 onShow 跳过（onMounted 已首载）；从评论/举报等返回时静默刷新详情与评论
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  if (!postId.value) return
  loadPostDetail(true)
  loadComments()
})
</script>

<style scoped>
/* 导航结构由 NavBar 提供，这里只保留右上角「更多」的样式 */
.more-btn {
  flex: none;
  font-size: var(--font-xl);
  line-height: 1;
  color: var(--color-primary);
  cursor: pointer;
}

.locked-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48px 24px;
  text-align: center;
}

.lock-icon {
  margin-bottom: 16px;
  color: var(--text-muted);
}

.lock-title {
  font-size: var(--font-xl);
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.lock-desc {
  font-size: 14px;
  color: var(--text-muted);
  margin-bottom: 20px;
}

.lock-input {
  width: 100%;
  max-width: 260px;
  padding: 10px 14px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: var(--font-base);
  outline: none;
  margin-bottom: 20px;
  box-sizing: border-box;
}

.lock-input:focus {
  border-color: var(--color-primary);
}

.unlock-btn {
  width: 100%;
  max-width: 260px;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，高度（内边距）与字号按 80% */
  padding: calc(11px * var(--ui-scale)) 0;
  border: none;
  border-radius: 22px;
  background: var(--gradient-primary);
  color: white;
  font-size: calc(var(--font-base) * var(--ui-scale));
  font-weight: 500;
  cursor: pointer;
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.unlock-btn:disabled,
.unlock-btn[disabled="true"] {
  opacity: 0.5;
}

.post-content {
  background: var(--card-bg, #fff);
  margin: 12px 0 0;
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
}

.user-info {
  display: flex;
  align-items: center;
  margin-bottom: 16px;
}

.avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  object-fit: cover;
  margin-right: 12px;
}

.info {
  flex: 1;
}

.nickname {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 4px;
}

.time {
  font-size: 12px;
  color: var(--text-muted);
}

.follow-btn {
  background: var(--color-primary);
  color: white;
  padding: 6px 14px;
  border-radius: 16px;
  font-size: 13px;
}

.follow-btn.not-follow {
  background: var(--gradient-primary);
}

.content-text {
  font-size: var(--font-base);
  color: var(--text-primary);
  line-height: 1.6;
  margin-bottom: 16px;
}

.images-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 16px;
}

.image {
  width: 100%;
  height: 100px;
  border-radius: 8px;
  object-fit: cover;
  cursor: pointer;
}

.post-tag {
  color: var(--color-primary);
  font-size: 14px;
  margin-bottom: 16px;
}

.action-bar {
  display: flex;
  justify-content: space-around;
  padding: 16px 0;
  border-top: 1px solid var(--divider);
  margin-top: 16px;
}

.action-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
}

.reply-target {
  font-size: 12px;
  color: #667eea;
  margin-left: 6px;
}

.comments-section {
  background: var(--card-bg, #fff);
  margin: 12px 0 0;
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
}

.section-header {
  margin-bottom: 20px;
}

.title {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.comment-item {
  display: flex;
  gap: 12px;
}

.comment-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.comment-content {
  flex: 1;
}

.comment-user {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;
}

.comment-nickname {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary);
}

.comment-time {
  font-size: 12px;
  color: var(--text-muted);
}

.comment-text {
  font-size: 14px;
  color: var(--text-secondary, #444444);
  line-height: 1.5;
  margin-bottom: 8px;
}

.comment-actions {
  display: flex;
  gap: 16px;
  color: var(--text-muted);
  font-size: 13px;
}

.comment-reply {
  cursor: pointer;
}





.bottom-bar {
  position: sticky;
  bottom: 0;
  background: var(--surface, #fff);
  padding: 10px 16px;
  border-top: 1px solid var(--divider);
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
}

.input-wrapper {
  display: flex;
  align-items: center;
  background: var(--surface-sunken, #f2f3f7);
  border-radius: 20px;
  padding: 8px 12px;
}

.input {
  flex: 1;
  border: none;
  background: transparent;
  font-size: 14px;
  outline: none;
  padding: 4px 0;
}

.tools {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: 8px;
}

.tool {
  cursor: pointer;
}

.send-btn {
  background: var(--gradient-primary);
  color: white;
  padding: 6px 16px;
  border-radius: 16px;
  font-size: 14px;
  cursor: pointer;
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--text-muted);
  font-size: 14px;
}

.loading-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid var(--divider);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin-bottom: 12px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
/* 移动端动态正文统一 12px（桌面端沿用 14px） */
@media (max-width: 767px) {
  .content-text {
    font-size: var(--font-xs);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .post-content,
  .comments-section {
    margin: 12px 0 0;
  }
}
/* #endif */
</style>
