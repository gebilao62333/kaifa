<template>
  <PageLayout>
    <template #nav>
      <view class="search-box" @click="goSearch">
        <AppIcon name="search" :size="18" />
        <text class="search-text">搜索用户、帖子、游戏</text>
      </view>
      <button class="friend-btn" @click="goFriend">交友</button>
    </template>

    <view class="page-content">
      <HomeBanner :banners="bannerList" @banner-click="onBannerClick" />
      <HomeNotice />
      <HomeQuickNav @navigate="handleNavigate" />
      <HomeRecommend
        :companions="recommendList"
        :loading-more="loadingMore"
        :loading-companions="loadingCompanions"
        :error="loadError"
        @load-more="loadMoreCompanions"
        @user-click="goUserProfile"
        @retry="refreshHomeData"
      />
      <!-- 独立板块：与热门推荐零耦合（自带数据请求），二次修改互不影响 -->
      <HomeGuessLike />
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { onHide, onPageScroll, onShow, onUnload } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { useUserStore } from '../store/user-info'
import { resolveMediaUrl } from '../utils/mediaUrl'
import {
  readScrollTop,
  restoreScrollTop,
  restoreTabState,
  saveScrollTop,
  saveTabState,
  setTabStateOwner
} from '../common/tabState'
import PageLayout from '../components/PageLayout.vue'
import AppIcon from '@/components/AppIcon.vue'
import HomeBanner from '../components/HomeBanner.vue'
import HomeNotice from '../components/HomeNotice.vue'
import HomeQuickNav from '../components/HomeQuickNav.vue'
import HomeRecommend from '../components/HomeRecommend.vue'
import HomeGuessLike from '../components/HomeGuessLike.vue'
import homeService from '../services/homeService'
import { genCover } from '../utils/placeholder'

const router = useRouter()

const bannerList = ref([
  { id: 1, title: 'Banner 1', image: genCover('banner-1'), link: '' },
  { id: 2, title: 'Banner 2', image: genCover('banner-2'), link: '' },
  { id: 3, title: 'Banner 3', image: genCover('banner-3'), link: '' }
])

const recommendList = ref([])
const loadingMore = ref(false)
const loadingCompanions = ref(true)
const loadError = ref(false)
const currentPage = ref(1)
const hasMore = ref(true)
// 请求中标志：阻止 onMounted 首载与 onShow 静默刷新并发，避免后发请求 abort 前一个（net::ERR_ABORTED）
const refreshing = ref(false)

const userStore = useUserStore()
const TAB_STATE_PATH = '/home'
const tabOwnerId = () => userStore.profile?.userId || ''

// 主 Tab 用 reLaunch 切页会重建本页：优先恢复上次离开时的快照，避免骨架屏 + 滚动归零。
// 快照超过 30s 视为过期，列表照常先渲染，但仍静默刷新一次（见 tabState.TAB_STATE_FRESH_MS）。
const tabRestore = restoreTabState(TAB_STATE_PATH, tabOwnerId(), (snapshot) => {
  if (Array.isArray(snapshot.bannerList)) bannerList.value = snapshot.bannerList
  if (Array.isArray(snapshot.recommendList)) recommendList.value = snapshot.recommendList
  if (typeof snapshot.currentPage === 'number') currentPage.value = snapshot.currentPage
  if (typeof snapshot.hasMore === 'boolean') hasMore.value = snapshot.hasMore
  // 有快照时列表可直接渲染，不能停留在首载骨架态
  loadingCompanions.value = false
  loadingMore.value = false
})
const restoredScrollTop = tabRestore.restored ? readScrollTop(TAB_STATE_PATH) : 0
let pageScrollTop = restoredScrollTop
onPageScroll(({ scrollTop }) => {
  pageScrollTop = Number(scrollTop) || 0
})

// onHide 在 reLaunch 销毁前触发，onUnload 兜底；两者都触发时只保存一次
let tabStateSaved = false
const saveTabSnapshot = () => {
  if (tabStateSaved) return
  tabStateSaved = true
  saveTabState(TAB_STATE_PATH, {
    bannerList: bannerList.value,
    recommendList: recommendList.value,
    currentPage: currentPage.value,
    hasMore: hasMore.value
  })
  saveScrollTop(TAB_STATE_PATH, pageScrollTop)
}
onHide(saveTabSnapshot)
onUnload(saveTabSnapshot)

// 推荐列表全部来自后端 /api/games/companions 接口，不再读取管理端 localStorage 兜底数据
const goSearch = () => {
  router.push('/search')
}

const goFriend = () => {
  router.push({ name: 'Friend' })
}

const goUserProfile = (userId) => {
  router.push({ name: 'UserProfile', params: { id: userId } })
}

const handleNavigate = (payload) => {
  if (payload && typeof payload === 'object' && payload.path) {
    router.push(payload)
    return
  }
  const str = String(payload)
  // 快捷入口会传不带前导斜杠的路径（含 query，如 'companion-list?type=online'）：
  // 统一补 '/'，避免 resolve 失败后 uni.navigateTo 把相对路径解析成 /pages/companion-list 而 404
  router.push(str.startsWith('/') ? str : `/${str}`)
}

// 后端 banner.image 可能是裸文件名（如 banner1.png）、/uploads/xxx 或完整 URL。
// 裸文件名按后端静态目录 /uploads 兜底，避免被相对解析到 /pages/ 下变成 SPA HTML。
const resolveBannerImage = (image) => {
  const src = String(image || '').trim()
  if (!src) return ''
  if (/^(https?:)?\/\//i.test(src) || /^(data|blob):/i.test(src)) return src
  // App 端相对路径会解析成本地页面路径，统一补成绝对域名
  if (src.startsWith('/')) return resolveMediaUrl(src)
  return resolveMediaUrl('/uploads/' + src)
}

const loadBanners = async () => {
  try {
    const result = await homeService.getBanners()
    // 请求被浏览器取消（net::ERR_ABORTED：刷新/关闭/弱网超时）时 request 返回 null，
    // 保留默认 Banner，不当作加载失败
    if (!result) return
    if (result.code === 200 && result.data && result.data.list) {
      bannerList.value = result.data.list.map((banner) => ({
        ...banner,
        image: resolveBannerImage(banner.image)
      }))
    }
  } catch (error) {
    console.error('加载Banner失败:', error)
  }
}

// 热门推荐首屏只展示 6 个，更多用户通过「更多」按钮按页追加
const RECOMMEND_PAGE_SIZE = 6

// 请求被浏览器取消（net::ERR_ABORTED：刷新/关闭页面、弱网超时）时 request 返回 null。
// 这类取消会随机命中首屏请求，重试一次即可自愈；仍为 null 时交由调用方保留旧数据。
const fetchWithRetry = async (fetcher) => (await fetcher()) || fetcher()

const loadRecommendCompanions = async (reset = false, silent = false) => {
  if (reset) {
    currentPage.value = 1
    hasMore.value = true
    // 静默刷新（返回首页）保留旧列表，避免整页闪骨架屏
    if (!silent) {
      loadingCompanions.value = true
      recommendList.value = []
    }
    loadError.value = false
  }

  if (!hasMore.value) return

  try {
    if (reset && !silent) {
      loadingCompanions.value = true
    }

    const result = await fetchWithRetry(() => homeService.getRecommendCompanions({
      page: currentPage.value,
      pageSize: RECOMMEND_PAGE_SIZE
    }))

    // 重试后仍被取消：已有列表/静默刷新保留展示，首屏无数据时给可重试的错误态
    if (!result) {
      if (reset && !silent && recommendList.value.length === 0) loadError.value = true
      return
    }

    // 兼容后端成功码 200 / 0，避免仅判断 ===200 漏掉有效数据
    const isSuccess = result && (result.code === 200 || result.code === 0)
    if (!isSuccess) {
      throw new Error(result && result.message ? result.message : '数据加载失败')
    }

    const list = (result.data && (result.data.list || result.data)) || []

    if (list.length > 0) {
      // reset 时普通刷新已清空列表；静默刷新未清空，按替换而非追加
      recommendList.value = reset ? [...list] : [...recommendList.value, ...list]
      currentPage.value++
      hasMore.value = list.length >= RECOMMEND_PAGE_SIZE
    } else if (reset) {
      recommendList.value = []
      hasMore.value = false
    } else {
      hasMore.value = false
    }
  } catch (error) {
    console.error('加载推荐失败:', error)
    if (reset) {
      loadError.value = recommendList.value.length === 0
    }
  } finally {
    loadingCompanions.value = false
    loadingMore.value = false
  }
}

const loadMoreCompanions = () => {
  if (loadingMore.value || !hasMore.value) return
  
  loadingMore.value = true
  loadRecommendCompanions(false)
}

const onBannerClick = (banner) => {
  if (import.meta.env.DEV) console.log('点击Banner:', banner)
  if (banner.link) {
    router.push(banner.link)
  }
}

// 返回首页时静默刷新（onShow），不重复首载、不闪骨架屏
// 推荐位属于低频运营配置（管理端发布后 C 端应尽快看到），不再做节流；
// 并发由 refreshing 标志保护（onMounted 与 onShow 不会重入）。
const refreshHomeData = async (silent = false) => {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await Promise.all([
      loadBanners(),
      loadRecommendCompanions(true, silent === true)
    ])
  } catch (error) {
    console.error('刷新首页数据失败:', error)
  } finally {
    refreshing.value = false
  }
}

const refreshOnShow = () => refreshHomeData(true)

onMounted(async () => {
  if (tabRestore.restored) {
    // 列表已由快照渲染，等挂载后再恢复滚动位置（restoreScrollTop 内部会补两次重试）
    restoreScrollTop(restoredScrollTop)
    // 快照列表为空（上次加载失败/无数据）时不锁死空态：仍静默拉一次
    if (tabRestore.needRefresh || recommendList.value.length === 0) refreshHomeData(true)
    return
  }
  loadError.value = false
  try {
    await refreshHomeData()
  } catch (error) {
    console.error('加载首页数据失败:', error)
    recommendList.value = []
    loadingCompanions.value = false
  }
})

// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  // 账号（含登出）变化时清空全部 Tab 缓存，避免跨账号恢复旧列表
  setTabStateOwner(tabOwnerId())
  tabStateSaved = false
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})

defineExpose({
  refreshHomeData
})
</script>

<style scoped>
/* 内容壳口径（留白 / 模块间距）统一由 global.css 的 .page-content 提供 */

.search-box {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: var(--space-xs);
  /* 灰底圆角块：浅底填充比描边更轻，与卡片化首页风格一致 */
  background-color: var(--surface-sunken, #f2f3f7);
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 0 var(--space-md);
  color: var(--text-muted);
  /* 手机端热区 44px：搜索框本身是「点击进入搜索页」的入口 */
  height: 44px;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-standard);
}

@media (hover: hover) {
  .search-box:hover {
    border-color: var(--border-strong);
  }
}

.search-box:active {
  opacity: 0.7;
}

.search-text {
  font-size: var(--font-base);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.friend-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  /* 手机端热区 44px，与搜索框同高 */
  height: 44px;
  padding: 0 var(--space-md);
  /* 始终贴右：宽屏预览下搜索框有最大宽度，留白会让按钮停在中间 */
  margin: 0 0 0 auto;
  width: 44px;
  /* 与广场「发布」统一的主按钮：主色渐变 + 白字 */
  background: var(--gradient-primary);
  border: none;
  border-radius: 8px;
  color: #fff;
  font-size: var(--font-lg);
  font-weight: 600;
  cursor: pointer;
  transition: transform var(--duration-fast) var(--ease-standard),
    opacity var(--duration-fast) var(--ease-standard);
  white-space: nowrap;
  box-shadow: var(--shadow-primary-btn);
}

.friend-btn:active {
  transform: scale(0.97);
}

/* 移动端导航控件收紧：搜索框与「交友」按钮高度 30px */
@media (max-width: 767px) {
  .search-box {
    height: 30px;
  }

  .friend-btn {
    height: 30px;
    font-size: 12px;
    padding: 0 10px;
    border-radius: 8px;
  }
}

/* PC 端内容卡片与导航栏内元素的微调（居中由 PageLayout 统一处理） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .search-box {
    max-width: 420px;
    padding: 0 var(--space-sm);
    height: 36px;
  }

  .search-text {
    font-size: var(--font-sm);
  }

  .friend-btn {
    padding: 0 var(--space-sm);
    height: 36px;
    font-size: var(--font-base);
  }
}
/* #endif */

/* #ifdef H5 */
@media (min-width: 1024px) {
  .search-box {
    max-width: 480px;
  }
}
/* #endif */
</style>
