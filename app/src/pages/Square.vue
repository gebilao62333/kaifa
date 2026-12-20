<template>
  <PageLayout>
    <template #nav>
      <!-- 底部 Tab 页不提供「返回」：这里是首页级入口，返回键无意义 -->
      <NavBar title="广场" :back="false">
        <template #right>
          <button class="publish-btn" @click="goPublish">
            <AppIcon name="plus" :size="14" class="publish-icon" />
            <text class="publish-text">发布</text>
          </button>
        </template>
      </NavBar>
    </template>

    <view class="page-content">
      <!-- 标签筛选：横滑 + 溢出渐隐由 ChipTabs 内部处理 -->
      <ChipTabs
        v-if="tagList.length > 0"
        :items="tagOptions"
        :model-value="activeTag"
        @change="switchTag"
      />

      <view class="post-list">
        <SkeletonBlock
          v-if="loading && postList.length === 0"
          :count="3"
          :columns="1"
          :height="140"
          radius="var(--radius-lg)"
        />

        <template v-else>
          <PostCard
            v-for="post in postList"
            :key="post.postId || post.id"
            :post="post"
            @click="goPostDetail"
            @like="handleLike"
            @share="openSharePopup"
          />

          <!-- 首屏为空 / 筛选无结果：区分文案，避免一律提示「去发布」 -->
          <StateBlock
            v-if="postList.length === 0"
            state="empty"
            :empty-text="activeTag ? '该标签下暂无动态' : '暂无动态'"
            :empty-hint="activeTag ? '换个标签看看吧' : ''"
            :action-text="activeTag ? '' : '发布第一条动态'"
            empty-icon="file-text"
            @action="goPublish"
          />

          <view v-else class="list-footer">
            <text v-if="loading" class="footer-text">加载中...</text>
            <text v-else-if="!hasMore" class="footer-text">没有更多了</text>
          </view>
        </template>
      </view>
    </view>

    <SharePopup
      :visible="shareVisible"
      :postId="sharePostId"
      :postNickname="sharePostNickname"
      :postContent="sharePostContent"
      :postShareUrl="sharePostUrl"
      @close="shareVisible = false"
      @shared="onShared"
      @reposted="onReposted"
    />
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onHide, onPageScroll, onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { useUserStore } from '../store/user-info'
import {
  readScrollTop,
  restoreScrollTop,
  restoreTabState,
  saveScrollTop,
  saveTabState,
  setTabStateOwner
} from '../common/tabState'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '@/components/AppIcon.vue'
import ChipTabs from '../components/ui/ChipTabs.vue'
import PostCard from '../components/ui/PostCard.vue'
import SkeletonBlock from '../components/ui/SkeletonBlock.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import SharePopup from '../components/SharePopup.vue'
import circleService from '../services/circleService'
import { isApp } from '../common/platform'

const router = useRouter()

const activeTag = ref('')
const tagList = ref([])
const postList = ref([])
const loading = ref(false)
// 请求中标志：与 UI loading 解耦。silent 刷新不显示 loading，但仍需阻止并发请求，
// 否则 onShow/onMounted 同时打 loadPosts 会让后发请求 abort 前一个（net::ERR_ABORTED）
const requesting = ref(false)
const page = ref(1)
const hasMore = ref(true)
const pageSize = 20

// 标签下拉框选项：全部 + 后端标签；增删只改这里
const tagOptions = computed(() => [
  { value: '', label: '全部' },
  ...tagList.value.map((tag) => ({ value: tag.tagName, label: tag.tagName }))
])

const userStore = useUserStore()
const TAB_STATE_PATH = '/square'
const tabOwnerId = () => userStore.profile?.userId || ''

// 主 Tab 用 reLaunch 切页会重建本页：优先恢复上次离开时的列表/标签/分页，避免骨架屏 + 滚动归零。
// 快照超过 30s 视为过期，列表照常先渲染，但仍静默刷新一次（见 tabState.TAB_STATE_FRESH_MS）。
const tabRestore = restoreTabState(TAB_STATE_PATH, tabOwnerId(), (snapshot) => {
  if (Array.isArray(snapshot.tagList)) tagList.value = snapshot.tagList
  if (Array.isArray(snapshot.postList)) postList.value = snapshot.postList
  if (typeof snapshot.activeTag === 'string') activeTag.value = snapshot.activeTag
  if (typeof snapshot.page === 'number') page.value = snapshot.page
  if (typeof snapshot.hasMore === 'boolean') hasMore.value = snapshot.hasMore
  // 有快照时列表可直接渲染，不能停留在首载 loading 态
  loading.value = false
})
const restoredScrollTop = tabRestore.restored ? readScrollTop(TAB_STATE_PATH) : 0
let pageScrollTop = restoredScrollTop

// onHide 在 reLaunch 销毁前触发，onUnload 兜底；两者都触发时只保存一次
let tabStateSaved = false
const saveTabSnapshot = () => {
  if (tabStateSaved) return
  tabStateSaved = true
  saveTabState(TAB_STATE_PATH, {
    tagList: tagList.value,
    postList: postList.value,
    activeTag: activeTag.value,
    page: page.value,
    hasMore: hasMore.value
  })
  saveScrollTop(TAB_STATE_PATH, pageScrollTop)
}
onHide(saveTabSnapshot)
onUnload(saveTabSnapshot)

const loadTags = async () => {
  try {
    const res = await circleService.getTags()
    // 切页/刷新会中止在途请求（net::ERR_ABORTED），此时 request 静默返回 null，不算失败
    if (res && res.code === 200 && res.data) {
      tagList.value = res.data.list || res.data || []
    }
  } catch (e) {
    console.error('加载标签失败:', e)
  }
}

const loadPosts = async (reset = false, silent = false) => {
  if (requesting.value) return
  if (!hasMore.value && !reset) return

  requesting.value = true
  // silent=true：onShow 静默刷新，不闪 loading
  if (!silent) loading.value = true
  if (reset) {
    page.value = 1
    hasMore.value = true
    // 切换标签时不清空列表：保留旧数据直到接口返回整体替换，
    // 否则页面高度骤降会让滚动条消失、内容宽度变化，导航栏看起来像在闪
  }

  try {
    const params = { page: page.value, pageSize }
    if (activeTag.value) params.tag = activeTag.value
    const res = await circleService.getPosts(params)
    // 切页/刷新会中止在途请求（net::ERR_ABORTED），此时 request 静默返回 null，不算失败
    if (res && res.code === 200 && res.data) {
      const list = res.data.list || res.data || []
      if (reset) {
        postList.value = list
      } else {
        postList.value = [...postList.value, ...list]
      }
      hasMore.value = list.length >= pageSize
      if (list.length > 0) page.value++
    }
  } catch (e) {
    console.error('加载帖子失败:', e)
  } finally {
    requesting.value = false
    if (!silent) loading.value = false
    // 列表高度变化后重新测量页面总高度，App 端下一次滚动才能正确触发触底加载
    if (isApp) setTimeout(measurePageScrollHeight, 200)
  }
}

const switchTag = (tag) => {
  activeTag.value = tag ?? ''
  loadPosts(true)
}

const goPostDetail = (post) => {
  const id = post.postId || post.id
  router.push(`/post-detail/${id}`)
}

const goPublish = () => {
  router.push('/publish-post')
}

const handleLike = async (post) => {
  try {
    const id = post.postId || post.id
    if (post.isLiked) {
      await circleService.unlikePost(id)
      post.isLiked = false
      post.likes = Math.max(0, (post.likes || 0) - 1)
    } else {
      await circleService.likePost(id)
      post.isLiked = true
      post.likes = (post.likes || 0) + 1
    }
  } catch (e) {
    console.error('点赞操作失败:', e)
  }
}

// 分享弹窗状态
const shareVisible = ref(false)
const sharePostId = ref(null)
const sharePostNickname = ref('')
const sharePostContent = ref('')
const sharePostUrl = ref('')

const openSharePopup = (post) => {
  const id = post.postId || post.id
  sharePostId.value = id
  sharePostNickname.value = post.nickName || post.nickname || ''
  sharePostContent.value = post.content || ''
  // App 端没有 window.location：站点域名取构建时注入的 VITE_API_ORIGIN（见 common/config.js）
  const siteOrigin = isApp ? String(import.meta.env.VITE_API_ORIGIN || '').replace(/\/+$/, '') : window.location.origin
  sharePostUrl.value = `${siteOrigin}/post-detail/${id}`
  shareVisible.value = true
}

const onShared = () => {
  // 更新列表中的分享数
  const post = postList.value.find(p => (p.postId || p.id) === sharePostId.value)
  if (post) post.shares = (post.shares || 0) + 1
}

const onReposted = () => {
  const post = postList.value.find(p => (p.postId || p.id) === sharePostId.value)
  if (post) post.shares = (post.shares || 0) + 1
}

const handleScroll = () => {
  const scrollTop = window.scrollY || document.documentElement.scrollTop
  // H5 侧滚动位置以 window 监听为准，供切 Tab 后恢复（App 侧走 onPageScroll）
  pageScrollTop = Number(scrollTop) || 0
  const windowHeight = window.innerHeight
  const documentHeight = document.documentElement.scrollHeight
  if (scrollTop + windowHeight >= documentHeight - 100) {
    loadPosts()
  }
}

// App 端页面由原生容器滚动、拿不到 document 高度：用 onPageScroll + 选择器查到的页面总高度
// 还原「触底加载」，onReachBottom 兜底；H5 继续走 window 监听，行为不变
let pageScrollHeight = 0
const measurePageScrollHeight = () => {
  try {
    uni.createSelectorQuery().selectViewport().scrollOffset((res) => {
      if (res && res.scrollHeight) pageScrollHeight = res.scrollHeight
    }).exec()
  } catch (e) { /* 查询失败时交给 onReachBottom 兜底 */ }
}

onPageScroll(({ scrollTop }) => {
  pageScrollTop = Number(scrollTop) || 0
  if (!isApp || !pageScrollHeight) return
  let windowHeight = 0
  try { windowHeight = uni.getSystemInfoSync().windowHeight || 0 } catch (e) {}
  if (scrollTop + windowHeight >= pageScrollHeight - 100) loadPosts()
})

onReachBottom(() => {
  // 只在页面高度查询不可用（pageScrollHeight 为 0）时兜底；
  // 查询成功时滚动判定已覆盖触底，避免两个入口重复拉同一份数据
  if (isApp && !pageScrollHeight) loadPosts()
})

onMounted(async () => {
  if (tabRestore.restored) {
    // 列表已由快照渲染，等挂载后再恢复滚动位置（restoreScrollTop 内部会补两次重试）
    restoreScrollTop(restoredScrollTop)
    if (!tagList.value.length) loadTags()
    // 快照列表为空（上次加载失败/无数据）时不锁死空态：仍静默拉一次
    if (tabRestore.needRefresh || postList.value.length === 0) loadPosts(true, true)
  } else {
    await Promise.all([loadTags(), loadPosts(true)])
  }
  if (!isApp) {
    window.addEventListener('scroll', handleScroll)
    return
  }
  measurePageScrollHeight()
})

onUnmounted(() => {
  if (!isApp) {
    window.removeEventListener('scroll', handleScroll)
  }
})

// 首次 onShow 跳过（onMounted 已首载）；从详情页返回时静默刷新列表
let __firstShow = true
onShow(() => {
  // 账号（含登出）变化时清空全部 Tab 缓存，避免跨账号恢复旧列表
  setTabStateOwner(tabOwnerId())
  tabStateSaved = false
  if (__firstShow) {
    __firstShow = false
    return
  }
  loadPosts(true, true)
})
</script>

<style scoped>
/* 导航结构由 NavBar 提供，这里只保留「发布」主按钮的样式。
   用 .nav-bar 前缀提高优先级，覆盖 global.css 移动端 44px 热区规则 */
.nav-bar .publish-btn {
  display: grid;
  /* grid 默认单列会把图标与文字竖排，这里保持横向一排并居中 */
  grid-auto-flow: column;
  justify-content: center;
  align-items: center;
  gap: var(--space-2xs);
  /* 主色渐变胶囊 + 白色文字，需覆盖 global.css 里导航胶囊的淡底主色方案 */
  background: var(--gradient-primary) !important;
  color: #fff !important;
  border: none;
  /* 固定 50px 宽：图标与「发布」两字恰好排成一排 */
  width: 50px;
  min-width: 50px !important;
  height: 35px;
  min-height: 35px !important;
  padding: 0;
  /* 与首页「交友」统一的主按钮：渐变胶囊 + 白字 */
  border-radius: 8px;
  font-size: var(--font-sm);
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: var(--shadow-primary-btn, 0 4px 10px rgba(102, 126, 234, 0.28));
  /* 左侧 auto 推到最右，右侧必须为 0 否则会被 uni-button 的默认 auto 拉离右边缘 */
  margin-left: auto;
  margin-right: 0;
  flex-shrink: 0;
  transition: transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard);
}
.publish-btn::after {
  border: none;
}

.publish-btn:active {
  transform: scale(0.97);
  box-shadow: 0 2px 6px rgba(102, 126, 234, 0.22);
}

.publish-icon {
  color: #fff;
  flex-shrink: 0;
}

/* 内容壳口径（留白 / 模块间距）统一由 global.css 的 .page-content 提供 */
.post-list {
  display: flex;
  flex-direction: column;
}

/* 广场页标签栏：四边留白收紧为 8px（仅作用于本页实例，不改 ChipTabs 通用样式） */
.page-content .chip-tabs {
  padding: var(--space-xs);
}

/* 广场页导航栏压缩为 30px（仅作用于本页，其他页面 NavBar 保持原高）。
   宽度必须撑满导航内层，否则「发布」按钮只到 350px 处、无法贴右边缘 */
.page-nav .nav-bar {
  height: 30px;
  min-height: 30px;
  width: 100%;
}

.list-footer {
  padding: var(--space-md) 0 var(--space-xs);
  text-align: center;
}

.footer-text {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

/* 桌面端跟随首页新基准：内容通栏，横向留白归零（由 .page-content 统一下发） */
</style>
