<template>
  <PageLayout>
    <template #nav>
      <NavBar :title="title" />
    </template>

    <HomeRecommend
      :companions="companions"
      :loading-more="loadingMore"
      :loading-companions="loadingCompanions"
      :error="loadError"
      @load-more="loadMore"
      @user-click="goUserProfile"
      @retry="reload"
    />
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRoute, useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '../components/AppIcon.vue'
import HomeRecommend from '../components/HomeRecommend.vue'
import homeService from '../services/homeService'

const route = useRoute()
const router = useRouter()

const type = computed(() => route.query.type === 'offline' ? 'offline' : 'online')

const title = computed(() => {
  if (type.value === 'offline') return '线下搭子'
  if (type.value === 'online') return '线上搭子'
  return '搭子'
})

const companions = ref([])
const currentPage = ref(1)
const hasMore = ref(true)
const loadingMore = ref(false)
const loadingCompanions = ref(true)
// 并发守卫：与 UI loading 解耦。silent 刷新不显示 loading，但仍需阻止并发请求
const requesting = ref(false)
const loadError = ref(false)

const pageSize = 10

const genAvatar = (name) => {
  const colors = ['#667eea', '#764ba2', '#f093fb', '#43e97b', '#fa709a']
  const color = colors[name.charCodeAt(0) % colors.length]
  const ch = (name || '?').charAt(0)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='80' height='80' fill='${color}'/><text x='50%' y='50%' dy='.35em' text-anchor='middle' fill='white' font-size='36' font-family='sans-serif'>${ch}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}



// silent：返回本页静默重拉第一页，保留旧列表直到新数据到达，避免整页 loading 闪烁
const load = async (reset = false, silent = false) => {
  if (requesting.value) return
  requesting.value = true
  if (reset) {
    currentPage.value = 1
    hasMore.value = true
    loadError.value = false
    if (!silent) {
      loadingCompanions.value = true
      companions.value = []
    }
  }

  if (!hasMore.value) {
    requesting.value = false
    return
  }

  try {
    // 运营推荐位：无 gameId 的分类浏览按 scene=offline/online 走管理端配置
    // （未配置时后端回落对应 serviceType 的默认搭子列表，configured=false 标记）
    const result = await homeService.getRecommendCompanions({
      serviceType: type.value,
      gameId: route.query.gameId,
      page: currentPage.value,
      pageSize,
      ...(route.query.gameId ? {} : { scene: type.value })
    })

    const isSuccess = result && (result.code === 200 || result.code === 0)
    if (!isSuccess) throw new Error(result && result.message ? result.message : '数据加载失败')

    const list = (result.data && (result.data.list || result.data)) || []

    if (list.length > 0) {
      companions.value = reset ? list : [...companions.value, ...list]
      currentPage.value++
      hasMore.value = list.length >= pageSize
    } else if (reset) {
      companions.value = []
      hasMore.value = false
    } else {
      hasMore.value = false
    }
  } catch (error) {
    console.error('加载搭子列表失败:', error)
    if (reset && !silent) {
      companions.value = []
      loadError.value = true
    }
    // 静默刷新失败时保留原分页状态，避免返回后「加载更多」被误关
    if (!silent) hasMore.value = false
  } finally {
    requesting.value = false
    loadingCompanions.value = false
    loadingMore.value = false
  }
}

const loadMore = () => {
  if (loadingMore.value || !hasMore.value) return
  loadingMore.value = true
  load(false)
}

const reload = () => load(true)

const goUserProfile = (userId) => {
  if (userId) router.push(`/user/${userId}`)
}



// 从用户主页/筛选页返回时刷新第一页推荐数据（接单状态、价格可能已变）
const refreshOnShow = () => {
  load(true, true)
}

// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})

onMounted(() => {
  load(true)
})
</script>

<style scoped>
/* 导航结构由 NavBar 提供，本页无需额外导航样式 */
</style>
