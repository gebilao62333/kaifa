<template>
  <PageLayout>
    <template #nav>
      <NavBar title="交友" />
    </template>

    <view class="chat-users-page">
    <view class="category-tabs" role="tablist">
      <!-- 推荐固定不动，其余口号标签在右侧横向滑动 -->
      <view
        role="tab"
        :class="['tab-item', 'tab-fixed', { active: activeTab === 'all' }]"
        @click="switchTab('all')"
      >
        <text class="tab-label">推荐</text>
      </view>
      <view class="tabs-scroll">
        <view
          v-for="tab in sloganTabs"
          :key="tab.key"
          role="tab"
          :class="['tab-item', { active: activeTab === tab.key }]"
          @click="switchTab(tab.key)"
        >
          <AppIcon v-if="tab.icon" class="tab-icon" :name="tab.icon" :size="20" />
          <text class="tab-label">{{ tab.label }}</text>
        </view>
      </view>
    </view>

    <view class="user-list">
      <StateBlock v-if="loading" state="loading" loading-text="加载中..." />

      <StateBlock
        v-else-if="loadError"
        state="error"
        :error-text="loadError"
        retry-text="重新加载"
        @retry="loadUsers"
      />

      <view
        v-for="(user, index) in (loading || loadError ? [] : filteredUsers)"
        :key="user.key"
        :class="['user-item', { 'no-border': index === filteredUsers.length - 1 }]"
        @click="onUserClick(user)"
      >
        <view class="avatar-wrap">
          <SafeImage mode="aspectFill" class="avatar" :src="user.avatar" :fallback="user.nickName || '用户'" lazy />
          <view class="online-dot" v-if="user.online"></view>
        </view>
        <view class="user-info">
          <view class="name-row">
            <text class="nickname">{{ user.nickName }}</text>
            <text v-if="user.gender === 'male' || user.gender === 'female'" class="gender-tag" :class="user.gender"><AppIcon :name="user.gender === 'male' ? 'mars' : 'venus'" :size="12" /></text>
            <text class="vip-tag" v-if="user.isVip">VIP</text>
          </view>
          <!-- 卡片优先展示交友口号（最多 10 个）；无口号（虚拟人）回落到原 tags（如年龄） -->
          <view class="tags-row">
            <text v-for="tag in (user.slogans.length ? user.slogans : user.tags).slice(0, 10)" :key="tag" class="tag">{{ tag }}</text>
          </view>
          <view class="meta-row">
            <text class="status-text" :class="{ online: user.online === true }">
              {{ user.online === true ? '在线' : '离线' }}
            </text>
            <text class="region-text" v-if="user.region">{{ user.region }}</text>
          </view>
        </view>
        <button class="chat-btn" @click.stop="startChat(user)">聊天</button>
      </view>

      <StateBlock
        v-if="!loading && !loadError && filteredUsers.length === 0"
        state="empty"
        empty-icon="users"
        empty-text="暂无用户"
        fill
      />
    </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { useUserStore } from '../store/user-info'
import homeService from '../services/homeService'
import { virtualUserService } from '../services/virtualUserService'
import { STORAGE_KEYS, DEFAULT_AVATAR } from '../common/constants'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'

const router = useRouter()
// 默认必须是「全部」：此前默认「在线用户」，而列表 DTO 实际没有 online 字段，
// 过滤后恒为空，首页「交友」入口点进来永远显示「暂无用户」。
const activeTab = ref('all')
const loading = ref(false)
// 并发守卫：与 UI loading 解耦。silent 刷新不显示 loading，但仍需阻止并发请求
const requesting = ref(false)

const allUsers = ref([])

// 分类标签 = 全部 + 当前列表用户「交友口号」(slogans) 中热度最高的 10 个：
// 统计所有真实用户 slogans 出现次数，按热度降序取 Top10（虚拟人无口号，不参与统计）
const topTags = computed(() => {
  const count = new Map()
  allUsers.value.forEach(u => {
    (Array.isArray(u.slogans) ? u.slogans : []).forEach(t => {
      if (!t) return
      count.set(t, (count.get(t) || 0) + 1)
    })
  })
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
    .slice(0, 10)
    .map(([t]) => t)
})

// 口号标签（不含固定的「推荐」）：Top10 热度
const sloganTabs = computed(() => topTags.value.map(t => ({ key: t, label: t })))

const categoryTabs = computed(() => [
  { key: 'all', label: '推荐' },
  // 口号标签不带图标，纯文字更清爽
  ...topTags.value.map(t => ({ key: t, label: t }))
])

// 列表刷新后若当前选中标签已跌出 Top10，回到「全部」
watch(topTags, (tags) => {
  if (activeTab.value !== 'all' && !tags.includes(activeTab.value)) activeTab.value = 'all'
})

// 桌面端滚轮在标签栏上转为横向滚动 + 鼠标拖拽滚动。
// Vue 模板 @wheel 在浏览器里是 passive 监听，preventDefault 会被忽略；
// uni-app H5 里 <view> 的 ref 拿到的不是 DOM 元素，所以用 querySelector 获取。
let tabsScrollEl = null
const getTabsEl = () => tabsScrollEl

const onTabsWheel = (e) => {
  const el = getTabsEl()
  if (!el) return
  const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
  if (!delta) return
  el.scrollLeft += delta
  e.preventDefault()
}

// 鼠标拖拽横向滚动；位移超过 6px 视为拖拽，阻止随后的 click 误触发标签切换
let dragState = { down: false, startX: 0, startLeft: 0, moved: false }

const onTabsMouseDown = (e) => {
  const el = getTabsEl()
  if (!el) return
  dragState = { down: true, startX: e.clientX, startLeft: el.scrollLeft, moved: false }
}
const onTabsMouseMove = (e) => {
  if (!dragState.down) return
  const el = getTabsEl()
  if (!el) return
  const dx = e.clientX - dragState.startX
  if (Math.abs(dx) > 6) dragState.moved = true
  if (dragState.moved) el.scrollLeft = dragState.startLeft - dx
}
const onTabsMouseUp = () => { dragState.down = false }
// click 捕获阶段：拖拽刚结束时吞掉这次点击，避免误切换标签
const onTabsClickCapture = (e) => {
  if (dragState.moved) {
    e.stopPropagation()
    e.preventDefault()
    dragState.moved = false
  }
}

onMounted(() => {
  // 等 DOM 渲染完成后取元素
  setTimeout(() => {
    tabsScrollEl = document.querySelector('.chat-users-page .tabs-scroll')
    const el = tabsScrollEl
    if (el) {
      el.addEventListener('wheel', onTabsWheel, { passive: false })
      el.addEventListener('mousedown', onTabsMouseDown)
      el.addEventListener('click', onTabsClickCapture, true)
      window.addEventListener('mousemove', onTabsMouseMove)
      window.addEventListener('mouseup', onTabsMouseUp)
    }
  }, 0)
})

onUnmounted(() => {
  const el = getTabsEl()
  if (el) {
    el.removeEventListener('wheel', onTabsWheel)
    el.removeEventListener('mousedown', onTabsMouseDown)
    el.removeEventListener('click', onTabsClickCapture, true)
  }
  window.removeEventListener('mousemove', onTabsMouseMove)
  window.removeEventListener('mouseup', onTabsMouseUp)
  tabsScrollEl = null
})

const filteredUsers = computed(() => {
  const tab = activeTab.value
  if (tab === 'all') return allUsers.value
  return allUsers.value.filter(u => Array.isArray(u.slogans) && u.slogans.includes(tab))
})

// 交友列表 = 管理端「推荐管理-交友推荐」配置用户（/api/games/companions?scene=friend，
// 未配置时后端回落热榜：选好「交友口号」的用户与审核通过的搭子按热度取前 15）+ 虚拟人
// （/api/virtual-user）混合展示，两者归一成同一套卡片字段，界面上不做身份区分标记
const normalizeCompanion = (user) => ({
  key: `u-${user.userId || user.id}`,
  userId: user.userId || user.id,
  isVirtual: false,
  nickName: user.nickName || user.nickname || '用户',
  avatar: user.avatar || DEFAULT_AVATAR,
  // 后端 CompanionProfile 列表 DTO 返回 sex（0 保密/1 男/2 女）；online 缺失时按离线展示。
  gender: Number(user.sex) === 1 ? 'male' : (Number(user.sex) === 2 ? 'female' : (user.gender || 'unknown')),
  online: user.online === 1 || user.online === true ? true : ((user.online === 0 || user.online === false) ? false : null),
  isVip: user.vip === 1 || user.vip === true,
  tags: Array.isArray(user.tags) ? user.tags : [],
  // 交友口号：后端热榜 DTO 已下发（xn_user_pref.slogans），分类标签与过滤均以此为源
  slogans: Array.isArray(user.slogans) ? user.slogans : [],
  region: user.region || user.city || ''
})

const normalizeVirtualUser = (user) => ({
  key: `v-${user.id}`,
  userId: user.id,
  isVirtual: true,
  nickName: user.name || '虚拟人',
  avatar: user.avatar || DEFAULT_AVATAR,
  gender: Number(user.gender) === 1 ? 'male' : (Number(user.gender) === 2 ? 'female' : 'unknown'),
  online: Number(user.online_status) === 1,
  // 虚拟人没有 VIP 体系，统一按非 VIP 处理，避免出现无意义标签
  isVip: false,
  tags: [user.age ? `${user.age}岁` : ''].filter(Boolean),
  slogans: [],
  region: user.region || ''
})

// 接口返回可能是数组、{list} 或 {data:{list}}，统一取列表
const pickList = (res) => {
  const data = res && res.data !== undefined ? res.data : res
  if (Array.isArray(data)) return data
  return data && Array.isArray(data.list) ? data.list : []
}

const loadError = ref('')

const loadUsers = async (silent = false) => {
  // 模板 @click="loadUsers" 会把点击事件当首参传入，这里只认显式 true
  silent = silent === true
  if (requesting.value) return
  requesting.value = true
  if (!silent) loading.value = true
  if (!silent) loadError.value = ''

  const userStore = useUserStore()
  const rawToken = localStorage.getItem(STORAGE_KEYS.TOKEN)
  const storeToken = userStore.token
  const validToken = rawToken && rawToken !== 'undefined' && rawToken !== 'null' ? rawToken : storeToken

  if (!validToken) {
    loading.value = false
    router.replace('/login')
    return
  }

  try {
    // 两个接口互不阻塞：虚拟人接口失败时保留上次的虚拟人，不影响真实搭子渲染
    const [companionRes, virtualRes] = await Promise.allSettled([
      homeService.getRecommendCompanions({ page: 1, pageSize: 15, scene: 'friend' }),
      virtualUserService.getVirtualUsers({ pageSize: 100, status: 1 })
    ])
    const companionResult = companionRes.status === 'fulfilled' ? companionRes.value : null

    // 请求被浏览器中止（页面跳转/刷新导致，common.js 的 silentAbort 返回 null）：
    // 不是接口失败，保留上次列表、不写错误态，避免误显示「加载用户列表失败」
    if (companionRes.status === 'fulfilled' && companionRes.value === null) return

    if (companionResult && companionResult.code === 200 && companionResult.data) {
      loadError.value = ''
      const companions = pickList(companionResult).map(normalizeCompanion)
      const virtuals = virtualRes.status === 'fulfilled'
        ? pickList(virtualRes.value).map(normalizeVirtualUser)
        : allUsers.value.filter(u => u.isVirtual)
      allUsers.value = [...companions, ...virtuals]
    } else if (!silent || allUsers.value.length === 0) {
      allUsers.value = []
      loadError.value = (companionResult && companionResult.message) || '加载用户列表失败'
    }
  } catch (error) {
    // 静默刷新（返回本页）失败时保留旧列表；列表本就为空则仍展示错误态
    if (!silent || allUsers.value.length === 0) {
      allUsers.value = []
      loadError.value = error?.message || '网络异常，请稍后重试'
    }
    console.warn('加载用户列表失败:', error?.message)
  } finally {
    requesting.value = false
    if (!silent) loading.value = false
  }
}

const switchTab = (tabKey) => {
  activeTab.value = tabKey
}

// 虚拟人只有 AI 会话，没有公开主页；真实用户进个人主页
const onUserClick = (user) => {
  if (user.isVirtual) {
    router.push(`/ai-chat/${user.userId}`)
    return
  }
  router.push({ name: 'UserProfile', params: { id: user.userId } })
}

const startChat = (user) => {
  if (user.isVirtual) {
    router.push(`/ai-chat/${user.userId}`)
    return
  }
  router.push(`/chat-room/${user.userId}`)
}



// 返回用户列表页时静默刷新，不闪 loading、不重复首载
const refreshOnShow = () => {
  loadUsers(true)
}

onMounted(() => {
  loadUsers()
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
.chat-users-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  /* 与 global.css 的 .page-content 同口径：移动端内容通栏铺满（横向 0 留白），
     卡片/标签条贴边显示，内部留白由各自 padding 承担；
     此前用 var(--page-gutter) 会让交友页比首页/广场窄一圈 */
  padding: var(--space-sm) 0 0;
  box-sizing: border-box;
}

/* 类型 Tab：「推荐」固定 + 口号标签横向滑动 */
.category-tabs {
  display: flex;
  gap: var(--space-xs);
  /* 固定 45px 高，左右收紧为 8px，标签上下不再留白 */
  height: 45px;
  padding: 0 var(--space-xs);
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: var(--radius-md);
}

/* 可滑动区：flex:1 + min-width:0 才能正确溢出滚动 */
.tabs-scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: var(--space-xs);
  overflow-x: auto;
  /* 允许横向触摸滑动，防止被页面滚动手势吞掉 */
  touch-action: pan-x;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  /* 鼠标拖拽滚动时避免选中文字 */
  user-select: none;
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.tabs-scroll::-webkit-scrollbar {
  display: none;
}

.tab-item {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  /* 竖向居中：标签无图标时文字仍位于标签垂直中心 */
  justify-content: center;
  gap: var(--space-2xs);
  /* 标签热区 ≥44px，手指点选分类不再落在标签边缘外 */
  min-height: 44px;
  padding: var(--space-xs) var(--space-sm);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  color: var(--text-secondary);
  transition: color var(--duration-base) var(--ease-standard),
    border-color var(--duration-base) var(--ease-standard);
}

.tab-item.active {
  border-bottom-color: var(--color-primary);
  color: var(--color-primary);
}

.tab-item.active .tab-label {
  color: var(--color-primary);
  font-weight: 600;
}

.tab-label {
  font-size: var(--font-base);
  color: inherit;
  white-space: nowrap;
}

.user-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.user-item {
  display: flex;
  align-items: center;
  padding: 6px 8px 6px 6px;
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  cursor: pointer;
  transition: transform var(--duration-fast) var(--ease-standard);
}

.user-item:active {
  transform: scale(0.97);
}

.avatar-wrap {
  position: relative;
  flex: none;
  margin-right: var(--space-sm);
}

.avatar {
  width: 54px;
  height: 54px;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.online-dot {
  position: absolute;
  bottom: 1px;
  right: 1px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--color-online);
  border: 2px solid var(--surface, #fff);
}

.user-info {
  flex: 1;
  min-width: 0;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.nickname {
  font-size: 16px;
  font-weight: 400;
  color: var(--text-primary);
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gender-tag {
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
}

.gender-tag.male {
  background: rgba(102, 126, 234, 0.15);
  color: var(--color-primary);
}

.gender-tag.female {
  background: rgba(245, 87, 108, 0.15);
  color: #f5576c;
}

.vip-tag {
  font-size: 12px;
  color: var(--color-warning);
  background: rgba(245, 158, 11, 0.12);
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
}

.tags-row {
  display: flex;
  gap: 6px;
  margin-bottom: 4px;
  flex-wrap: wrap;
}

.tag {
  font-size: 12px;
  color: var(--color-primary);
  background: var(--bg-primary-soft);
  padding: 2px 8px;
  border-radius: 10px;
}

.meta-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.status-text {
  font-size: 12px;
  color: var(--text-secondary);
}

.status-text.online {
  color: #4cd964;
}

.region-text {
  font-size: 12px;
  color: var(--text-hint);
}

.chat-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  flex-shrink: 0;
  width: 64px;
  /* 聊天是列表主操作，热区抬到 44px（原 32px 在触屏上极易点偏） */
  height: 44px;
  /* uni-button 默认 line-height 约 2.56em，固定高度下文字会被顶到上沿；
     改为 flex 居中 + 单倍行高，文字才会垂直居中 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  background: var(--gradient-primary);
  border: none;
  border-radius: 22px;
  color: white;
  font-size: var(--font-base);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  margin-left: 10px;
  touch-action: manipulation;
}

.chat-btn:active {
  transform: scale(0.97);
}


.empty-icon {
  color: var(--text-muted);
  margin-bottom: 12px;
}

.empty-text {
  font-size: 14px;
  color: var(--text-muted);
}



/* 桌面端跟随首页通栏基准 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .header {
    padding: 14px 20px;
  }

  .user-list {
    padding: 12px 0;
  }
}
/* #endif */

/* #ifdef H5 */
@media (min-width: 1024px) {
  .header {
    padding: 14px 20px;
  }
}
/* #endif */

/* 移动端列表文字：昵称收敛到正文 14px，与标签/状态 12px、动作按钮 13px 保持同一节奏 */
@media (max-width: 767px) {
  .nickname {
    font-size: var(--font-base);
  }

  .chat-btn {
    font-size: var(--font-sm);
  }
}

/* 320 窄屏：头像 54 + 聊天按钮 64 后昵称只剩约 64px，改两行完整展示 */
@media (max-width: 359px) {
  .nickname {
    flex: 1 1 auto;
    min-width: 0;
    max-width: 100%;
    font-size: 14px;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    line-height: 1.3;
  }
}
</style>
