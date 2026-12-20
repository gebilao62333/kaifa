<template>
  <PageLayout>
    <template #nav>
      <NavBar title="获赞记录">
        <template #right>
          <text class="total">总计 {{ totalLikes }}</text>
        </template>
      </NavBar>
    </template>

    <view class="content">
      <StateBlock v-if="requesting && likesList.length === 0" state="loading" loading-text="加载获赞记录..." />

      <view v-else-if="likesList.length > 0" class="likes-list">
        <view class="like-item" v-for="(item, idx) in likesList" :key="idx" role="button" @click="viewProfile(item)">
          <SafeImage
            mode="aspectFill"
            :src="item.avatar"
            :fallback="item.nickName || '用户'"
            class="item-avatar"
            lazy
          />
          <view class="item-info">
            <text class="item-name">{{ item.nickName }}</text>
            <text class="item-time">{{ item.time }}</text>
          </view>
          <!-- C-11：获赞人可直接关注（此前只能点头像进主页） -->
          <text class="item-tag" v-if="item.isFollowed">已关注</text>
          <text class="item-tag follow" v-else role="button" @click.stop="followUser(item)">+ 关注</text>
          <text class="item-content">{{ item.content }}</text>
        </view>
        <view v-if="hasMore" class="load-more" role="button" @click="loadMore">
          <text>{{ requesting ? '加载中...' : '加载更多' }}</text>
        </view>
      </view>

      <StateBlock v-else state="empty" empty-icon="heart-filled" empty-text="还没有人赞过你" fill />
    </view>
  </PageLayout>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { onShow, onReachBottom } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import SafeImage from '../components/SafeImage.vue'
import authService from '../services/authService'
import { DEFAULT_AVATAR } from '../common/constants'

const router = useRouter()

const totalLikes = ref(0)
const likesList = ref([])
// 并发守卫：阻止 onMounted 首载与 onShow 静默刷新同时发起
const requesting = ref(false)
// C-11：分页游标与「是否还有下一页」
const PAGE_SIZE = 20
const page = ref(1)
const hasMore = ref(true)

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadLikes = async (reset = true) => {
  if (requesting.value) return
  if (!reset && !hasMore.value) return
  requesting.value = true
  if (reset) page.value = 1
  try {
    const res = await authService.getLikes({ page: page.value, pageSize: PAGE_SIZE })
    const rows = res?.data?.list || []
    const mapped = rows.map(r => ({
      id: r.userId,
      nickName: r.nickname || '用户',
      avatar: r.avatar || DEFAULT_AVATAR,
      time: formatTime(r.time),
      isFollowed: !!r.isFollowed,
      content: '赞了你的动态'
    }))
    likesList.value = reset ? mapped : likesList.value.concat(mapped)
    totalLikes.value = res?.data?.total ?? likesList.value.length
    hasMore.value = !!res?.data?.hasMore
    page.value += 1
  } catch (e) {
    console.error('加载点赞记录失败:', e)
  } finally {
    requesting.value = false
  }
}

// 触底加载下一页
const loadMore = () => {
  if (requesting.value || !hasMore.value) return
  loadLikes(false)
}
onReachBottom(loadMore)

const followUser = async (item) => {
  if (!item?.id || item.isFollowed) return
  try {
    await authService.follow(item.id)
    item.isFollowed = true
  } catch (e) { /* 忽略失败 */ }
}

// 返回点赞记录页时静默刷新，不重复首载
const refreshOnShow = () => {
  loadLikes()
}

onMounted(loadLikes)
// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})

const viewProfile = (user) => {
  if (!user?.id) return
  router.push({ name: 'UserProfile', params: { id: user.id } })
}
</script>

<style scoped>
.content {
  padding: var(--space-sm) 0 0;
}

.likes-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.like-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-md);
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  cursor: pointer;
}

.item-avatar {
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 50%;
  object-fit: cover;
}

.item-info {
  flex: 1;
  min-width: 0;
}

.item-name {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  display: block;
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-time {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.item-content {
  flex: none;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  text-align: right;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* C-11：关注胶囊（与访客记录页一致，热区 44px） */
.item-tag {
  flex: none;
  font-size: var(--font-xs);
  padding: 6px var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.item-tag.follow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 var(--space-md);
  background: var(--gradient-primary);
  color: #fff;
  font-weight: 500;
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  touch-action: manipulation;
}

.item-tag.follow:active {
  opacity: 0.7;
}

.load-more {
  padding: var(--space-md) 0;
  text-align: center;
  font-size: var(--font-sm);
  color: var(--text-muted);
  cursor: pointer;
}

.total {
  flex: none;
  font-size: var(--font-sm);
  font-weight: 600;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>
