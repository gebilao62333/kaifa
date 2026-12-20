<template>
  <!--
    猜你喜欢：与「热门推荐」共用搭子卡片与三态块，但自带数据请求、零耦合
    （不接收 props、不向父页面发事件），改标题/换数据源只动本文件。
    数据源：管理端「推荐管理-手动推荐」（scene=recommend，按配置顺序从第 1 页起）；
    后端 configured=false（未配置）时回落旧逻辑——默认搭子列表第 2 页起，避免与热门推荐重复。
  -->
  <SectionPanel
    title="猜你喜欢"
    :more-text="moreText"
    :more-disabled="loading || loadingMore || !hasMore"
    @more="loadMore"
  >
    <SkeletonBlock v-if="loading" :count="3" :columns="3" :height="196" />

    <template v-else>
      <view v-if="list.length > 0" class="companion-grid">
        <CompanionCard
          v-for="(item, index) in list"
          :key="item.userId || index"
          :item="item"
          @click="goProfile"
        />
      </view>

      <StateBlock
        v-else-if="error"
        state="error"
        error-text="推荐加载失败"
        @retry="reload"
      />
      <StateBlock v-else state="empty" empty-text="暂无推荐" empty-icon="users" />
    </template>
  </SectionPanel>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from '@/common/route'
import SectionPanel from './ui/SectionPanel.vue'
import SkeletonBlock from './ui/SkeletonBlock.vue'
import StateBlock from './ui/StateBlock.vue'
import CompanionCard from './ui/CompanionCard.vue'
import homeService from '../services/homeService'

const PAGE_SIZE = 6
// 回落旧数据源时的起始页：第 2 页起，避免首屏与热门推荐内容重复
const FALLBACK_START_PAGE = 2

const router = useRouter()

const list = ref([])
// 运营推荐位（scene=recommend）优先；configured=false 时回落默认列表
const useRecommendScene = ref(true)
const currentPage = ref(1)
const hasMore = ref(true)
// loading：首屏骨架；loadingMore：点击「更多」追加时的按钮反馈
const loading = ref(true)
const loadingMore = ref(false)
const error = ref(false)

const moreText = computed(() => {
  if (loadingMore.value) return '加载中...'
  return hasMore.value ? '更多' : '已全部加载'
})

const load = async (reset = false) => {
  if (reset) {
    useRecommendScene.value = true
    currentPage.value = 1
    hasMore.value = true
    error.value = false
    loading.value = true
  }
  if (!hasMore.value) return
  try {
    const params = { page: currentPage.value, pageSize: PAGE_SIZE }
    if (useRecommendScene.value) params.scene = 'recommend'
    // 请求被浏览器取消（net::ERR_ABORTED：刷新/关闭/弱网超时）时 request 返回 null，重试一次自愈
    const result = (await homeService.getRecommendCompanions(params)) ||
      (await homeService.getRecommendCompanions(params))
    // 重试后仍被取消：已有列表保留展示，首次加载无数据时给可重试的错误态
    if (!result) {
      if (reset && list.value.length === 0) error.value = true
      return
    }
    // 兼容后端成功码 200 / 0
    const isSuccess = result && (result.code === 200 || result.code === 0)
    if (!isSuccess) {
      throw new Error(result && result.message ? result.message : '数据加载失败')
    }
    // 管理端未配置推荐位：回落旧数据源（默认列表第 2 页起），仅首请求判定一次
    if (useRecommendScene.value && result.data && result.data.configured === false) {
      useRecommendScene.value = false
      currentPage.value = FALLBACK_START_PAGE
      return load()
    }
    const rows = (result.data && (result.data.list || result.data)) || []
    if (rows.length > 0) {
      list.value = reset ? [...rows] : [...list.value, ...rows]
      currentPage.value++
      hasMore.value = rows.length >= PAGE_SIZE
    } else if (reset) {
      list.value = []
      hasMore.value = false
    } else {
      hasMore.value = false
    }
  } catch (e) {
    console.error('加载猜你喜欢失败:', e)
    if (reset) error.value = list.value.length === 0
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

const loadMore = () => {
  if (loading.value || loadingMore.value || !hasMore.value) return
  loadingMore.value = true
  load(false)
}

const reload = () => load(true)

const goProfile = (userId) => {
  router.push({ name: 'UserProfile', params: { id: userId } })
}

onMounted(() => {
  load(true)
})
</script>

<style scoped>
.companion-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

/* 猜你喜欢卡片昵称：仅本板块改为常规字重，不影响热门推荐等共用卡片 */
.companion-grid :deep(.companion-name) {
  font-weight: 400;
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .companion-grid {
    gap: 14px;
  }
}
/* #endif */
</style>
