<template>
  <PageLayout>
    <template #nav>
      <view class="search-box">
        <AppIcon name="search" :size="18" class="search-icon" />
        <text class="search-text">搜索游戏或搭子</text>
      </view>
    </template>

    <view class="category-section">
      <view class="category-list">
        <view 
          class="category-item" 
          v-for="(cat, idx) in categories" 
          :key="idx"
          :class="{ active: activeCategory === idx }"
          @click="selectCategory(idx)">
          <view class="category-icon"><AppIcon :name="cat.icon" :size="32" /></view>
          <text class="category-name">{{ cat.name }}</text>
        </view>
      </view>
    </view>

    <view class="filter-section">
      <view class="filter-tabs">
        <view 
          class="filter-tab" 
          :class="{ active: activeFilter === 'all' }"
          @click="activeFilter = 'all'">
          全部
        </view>
        <view 
          class="filter-tab" 
          :class="{ active: activeFilter === 'hot' }"
          @click="activeFilter = 'hot'">
          热门
        </view>
        <view 
          class="filter-tab" 
          :class="{ active: activeFilter === 'new' }"
          @click="activeFilter = 'new'">
          新人
        </view>
      </view>
    </view>

    <view class="companion-list">
      <view 
        class="companion-card" 
        v-for="(item, idx) in companionList" 
        :key="idx"
        @click="goCompanionDetail(item)">
        <SafeImage mode="aspectFill" class="companion-avatar" :src="item.avatar" :fallback="item.nickname || '搭子'" lazy />
        <view class="online-dot" v-if="item.isOnline"></view>
        <view class="companion-info">
          <view class="name-row">
            <text class="nickname">{{ item.nickname }}</text>
            <text class="vip-tag" v-if="item.vip">VIP</text>
          </view>
          <view class="tags">
            <text class="tag" v-for="(tag, tIdx) in (item.tags || []).slice(0, 3)" :key="tIdx">{{ tag }}</text>
          </view>
          <view class="stats-row">
            <text class="stat"><AppIcon name="heart-filled" :size="12" style="color:#ef4444" /> {{ item.fansCount }}</text>
            <text class="stat"><AppIcon name="gamepad" :size="12" /> {{ item.totalOrders }}</text>
            <text class="price">{{ item.servicePrice }} 金币/小时</text>
          </view>
        </view>
        <view class="follow-btn" v-if="!item.isFollowed" @click.stop="followCompanion(item)">+ 关注</view>
      </view>

      <StateBlock v-if="loading" state="loading" loading-text="加载中..." />
      <StateBlock
        v-else-if="!loading && companionList.length === 0"
        state="empty"
        empty-icon="users"
        empty-text="暂无搭子"
        empty-hint="换个游戏分类试试"
        fill
      />
      <view class="no-more" v-if="!hasMore && companionList.length">
        <text>没有更多了</text>
      </view>
    </view>

    <view class="bottom-placeholder"></view>
  </PageLayout>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { onPageScroll, onReachBottom, onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { toast } from '../composables/useToast'
import PageLayout from '../components/PageLayout.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import gamesService from '../services/gamesService'
import authService from '../services/authService'
import { isApp } from '../common/platform'

const router = useRouter()

const activeCategory = ref(0)
const activeFilter = ref('all')
const loading = ref(false)
// 并发守卫：与 UI loading 解耦。silent 刷新不显示 loading，但仍需阻止并发请求
const requesting = ref(false)
const hasMore = ref(true)
const currentPage = ref(1)
const pageSize = 20

const categories = ref([])

const categoryIcons = ['gamepad', 'crown', 'crosshair', 'swords', 'sparkles', 'trophy', 'egg', 'sword']

const companionList = ref([])

const loadCategories = async () => {
  try {
    const res = await gamesService.getCategories()
    const list = res.data || res || []
    if (list.length > 0) {
      categories.value = [
        { id: 0, name: '全部', icon: 'gamepad' },
        ...list.map((item, idx) => ({
          id: item.gameId || item.id,
          name: item.gameName || item.name || '',
          icon: categoryIcons[(idx + 1) % categoryIcons.length]
        }))
      ]
    } else {
      categories.value = [
        { id: 0, name: '全部', icon: 'gamepad' },
        { id: 1, name: '王者荣耀', icon: 'crown' },
        { id: 2, name: '和平精英', icon: 'crosshair' },
        { id: 3, name: '英雄联盟', icon: 'swords' },
        { id: 4, name: '原神', icon: 'sparkles' },
        { id: 5, name: '金铲铲', icon: 'trophy' },
        { id: 6, name: '蛋仔派对', icon: 'egg' },
        { id: 7, name: '永劫无间', icon: 'sword' }
      ]
    }
  } catch (err) {
    console.error('加载分类失败:', err)
    categories.value = [
      { id: 0, name: '全部', icon: 'gamepad' },
      { id: 1, name: '王者荣耀', icon: 'crown' },
      { id: 2, name: '和平精英', icon: 'crosshair' },
      { id: 3, name: '英雄联盟', icon: 'swords' },
      { id: 4, name: '原神', icon: 'sparkles' },
      { id: 5, name: '金铲铲', icon: 'trophy' },
      { id: 6, name: '蛋仔派对', icon: 'egg' },
      { id: 7, name: '永劫无间', icon: 'sword' }
    ]
  }
}

const loadCompanionList = async (append = false, silent = false) => {
  if (requesting.value) return
  requesting.value = true

  // silent=true：onShow 静默刷新，不闪 loading（H5 首载/切换分类仍走原逻辑）
  if (!silent) loading.value = true
  try {
    const cat = categories.value[activeCategory.value]
    const params = {
      page: append ? currentPage.value : 1,
      pageSize,
      sort: activeFilter.value
    }
    if (cat && cat.id !== 0) {
      params.gameId = cat.id
    }

    const res = await gamesService.getCompanions(params)
    // P2-7：后端返回 { total, list }，列表项字段可能缺失；对齐旧站 GameIndex.vue 的映射（旧站 frontend/ 已删除，备份见 .e2e-run/legacy-frontend-backup-2026-10-21/），
    // 补齐默认值避免卡片昵称/粉丝数等字段渲染成空白。
    const payload = (res && res.data !== undefined) ? res.data : res
    const rows = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.list) ? payload.list : [])
    const list = rows.filter(Boolean).map(item => ({
      ...item,
      nickname: item.nickname || item.nickName || '',
      avatar: item.avatar || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      fansCount: Number(item.fansCount) || 0,
      totalOrders: Number(item.totalOrders) || 0,
      servicePrice: Number(item.servicePrice) || 0,
      rating: Number(item.rating) || 0
    }))

    if (append) {
      companionList.value = [...companionList.value, ...list]
    } else {
      companionList.value = list
    }

    hasMore.value = list.length >= pageSize
    if (!append) currentPage.value = 1
  } catch (err) {
    console.error('加载搭子列表失败:', err)
    if (!append) companionList.value = []
    hasMore.value = false
  } finally {
    requesting.value = false
    if (!silent) loading.value = false
    // 列表高度变化后重新测量页面总高度，App 端下一次滚动才能正确触发触底加载
    if (isApp) setTimeout(measurePageScrollHeight, 200)
  }
}

const selectCategory = (idx) => {
  if (activeCategory.value === idx) return
  activeCategory.value = idx
  currentPage.value = 1
  loadCompanionList()
}

const loadMore = () => {
  if (loading.value || !hasMore.value) return
  currentPage.value++
  loadCompanionList(true)
}

// 全部/热门/新人切换需要重新拉取（后端按 sort 排序），此前只改本地状态不重载
watch(activeFilter, () => {
  currentPage.value = 1
  loadCompanionList()
})

const goCompanionDetail = (item) => {
  const uid = Number(item.userId || item.id)
  if (uid) {
    router.push({ name: 'UserProfile', params: { id: uid } })
  } else {
    toast.info('搭子资料不完整')
  }
}

const followCompanion = async (item) => {
  const uid = Number(item.userId)
  if (!uid) return
  try {
    await authService.follow(uid)
    item.isFollowed = true
    toast.success('关注成功')
  } catch (err) {
    toast.error(err.message || '关注失败')
  }
}

const handleScroll = () => {
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop
  const windowHeight = window.innerHeight
  const documentHeight = document.documentElement.scrollHeight

  if (scrollTop + windowHeight >= documentHeight - 200) {
    loadMore()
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
  if (!isApp || !pageScrollHeight) return
  let windowHeight = 0
  try { windowHeight = uni.getSystemInfoSync().windowHeight || 0 } catch (e) {}
  if (scrollTop + windowHeight >= pageScrollHeight - 200) loadMore()
})

onReachBottom(() => {
  // 只在页面高度查询不可用（pageScrollHeight 为 0）时兜底；
  // 查询成功时滚动判定已覆盖触底，避免两个入口重复拉同一份数据
  if (isApp && !pageScrollHeight) loadMore()
})

onMounted(() => {
  loadCategories()
  loadCompanionList()
  if (!isApp) {
    window.addEventListener('scroll', handleScroll)
    return
  }
  measurePageScrollHeight()
})

onUnmounted(() => {
  if (!isApp) window.removeEventListener('scroll', handleScroll)
})

// 首次 onShow 跳过（onMounted 已首载）；从详情页返回时静默刷新列表
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  loadCompanionList(false, true)
})
</script>

<style scoped>
.search-box {
  /* 导航栏已改为透明浅底，搜索框改用浅灰底 + 灰字 */
  background: rgba(0, 0, 0, 0.05);
  border-radius: 50px;
  padding: 12px 20px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.search-icon {
  color: var(--text-muted);
}

.search-text {
  color: var(--text-muted);
  font-size: 14px;
}

.category-section {
  background: var(--card-bg, #fff);
  padding: 20px 0;
}

.category-list {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  padding: 0 var(--page-gutter);
}

.category-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 8px 0;
  border-radius: 8px;
}

.category-item.active {
  background: var(--bg-primary-soft);
}

.category-icon {
  color: var(--text-secondary);
}

.category-item.active .category-icon {
  color: var(--color-primary);
}

.category-name {
  font-size: 12px;
  color: var(--text-secondary);
}

.category-item.active .category-name {
  color: var(--color-primary);
  font-weight: 500;
}

.filter-section {
  background: var(--surface, #fff);
  margin-top: 12px;
  padding: 16px 0;
}

.filter-tabs {
  display: flex;
  justify-content: space-around;
  padding: 0 40px;
}

.filter-tab {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 20px;
  border-radius: 22px;
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  touch-action: manipulation;
}

.filter-tab.active {
  background: var(--gradient-primary);
  color: white;
}

.companion-list {
  padding: var(--page-gutter);
}

.companion-card {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin-bottom: 12px;
  display: flex;
  gap: 12px;
  position: relative;
  cursor: pointer;
}

.companion-avatar {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.online-dot {
  position: absolute;
  left: 72px;
  top: 60px;
  width: 16px;
  height: 16px;
  background: #4cd964;
  border: 3px solid white;
  border-radius: 50%;
}

.companion-info {
  flex: 1;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.nickname {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
}

.vip-tag {
  background: linear-gradient(135deg, #ffd700, #ff8c00);
  color: white;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 10px;
}

.tags {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}

.tag {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 4px;
}

.stats-row {
  display: flex;
  align-items: center;
  gap: 16px;
}

.stat {
  font-size: 12px;
  color: var(--text-muted);
}

.price {
  margin-left: auto;
  color: var(--color-price);
  font-weight: bold;
  font-size: var(--font-base);
}

.follow-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  background: var(--gradient-primary);
  color: white;
  font-size: 13px;
  /* 关注按钮热区 44px */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 22px;
  align-self: center;
  cursor: pointer;
  touch-action: manipulation;
}

.loading-more,
.no-more {
  text-align: center;
  padding: 20px;
  color: var(--text-muted);
  font-size: 13px;
}

.bottom-placeholder {
  height: 1px;
}

/* 移动端筛选 Tab 与分段 Tab 同口径：13px */
@media (max-width: 767px) {
  .filter-tab {
    font-size: var(--font-sm);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .category-list {
    padding: 0;
  }

  .companion-list {
    padding: 16px 0;
  }
}
/* #endif */

/* #ifdef H5 */
@media (min-width: 1024px) {
}
/* #endif */
</style>
