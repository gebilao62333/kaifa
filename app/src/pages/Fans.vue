<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的粉丝">
        <template #right>
          <text class="count">{{ total }}人</text>
        </template>
      </NavBar>
    </template>

    <view class="content">
      <StateBlock v-if="loading && fans.length === 0" state="loading" loading-text="加载粉丝列表..." />

      <template v-else>
        <view v-if="fans.length > 0" class="user-list">
          <UserCard
            v-for="user in fans"
            :key="user.id"
            :user="user"
            :action-text="user.isFollow ? '已关注' : '+ 关注'"
            :action-tone="user.isFollow ? 'muted' : 'primary'"
            :action-disabled="busyId === user.id"
            @click="viewProfile"
            @action="toggleFollow"
          />
          <LoadMoreRow :state="loadState" @load-more="loadFans(true)" />
        </view>

        <StateBlock
          v-else
          state="empty"
          empty-icon="users"
          empty-text="暂无粉丝"
          empty-hint="努力提升自己，粉丝会越来越多哦"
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

const fans = ref([])
const page = ref(1)
const total = ref(0)
const loading = ref(false)
// 静默刷新单独占位，既避免与「加载更多」争用 loading 展示，也保持并发锁
const refreshing = ref(false)
const hasMore = ref(false)
const busyId = ref(null)

const loadState = computed(() => {
  if (loading.value || refreshing.value) return 'loading'
  return hasMore.value ? 'more' : 'done'
})

const mapUser = (item) => ({
  id: item.userId,
  name: item.nickname || '用户',
  avatar: item.avatar || DEFAULT_AVATAR,
  isFollow: !!item.isFollow
})

const loadFans = async (append = false, silent = false) => {
  if (loading.value || refreshing.value) return
  if (silent) refreshing.value = true
  else loading.value = true
  try {
    const res = await authService.getFans({ page: page.value, pageSize: PAGE_SIZE })
    const data = res.data || {}
    const rows = (data.list || []).map(mapUser)
    fans.value = append ? fans.value.concat(rows) : rows
    total.value = data.total || 0
    hasMore.value = fans.value.length < total.value
    if (rows.length) page.value += 1
  } catch (err) {
    if (!silent) toast.error(err.message || '加载粉丝列表失败')
  } finally {
    if (silent) refreshing.value = false
    else loading.value = false
  }
}

const toggleFollow = async (user) => {
  if (busyId.value) return
  busyId.value = user.id
  try {
    const res = user.isFollow
      ? await authService.unfollow(user.id)
      : await authService.follow(user.id)
    const isFollow = res?.data?.isFollow
    if (typeof isFollow === 'boolean') {
      user.isFollow = isFollow
      toast.success(isFollow ? '已关注' : '已取消关注')
    }
  } catch (err) {
    toast.error(err.message || '操作失败')
  } finally {
    busyId.value = null
  }
}

const viewProfile = (user) => {
  router.push({ name: 'UserProfile', params: { id: user.id } })
}

// 返回本页时从第一页静默刷新，不闪 loading、不重复首载
const refreshOnShow = () => {
  page.value = 1
  loadFans(false, true)
}

onMounted(() => {
  loadFans()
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

.count {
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
