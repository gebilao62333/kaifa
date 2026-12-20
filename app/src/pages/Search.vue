<template>
  <PageLayout>
    <template #nav>
      <view class="search-input-wrap">
        <AppIcon name="search" :size="16" class="search-icon" />
        <input
          ref="inputRef"
          v-model="searchKeyword"
          class="search-input"
          type="text"
          placeholder="搜索用户、帖子、游戏"
          @input="onSearch"
          @keyup.enter="doSearch"
        />
        <AppIcon v-if="searchKeyword" name="x" :size="14" class="clear-icon" @click="clearSearch" />
      </view>
      <text class="cancel-btn" @click="goBack">取消</text>
    </template>

    <view v-if="!searchKeyword" class="search-content">
      <SectionPanel v-if="searchHistory.length > 0" title="搜索历史" more-text="清空" @more="clearHistory">
        <view class="history-list">
          <text
            v-for="(item, index) in searchHistory"
            :key="index"
            class="history-chip"
            role="button"
            @click="searchFromHistory(item)"
          >
            {{ item }}
          </text>
        </view>
      </SectionPanel>

      <SectionPanel title="热门搜索">
        <view class="hot-list">
          <view
            v-for="(item, index) in hotList"
            :key="index"
            class="hot-item"
            role="button"
            @click="searchKeyword = item.keyword"
          >
            <text class="hot-rank" :class="{ top: index < 3 }">{{ index + 1 }}</text>
            <text class="hot-keyword">{{ item.keyword }}</text>
            <text class="hot-tag" v-if="item.tag">{{ item.tag }}</text>
          </view>
        </view>
      </SectionPanel>

      <SectionPanel title="分类浏览">
        <view class="category-grid">
          <view v-for="item in categories" :key="item.key" class="category-item" role="button" @click="goCategory(item.key)">
            <AppIcon :name="item.icon" :size="28" class="category-icon" />
            <text class="category-name">{{ item.label }}</text>
          </view>
        </view>
      </SectionPanel>
    </view>

    <view v-else class="search-result">
      <StateBlock v-if="loading" state="loading" loading-text="搜索中..." />

      <StateBlock
        v-else-if="searchResults.users.length === 0 && searchResults.posts.length === 0 && searchResults.games.length === 0"
        class="empty"
        state="empty"
        empty-icon="search"
        empty-text="未找到相关结果"
      />

      <view v-else class="result-list">
        <SectionPanel v-if="searchResults.users.length > 0" title="用户" more-text="查看更多 ›" @more="viewMore('user')">
          <view class="user-list">
            <UserCard
              v-for="user in searchResults.users"
              :key="user.userId"
              class="user-item"
              :user="{ id: user.userId, name: user.nickName, avatar: user.avatar }"
              :action-text="user.isFollow ? '已关注' : '关注'"
              :action-tone="user.isFollow ? 'muted' : 'primary'"
              @click="goUserProfile(user.userId)"
              @action="toggleFollow(user)"
            />
          </view>
        </SectionPanel>

        <SectionPanel v-if="searchResults.posts.length > 0" title="帖子" more-text="查看更多 ›" @more="viewMore('post')">
          <view class="post-list">
            <view v-for="post in searchResults.posts" :key="post.postId" class="post-item" @click="goPostDetail(post.postId)">
              <view class="post-content">{{ post.content }}</view>
              <view v-if="post.images && post.images.length > 0" class="post-images">
                <SafeImage class="post-img-thumb" mode="aspectFill" v-for="(img, idx) in post.images.slice(0, 3)" :key="idx" :src="img" :fallback="post.nickName || '动态'" lazy />
              </view>
              <view class="post-meta">
                <text class="post-author">{{ post.nickName }}</text>
                <text class="post-time">{{ formatTime(post.createTime) }}</text>
              </view>
            </view>
          </view>
        </SectionPanel>

        <SectionPanel v-if="searchResults.games.length > 0" title="游戏" more-text="查看更多 ›" @more="viewMore('game')">
          <view class="game-list">
            <view v-for="game in searchResults.games" :key="game.gameId" class="game-item" @click="goGameDetail(game.gameId)">
              <SafeImage mode="scaleToFill" class="game-icon" :src="game.icon" :fallback="game.name || '游戏'" lazy />
              <view class="game-info">
                <view class="game-name">{{ game.name }}</view>
                <view class="game-count">{{ game.playerCount }}人在玩</view>
              </view>
            </view>
          </view>
        </SectionPanel>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from '@/common/route'
import { debounce } from '@/common/common'
import homeService from '@/services/homeService'
import searchService from '@/services/searchService'
import authService from '@/services/authService'
import { toast } from '@/composables/useToast'
import PageLayout from '../components/PageLayout.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import UserCard from '../components/ui/UserCard.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import storage from '../common/storage'
import { formatTimeAgo } from '../common/time'

const router = useRouter()
const inputRef = ref(null)

const focusInput = () => {
  const el = inputRef.value
  if (!el) return
  if (typeof el.focus === 'function') { el.focus(); return }
  if (el.$el && typeof el.$el.focus === 'function') el.$el.focus()
}

const searchKeyword = ref('')
const loading = ref(false)
const searchHistory = ref([])

// 分类浏览改为配置驱动，与首页快捷导航保持同一套图标语义
const categories = [
  { key: 'game', label: '游戏', icon: 'gamepad' },
  { key: 'user', label: '用户', icon: 'user' },
  { key: 'post', label: '帖子', icon: 'file-text' }
]
const hotList = ref([
  { keyword: '王者荣耀', tag: '热门' },
  { keyword: '和平精英', tag: '热门' },
  { keyword: '英雄联盟', tag: '' },
  { keyword: '搭子小美', tag: '沸' },
  { keyword: '狼人杀', tag: '' },
  { keyword: '剧本杀', tag: '' },
  { keyword: '聊天搭子', tag: '' },
  { keyword: '上分车队', tag: '' }
])

const searchResults = reactive({
  users: [],
  posts: [],
  games: []
})

onMounted(async () => {
  const history = storage.getItem('searchHistory')
  if (history) {
    try {
      const parsed = JSON.parse(history)
      searchHistory.value = Array.isArray(parsed) ? parsed : []
    } catch (e) {
      // 本机历史损坏时按空列表处理，不阻断搜索页启动
      searchHistory.value = []
    }
  }
  focusInput()
  try {
    const res = await homeService.getHotSearch()
    if (res && res.code === 200 && res.data && res.data.list && res.data.list.length) {
      hotList.value = res.data.list
    }
  } catch (e) {
    // 保留默认热搜词
  }
})

// 输入防抖：停止输入 300ms 后再搜索，避免每个字符都触发一次接口请求
const onSearch = debounce(() => {
  if (searchKeyword.value.trim()) {
    doSearch()
  }
}, 300)

const doSearch = async () => {
  const keyword = searchKeyword.value.trim()
  if (!keyword) return

  loading.value = true
  saveToHistory(keyword)

  // 三类结果并行请求，单类失败不影响其它类展示
  // P2-8：「用户」分类改为普通用户搜索（昵称模糊、排除自己、遵守被搜索隐私开关），
  // 不再复用搭子列表，避免普通用户搜不到。
  const [userRes, postRes, gameRes] = await Promise.allSettled([
    searchService.searchUsers({ keyword, page: 1, pageSize: 20 }),
    searchService.searchPosts({ keyword, page: 1, pageSize: 20 }),
    searchService.searchGames({ keyword })
  ])

  const pick = (settled) => {
    if (settled.status !== 'fulfilled') return []
    const res = settled.value
    return (res && res.code === 200 && res.data) ? (res.data.list || []) : []
  }

  searchResults.users = pick(userRes).map(c => ({
    userId: c.userId || c.id,
    nickName: c.nickname || c.nickName || '',
    avatar: c.avatar || '',
    sex: c.sex || 0,
    fansCount: c.fansCount || 0,
    // 搜索接口不返回关注态，默认未关注，点击「关注」走真实接口后本地同步
    isFollow: !!c.isFollow
  }))

  searchResults.posts = pick(postRes).map(p => ({
    postId: p.postId,
    content: p.content || '',
    images: Array.isArray(p.images) ? p.images : [],
    nickName: p.nickname || '',
    createTime: p.createTime
  }))

  searchResults.games = pick(gameRes).map(g => ({
    gameId: g.gameId,
    name: g.name || '',
    icon: g.icon || '',
    playerCount: g.playerCount || 0
  }))

  loading.value = false
}

const saveToHistory = (keyword) => {
  let history = searchHistory.value
  history = history.filter(h => h !== keyword)
  history.unshift(keyword)
  history = history.slice(0, 10)
  searchHistory.value = history
  storage.setItem('searchHistory', JSON.stringify(history))
}

const clearHistory = () => {
  searchHistory.value = []
  storage.removeItem('searchHistory')
}

const searchFromHistory = (keyword) => {
  searchKeyword.value = keyword
  doSearch()
}

const clearSearch = () => {
  searchKeyword.value = ''
  searchResults.users = []
  searchResults.posts = []
  searchResults.games = []
  focusInput()
}

const goBack = () => {
  router.back()
}

const goCategory = (type) => {
  if (type === 'game') {
    router.push('/game-index')
  } else if (type === 'user') {
    router.push('/companion-list?type=all')
  } else {
    // 帖子分类浏览直接用广场信息流（服务端已按可见范围过滤）
    router.push('/square')
  }
}

const goUserProfile = (userId) => {
  router.push({ name: 'UserProfile', params: { id: userId } })
}

const goPostDetail = (postId) => {
  router.push('/post-detail/' + postId)
}

const goGameDetail = (gameId) => {
  router.push(`/companion-list?gameId=${gameId}`)
}

// 关注/取关走真实接口，成功后本地同步状态
const toggleFollow = async (user) => {
  const targetUserId = user.userId
  try {
    if (user.isFollow) {
      await authService.unfollow(targetUserId)
    } else {
      await authService.follow(targetUserId)
    }
    user.isFollow = !user.isFollow
  } catch (err) {
    toast.error(err.message || '操作失败，请稍后重试')
  }
}

const viewMore = (type) => {
  if (type === 'game') {
    router.push('/game-index')
  } else if (type === 'user') {
    router.push('/companion-list?type=all')
  } else {
    router.push('/square')
  }
}

// 搜索帖子 DTO 的 createTime 为秒级，必须归一后再算相对时间
const formatTime = (timestamp) => formatTimeAgo(timestamp, { fallback: 'days' })
</script>

<style scoped>
.search-input-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  background: var(--surface, #fff);
  /* 与首页搜索框一致的描边，导航栏透明后保证输入框轮廓清晰 */
  border: 1px solid var(--border-strong);
  border-radius: 22px;
  /* 输入入口热区 44px，比原 8px 上下留白更易点中 */
  min-height: 44px;
  padding: 0 16px;
  margin-right: 12px;
}

.search-icon {
  margin-right: 8px;
}

.search-input {
  flex: 1;
  /* 输入本体撑满 44px 容器，点容器任意位置都能聚焦 */
  height: 44px;
  border: none;
  background: transparent;
  font-size: var(--font-base);
  outline: none;
}

.search-input::placeholder {
  color: var(--text-muted);
}

.clear-icon {
  color: var(--text-muted);
  cursor: pointer;
}

.cancel-btn {
  color: var(--text-primary);
  font-size: 14px;
  cursor: pointer;
  white-space: nowrap;
  /* 文字型操作热区 44×44，视觉位置不变 */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  margin-right: -8px;
  touch-action: manipulation;
}

.search-content,
.search-result {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.history-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.history-chip {
  background: var(--surface-sunken, #f2f3f7);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  font-size: var(--font-sm);
  color: var(--text-secondary);
  cursor: pointer;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hot-list {
  display: flex;
  flex-direction: column;
}

.hot-item {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  /* 热搜词整行热区 44px（原 36–38px） */
  min-height: 44px;
  padding: 0;
  cursor: pointer;
  touch-action: manipulation;
}

.hot-item:not(:last-child) {
  border-bottom: 1px solid var(--divider);
}

.hot-rank {
  width: 20px;
  flex: none;
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-muted);
  text-align: center;
}

.hot-rank.top {
  color: var(--color-danger);
}

.hot-keyword {
  flex: 1;
  min-width: 0;
  font-size: var(--font-base);
  color: var(--text-primary);
}

.hot-tag {
  flex: none;
  font-size: var(--font-xs);
  color: var(--color-danger);
  background: var(--color-danger-soft);
  padding: 2px var(--space-2xs);
  border-radius: var(--radius-sm);
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-sm);
}

.category-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  background: var(--surface-sunken, #f7f8fa);
  padding: var(--space-md) 0;
  border-radius: var(--radius-md);
  cursor: pointer;
  color: var(--color-primary);
  transition: background-color var(--duration-fast) var(--ease-standard);
}

.category-item:active {
  background: var(--bg-primary-soft);
}

.category-name {
  font-size: var(--font-sm);
  color: var(--text-primary);
}

.user-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.post-item {
  cursor: pointer;
}

.post-content {
  font-size: var(--font-base);
  color: var(--text-primary);
  line-height: 1.5;
  margin-bottom: var(--space-xs);
}

.post-images {
  display: flex;
  gap: var(--space-2xs);
  margin-bottom: var(--space-xs);
}

.post-images .post-img-thumb {
  width: 80px;
  height: 80px;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.post-meta {
  display: flex;
  gap: var(--space-sm);
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.game-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.game-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  cursor: pointer;
}

.game-icon {
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: var(--radius-md);
}

.game-name {
  font-size: var(--font-base);
  color: var(--text-primary);
}

.game-count {
  font-size: var(--font-xs);
  color: var(--text-muted);
}
/* 移动端动态正文统一 12px（桌面端沿用 14px） */
@media (max-width: 767px) {
  .post-content {
    font-size: var(--font-xs);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .search-content,
  .search-result {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>