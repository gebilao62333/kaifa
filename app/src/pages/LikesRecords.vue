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
          <text class="item-content">{{ item.content }}</text>
        </view>
      </view>

      <StateBlock v-else state="empty" empty-icon="heart-filled" empty-text="还没有人赞过你" fill />
    </view>
  </PageLayout>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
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

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadLikes = async () => {
  if (requesting.value) return
  requesting.value = true
  try {
    const res = await authService.getLikes()
    const rows = res?.data?.list || []
    likesList.value = rows.map(r => ({
      id: r.userId,
      nickName: r.nickname || '用户',
      avatar: r.avatar || DEFAULT_AVATAR,
      time: formatTime(r.time),
      content: '赞了你的动态'
    }))
    totalLikes.value = res?.data?.total ?? likesList.value.length
  } catch (e) {
    console.error('加载点赞记录失败:', e)
  } finally {
    requesting.value = false
  }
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
  padding: var(--space-sm) var(--page-gutter) 0;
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

.total {
  flex: none;
  font-size: var(--font-sm);
  font-weight: 600;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
</style>
