<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的关注" />
    </template>

    <view class="content">
      <StateBlock v-if="loading && follows.length === 0" state="loading" loading-text="加载关注列表..." />

      <template v-else>
        <view v-if="follows.length > 0" class="user-list">
          <UserCard
            v-for="user in follows"
            :key="user.id"
            :user="user"
            :action-text="unfollowingId === user.id ? '处理中' : '已关注'"
            action-tone="muted"
            :action-disabled="unfollowingId === user.id"
            @click="viewProfile"
            @action="unfollow"
          />
          <LoadMoreRow :state="loadState" @load-more="loadFollows(true)" />
        </view>

        <StateBlock
          v-else
          state="empty"
          empty-icon="users"
          empty-text="暂无关注"
          empty-hint="快去关注感兴趣的人吧"
        />
      </template>
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import UserCard from '../components/ui/UserCard.vue'
import LoadMoreRow from '../components/ui/LoadMoreRow.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import authService from '../services/authService'
import { DEFAULT_AVATAR } from '../common/constants'
import { toast } from '../composables/useToast'

const router = useRouter()

const PAGE_SIZE = 20

const follows = ref([])
const page = ref(1)
const total = ref(0)
const loading = ref(false)
// 静默刷新单独占位，既避免与「加载更多」争用 loading 展示，也保持并发锁
const refreshing = ref(false)
const hasMore = ref(false)
const unfollowingId = ref(null)

const loadState = computed(() => {
  if (loading.value || refreshing.value) return 'loading'
  return hasMore.value ? 'more' : 'done'
})

const mapUser = (item) => ({
  id: item.userId,
  name: item.nickname || '用户',
  avatar: item.avatar || DEFAULT_AVATAR
})

const loadFollows = async (append = false, silent = false) => {
  if (loading.value || refreshing.value) return
  if (silent) refreshing.value = true
  else loading.value = true
  try {
    const res = await authService.getFollows({ page: page.value, pageSize: PAGE_SIZE })
    const data = res.data || {}
    const rows = (data.list || []).map(mapUser)
    follows.value = append ? follows.value.concat(rows) : rows
    total.value = data.total || 0
    hasMore.value = follows.value.length < total.value
    if (rows.length) page.value += 1
  } catch (err) {
    if (!silent) toast.error(err.message || '加载关注列表失败')
  } finally {
    if (silent) refreshing.value = false
    else loading.value = false
  }
}

const unfollow = async (user) => {
  if (unfollowingId.value) return
  unfollowingId.value = user.id
  try {
    const res = await authService.unfollow(user.id)
    const isFollow = res?.data?.isFollow
    if (isFollow === false) {
      const index = follows.value.findIndex(u => u.id === user.id)
      if (index > -1) follows.value.splice(index, 1)
      total.value = Math.max(0, total.value - 1)
      toast.success('已取消关注')
    }
  } catch (err) {
    toast.error(err.message || '取消关注失败')
  } finally {
    unfollowingId.value = null
  }
}

const viewProfile = (user) => {
  router.push({ name: 'UserProfile', params: { id: user.id } })
}

// 返回本页时从第一页静默刷新，不闪 loading、不重复首载
const refreshOnShow = () => {
  page.value = 1
  loadFollows(false, true)
}

onMounted(() => {
  loadFollows()
})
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
.content {
  padding: var(--space-sm) 0 0;
}

.user-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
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
