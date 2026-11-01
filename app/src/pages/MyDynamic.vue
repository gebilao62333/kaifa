<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的动态" />
    </template>

    <view class="content">
      <!-- 分段控件：全部/已发布/审核中/未通过，带各自数量 -->
      <view class="posts-tabs" role="tablist">
        <view
          v-for="tab in tabs"
          :key="tab.id"
          class="tab-item"
          :class="{ active: activeTab === tab.id }"
          role="tab"
          :aria-selected="activeTab === tab.id ? 'true' : 'false'"
          @click="activeTab = tab.id"
        >
          <text>{{ tab.name }}</text>
          <text class="tab-count">{{ tab.count }}</text>
        </view>
      </view>

      <StateBlock v-if="requesting && filteredPosts.length === 0" state="loading" loading-text="加载动态…" />

      <view v-else-if="filteredPosts.length > 0" class="posts-list">
        <view class="post-card" v-for="post in filteredPosts" :key="post.id" role="button" @click="goDetail(post.id)">
          <view class="post-header">
            <SafeImage mode="aspectFill" :src="userInfo.avatar" :fallback="userInfo.nickName || '用户'" class="post-avatar" />
            <view class="post-user">
              <text class="post-nickname">{{ userInfo.nickName }}</text>
              <text class="post-time">{{ post.createTime }}</text>
            </view>
            <text class="post-status" :class="`status-${post.status}`">{{ getStatusText(post.status) }}</text>
          </view>

          <view class="post-body">
            <view class="post-content">{{ post.content }}</view>
            <view class="post-images" v-if="post.images.length > 0">
              <SafeImage
                mode="aspectFill"
                v-for="(img, idx) in post.images.slice(0, 3)"
                :key="idx"
                :src="img"
                :fallback="userInfo.nickName || '动态'"
                class="post-img"
                :class="{ single: post.images.length === 1 }"
                lazy
              />
            </view>
          </view>

          <view class="post-footer">
            <text class="footer-item">
              <AppIcon name="heart-filled" :size="14" class="icon-like" />
              <text>{{ post.likeCount }}</text>
            </text>
            <text class="footer-item">
              <AppIcon name="message" :size="14" />
              <text>{{ post.commentCount }}</text>
            </text>
            <text class="footer-item">
              <AppIcon name="refresh" :size="14" />
              <text>{{ post.shareCount }}</text>
            </text>
            <text class="action-btn" role="button" @click.stop="deletePost(post)">
              <AppIcon name="trash" :size="14" />
              <text>删除</text>
            </text>
          </view>
        </view>
      </view>

      <StateBlock
        v-else
        state="empty"
        empty-icon="file-text"
        :empty-text="emptyText"
        action-text="发第一条动态"
        @action="goPublish"
      />
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '../components/SafeImage.vue'
import circleService from '../services/circleService'
import { toast } from '../composables/useToast'
import { useUserStore } from '../store/user-info'
import { DEFAULT_AVATAR } from '@/common/constants'
import { isApp } from '../common/platform'

const router = useRouter()
const userStore = useUserStore()

const activeTab = ref('all')

const userInfo = computed(() => ({
  nickName: userStore.profile?.nickName || userStore.profile?.nickname || '我',
  avatar: userStore.profile?.avatar || DEFAULT_AVATAR
}))

const tabs = ref([
  { id: 'all', name: '全部', count: 0 },
  { id: 'published', name: '已发布', count: 0 },
  { id: 'review', name: '审核中', count: 0 },
  { id: 'rejected', name: '未通过', count: 0 }
])

const allPosts = ref([])
// 并发守卫：阻止 onMounted 首载与 onShow 静默刷新同时发起
const requesting = ref(false)

const filteredPosts = computed(() => {
  if (activeTab.value === 'all') return allPosts.value
  return allPosts.value.filter(p => p.status === activeTab.value)
})

const emptyText = computed(() => {
  const map = { all: '还没有发过动态', published: '还没有已发布的动态', review: '没有审核中的动态', rejected: '没有未通过的动态' }
  return map[activeTab.value] || ''
})

const getStatusText = (status) => {
  const map = { published: '已发布', review: '审核中', rejected: '未通过' }
  return map[status] || ''
}

const goPublish = () => {
  router.push('/publish-post')
}

const goDetail = (id) => {
  router.push(`/post-detail/${id}`)
}

// App 原生端没有可靠的 window.confirm：统一用 uni.showModal 二次确认；H5 保持 confirm 原逻辑
const confirmAction = (message) => new Promise((resolve) => {
  if (isApp) {
    if (typeof uni !== 'undefined' && typeof uni.showModal === 'function') {
      uni.showModal({
        title: '提示',
        content: message,
        success: (res) => resolve(!!res.confirm),
        fail: () => resolve(false)
      })
    } else {
      // 原生端拿不到 uni.showModal 时按「取消」处理，避免无法确认就执行破坏性操作
      resolve(false)
    }
    return
  }
  resolve(confirm(message))
})

const deletePost = async (post) => {
  if (!(await confirmAction('确定要删除这条动态吗？相关图片和视频也会一并删除。'))) return
  try {
    await circleService.deletePost(post.id)
    const idx = allPosts.value.findIndex(p => p.id === post.id)
    if (idx > -1) {
      allPosts.value.splice(idx, 1)
      updateTabCounts()
    }
    toast.success('删除成功')
  } catch (error) {
    toast.error(error.message || '删除失败，请稍后重试')
  }
}

const updateTabCounts = () => {
  tabs.value[0].count = allPosts.value.length
  tabs.value[1].count = allPosts.value.filter(p => p.status === 'published').length
  tabs.value[2].count = allPosts.value.filter(p => p.status === 'review').length
  tabs.value[3].count = allPosts.value.filter(p => p.status === 'rejected').length
}

const mapPost = (p) => ({
  id: p.postId || p.id,
  content: p.content || '',
  images: Array.isArray(p.images) ? p.images : (p.images ? String(p.images).split(',').filter(Boolean) : []),
  createTime: p.createTime || p.create_time || '',
  likeCount: p.likeCount ?? p.likes ?? 0,
  commentCount: p.commentCount ?? p.comments ?? 0,
  shareCount: p.shareCount ?? p.share_num ?? 0,
  status: typeof p.status === 'string' ? p.status : (Number(p.status) === 2 ? 'rejected' : (Number(p.status) === 0 ? 'review' : 'published'))
})

const loadPosts = async (silent = false) => {
  if (requesting.value) return
  requesting.value = true
  try {
    const res = await circleService.getMyPosts({ page: 1, pageSize: 50 })
    const rows = res?.data?.list || []
    allPosts.value = rows.map(mapPost)
  } catch (e) {
    // 接口失败展示空态，不再回退内置示例数据；静默刷新失败则保留旧列表且不弹 toast
    if (!silent) {
      allPosts.value = []
      toast.error('加载动态失败，请稍后重试')
    }
  } finally {
    requesting.value = false
    updateTabCounts()
  }
}

// 返回我的动态时静默刷新（发布/删除后状态可能变化）
const refreshOnShow = () => {
  loadPosts(true)
}

onMounted(loadPosts)
updateTabCounts()
// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})
</script>

<style scoped>
/* 我的动态页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--page-gutter) 0;
}

/* 分段控件：与消息页一致，选中态用白卡 + 主色文字 */
.posts-tabs {
  display: flex;
  /* 固定 50px 高，Tab 38px 在容器内垂直居中 */
  align-items: center;
  height: 50px;
  gap: var(--space-2xs);
  padding: var(--space-2xs);
  background: var(--surface-sunken, #f2f3f7);
  border-radius: var(--radius-md);
}

.tab-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  /* 分段 Tab 热区 38px */
  height: 38px;
  border-radius: var(--radius-sm);
  font-size: var(--font-sm);
  color: var(--text-secondary);
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard),
    box-shadow var(--duration-base) var(--ease-standard);
}

.tab-item.active {
  background: var(--surface, #fff);
  color: var(--color-primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.tab-count {
  font-size: var(--font-xs);
  opacity: 0.75;
}

.posts-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.post-card {
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  padding: var(--space-md);
  border: 1px solid var(--border);
  cursor: pointer;
}

@media (hover: hover) {
  .post-card:hover {
    border-color: var(--border-strong);
  }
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
  flex: none;
  border-radius: 50%;
  object-fit: cover;
}

.post-user {
  flex: 1;
  min-width: 0;
}

.post-nickname {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  display: block;
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.post-time {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.post-status {
  flex: none;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
}

.post-status.status-published {
  color: var(--color-success);
  background: var(--color-success-soft);
}

.post-status.status-review {
  color: var(--color-warning);
  background: var(--color-warning-soft);
}

.post-status.status-rejected {
  color: var(--color-danger);
  background: var(--color-danger-soft);
}

.post-content {
  font-size: var(--font-base);
  color: var(--text-primary);
  line-height: 1.6;
  margin-bottom: var(--space-sm);
  word-break: break-all;
}

.post-images {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2xs);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.post-img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}

.post-img.single {
  aspect-ratio: 16 / 9;
  max-height: 200px;
}

.post-footer {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding-top: var(--space-sm);
  border-top: 1px solid var(--divider);
}

.footer-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.icon-like {
  color: var(--color-danger);
}

.action-btn {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-sm);
  color: var(--color-danger);
  cursor: pointer;
  /* 命中区 44×44；负外侧边距保证右对齐位置不变 */
  min-width: 44px;
  min-height: 44px;
  justify-content: flex-end;
  padding: 0 4px;
  margin: -14px -4px -14px auto;
  touch-action: manipulation;
}

.action-btn:active {
  opacity: 0.7;
}

/* 移动端动态正文统一 12px（桌面端沿用 14px） */
@media (max-width: 767px) {
  .post-content {
    font-size: var(--font-xs);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
</style>
