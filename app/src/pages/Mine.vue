<template>
  <PageLayout class="mine-page">
    <template #nav>
      <view class="user-info">
        <view
          class="avatar-frame"
          :style="avatarFrameStyle"
          role="button"
          tabindex="0"
          aria-label="编辑资料"
          @click="goEditProfile"
          @keydown.enter.prevent="goEditProfile"
        >
          <SafeImage
            mode="aspectFill"
            class="avatar"
            :src="userInfo.avatar"
            :fallback="userInfo.nickName || '用户'"
          />
        </view>
        <view class="info">
          <view class="name-row">
            <text class="nickname">{{ userInfo.nickName }}</text>
            <text class="vip-tag" v-if="userInfo.vip">VIP</text>
          </view>
          <text class="user-id">ID: {{ userInfo.userId }}</text>
        </view>
        <text
          class="edit-btn"
          role="button"
          tabindex="0"
          aria-label="资料编辑"
          @click="goEditProfile"
          @keydown.enter.prevent="goEditProfile"
        >
          <AppIcon name="edit" :size="16" />
          资料编辑
        </text>
      </view>
    </template>

    <view class="page-content">
      <section class="panel stats-panel">
        <view class="stats-row">
          <StatTile :value="userInfo.followCount" label="关注" @click="goFollows" />
          <StatTile :value="userInfo.fansCount" label="粉丝" @click="goFans" />
          <StatTile :value="userInfo.likeCount" label="获赞" @click="goLikes" />
          <StatTile :value="userInfo.visitorCount" label="访客" @click="goVisitors" />
        </view>
      </section>

      <section class="panel menu-panel">
        <view class="menu-grid">
          <MenuTile
            v-for="item in menuItems"
            :key="item.text"
            :icon="item.icon"
            :text="item.text"
            :badge="item.badge ? item.badge() : ''"
            :gold="!!item.gold"
            @click="onMenuClick(item)"
          />
        </view>
      </section>

      <section class="panel service-panel">
        <view class="service-item" role="button" @click="goCustomerService">
          <view class="service-icon">
            <AppIcon name="headphones" :size="22" />
          </view>
          <view class="service-info">
            <view class="service-name">在线客服</view>
            <view class="service-desc">为您解答各类问题</view>
          </view>
          <AppIcon name="chevron-right" :size="18" class="service-arrow" />
        </view>
      </section>
    </view>

    <PrivacySettingsModal v-model="showPrivacy" />
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onHide, onPageScroll, onShow, onUnload } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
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
import SafeImage from '@/components/SafeImage.vue'
import StatTile from '../components/ui/StatTile.vue'
import MenuTile from '../components/ui/MenuTile.vue'
import PrivacySettingsModal from '@/components/PrivacySettingsModal.vue'
import { useUserStore } from '../store/user-info'
import authService from '../services/authService'
import { DEFAULT_AVATAR } from '@/common/constants'

const router = useRouter()
const userStore = useUserStore()

const stats = ref({})
// 并发守卫：阻止 onMounted 首载与 onShow 静默刷新同时发起
const statsRequesting = ref(false)
// 刷新节流：H5 下窗口可见性每次变化都会触发 onShow，30s 内的静默刷新直接跳过，
// 避免短时间内重复打 stats 接口（首载不受此限制）
const STATS_REFRESH_MIN_INTERVAL = 30 * 1000
let lastStatsLoadedAt = 0

const userInfo = computed(() => ({
  userId: userStore.profile?.userId || 100001,
  nickName: userStore.profile?.nickName || '多客用户',
  avatar: userStore.profile?.avatar || DEFAULT_AVATAR,
  vip: userStore.isVip,
  balance: userStore.profile?.balance || 0,
  followCount: stats.value.followCount ?? userStore.profile?.followCount ?? 0,
  fansCount: stats.value.fansCount ?? userStore.profile?.fansCount ?? 0,
  likeCount: stats.value.likeCount ?? userStore.profile?.likeCount ?? 0,
  visitorCount: stats.value.visitorCount ?? 0
}))

const isCompanion = ref(false)
const avatarFrameStyle = ref({})
// 九宫格「隐私设置」入口：弹窗与持久化逻辑内聚在 PrivacySettingsModal 组件
const showPrivacy = ref(false)

// 九宫格配置：新增/改名/调序只改这里；
// to = 路由地址，action = 自定义行为（如打开隐私弹窗），badge = 右上角徽标文案
const menuItems = [
  { text: '我的钱包', icon: 'coins', to: '/wallet' },
  { text: '邀请有礼', icon: 'gift', to: '/invite-reward' },
  { text: '我的订单', icon: 'clipboard', to: '/my-order' },
  { text: '我的需求', icon: 'pin', to: '/my-demand' },
  { text: '我的服务', icon: 'star-filled', to: '/my-services' },
  { text: '申请服务', icon: 'target', to: '/companion-apply' },
  { text: '我的动态', icon: 'file-text', to: '/my-dynamic' },
  { text: '我的相册', icon: 'camera', to: '/my-album' },
  { text: '我的预约', icon: 'calendar', to: '/my-reserve' },
  { text: '我的举报', icon: 'alert', to: '/my-reports' },
  { text: 'VIP会员', icon: 'crown', to: '/vip-center', gold: true, badge: () => (userInfo.value.vip ? '' : '开通') },
  { text: '我的记录', icon: 'book', to: '/records-center' },
  { text: '隐私设置', icon: 'eye-off', action: () => { showPrivacy.value = true } },
  { text: '设置', icon: 'settings', to: '/settings' },
  // 推荐热门：按场景购买 1~12 小时置顶展示
  { text: '推荐热门', icon: 'flame', to: '/recommend-hot' }
]

const onMenuClick = (item) => {
  if (typeof item.action === 'function') {
    item.action()
    return
  }
  if (item.to) router.push(item.to)
}

const TAB_STATE_PATH = '/mine'
const tabOwnerId = () => userStore.profile?.userId || ''

// 主 Tab 用 reLaunch 切页会重建本页：优先恢复上次离开时的统计/装扮，避免骨架屏 + 滚动归零。
// 快照超过 30s 视为过期，恢复后仍静默刷新一次统计（见 tabState.TAB_STATE_FRESH_MS）。
const tabRestore = restoreTabState(TAB_STATE_PATH, tabOwnerId(), (snapshot) => {
  if (snapshot.stats && typeof snapshot.stats === 'object') stats.value = snapshot.stats
  if (snapshot.avatarFrameStyle && typeof snapshot.avatarFrameStyle === 'object') {
    avatarFrameStyle.value = snapshot.avatarFrameStyle
  }
  if (typeof snapshot.isCompanion === 'boolean') isCompanion.value = snapshot.isCompanion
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
    stats: stats.value,
    avatarFrameStyle: avatarFrameStyle.value,
    isCompanion: isCompanion.value
  })
  saveScrollTop(TAB_STATE_PATH, pageScrollTop)
}
onHide(saveTabSnapshot)
onUnload(saveTabSnapshot)

const loadVipItems = () => {
  try {
    const savedFrame = localStorage.getItem('selectedAvatarFrame')
    if (savedFrame) {
      const frame = JSON.parse(savedFrame)
      avatarFrameStyle.value = frame.style || {}
    }
  } catch {}
}

const goEditProfile = () => {
  router.push('/edit-profile')
}

const goFollows = () => router.push('/follows')
const goFans = () => router.push('/fans')
const goLikes = () => router.push('/likes-records')
const goVisitors = () => router.push('/visitors-records')
const goCustomerService = () => router.push('/customer-service')

const loadStats = async () => {
  if (statsRequesting.value) return
  statsRequesting.value = true
  try {
    const res = await authService.getUserStats()
    // getUserStats 走 silentAbort：超时 / 页面跳转中止时返回 null，
    // 此时必须保留上一次统计，不能把关注/粉丝/获赞/访客当成空数据清零
    if (!res) return
    const data = res.data || res
    lastStatsLoadedAt = Date.now()
    stats.value = {
      followCount: Number(data.followCount) || 0,
      fansCount: Number(data.fansCount) || 0,
      likeCount: Number(data.likeCount) || 0,
      visitorCount: Number(data.visitorCount) || 0
    }
  } catch (error) {
    console.error('加载个人统计失败:', error)
  } finally {
    statsRequesting.value = false
  }
}

// 返回个人中心时静默刷新统计与本地装扮（关注/粉丝等可能在其它页面变化）
const refreshOnShow = () => {
  loadVipItems()
  // 30s 节流：只节流统计请求，本地装扮读取无成本仍每次执行
  if (Date.now() - lastStatsLoadedAt < STATS_REFRESH_MIN_INTERVAL) return
  loadStats()
}

onMounted(() => {
  if (tabRestore.restored) {
    // 统计/装扮已由快照渲染，等挂载后再恢复滚动位置（restoreScrollTop 内部会补两次重试）
    restoreScrollTop(restoredScrollTop)
    // 快照统计为空对象（上次加载失败）时不锁死空态：仍静默拉一次
    if (tabRestore.needRefresh || !stats.value || Object.keys(stats.value).length === 0) refreshOnShow()
    return
  }
  loadVipItems()
  loadStats()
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
</script>

<style scoped>
/* 内容壳口径（留白 / 模块间距）统一由 global.css 的 .page-content 提供 */

/* 仅「我的」页：顶部导航行高单独 55px，不联动其他页面（其他页仍走 PageLayout 的 56px） */
@media (max-width: 767px) {
  .mine-page :deep(.page-nav-inner) {
    height: 55px;
    min-height: 55px;
  }
}

.panel {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
  overflow: hidden;
}

.user-info {
  display: flex;
  align-items: center;
  /* 撑满导航行宽度，edit-btn 的 margin-left:auto 才能贴到最右 */
  flex: 1;
  min-width: 0;
  gap: var(--space-md);
}

.avatar-frame {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  transition: transform var(--duration-slow) var(--ease-standard);
}

.avatar {
  width: 52px;
  height: 52px;
  border-radius: var(--radius-md);
  object-fit: cover;
  cursor: pointer;
}

.info {
  flex: 1;
  /* 允许收窄：昵称截断而不是挤压右侧编辑按钮 */
  min-width: 0;
}

.name-row {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  margin-bottom: var(--space-2xs);
  min-width: 0;
}

.nickname {
  font-size: var(--font-2xl);
  font-weight: 700;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex-shrink: 1;
  min-width: 0;
}

.vip-tag {
  flex: none;
  background: var(--gradient-gold);
  color: #fff;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
  font-weight: 600;
}

.user-id {
  font-size: var(--font-sm);
  /* 导航标题文字色由 global.css 统一覆盖，这里只控制层级色 */
  color: var(--text-muted);
  opacity: 0.9;
}

.edit-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  flex: none;
  white-space: nowrap;
  margin-left: auto;
  cursor: pointer;
  padding: var(--space-xs) var(--space-sm);
  border-radius: var(--radius-pill);
  /* 次级按钮：主色浅底，与渐变主按钮区分层级 */
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  font-size: var(--font-sm);
  font-weight: 500;
  transition: transform var(--duration-base) var(--ease-standard),
    opacity var(--duration-fast) var(--ease-standard);
}

/* 抵消父级 zoom：图标自身缩放还原为 1，净效果随胶囊一起 0.8，与文字同比例 */
.edit-btn .app-icon {
  zoom: 1;
}

.edit-btn:active {
  transform: scale(0.97);
}

.stats-panel {
  /* 按检查器口径收紧：高度基准 50px、左右 4px、上下 0、上下 -2px 外边距。
     用 min-height 而非固定 height：四格内容实际约 54px，固定高度会让
     hover/active 背景被 .panel 的 overflow:hidden 裁掉底部几个像素。 */
  min-height: 50px;
  padding: 0 4px;
  margin: -2px 0;
}

.stats-row {
  display: flex;
  align-items: stretch;
}

/* 「我的」页统计数字：14px / 400（只作用于本页，
   RecordsCenter 等其他使用 StatTile 的页面保持原口径） */
.stats-row :deep(.stat-num) {
  font-size: 14px;
  font-weight: 400;
}

/* 分隔线：由容器统一控制，StatTile 自身不关心在哪个位置 */
.stats-row > *:not(:first-child) {
  border-left: 1px solid var(--divider);
}

.menu-panel {
  padding: var(--space-2xs) 0;
}

.menu-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
  /* 最小高度 480px：5 行内容实际约 484px，固定 height 会让最后一行
     底部内边距与 hover 背景被卡片 overflow:hidden 裁掉；改为随内容自适应 */
  min-height: 480px;
  box-sizing: border-box;
}

.service-panel {
  height: 60px;
  padding: 0 var(--space-md);
}

.service-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  height: 60px;
  padding: var(--space-xs) 0;
  cursor: pointer;
  transition: opacity var(--duration-fast) var(--ease-standard);
}

.service-item:active {
  opacity: 0.7;
}

.service-icon {
  width: 44px;
  height: 44px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--gradient-primary-soft);
  color: var(--color-primary);
  border-radius: var(--radius-md);
}

.service-info {
  flex: 1;
  min-width: 0;
}

.service-name {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 2px;
}

.service-desc {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.service-arrow {
  flex: none;
  color: var(--text-hint);
}

/* #ifdef H5 */
@media (min-width: 768px) {
  /* 桌面端三个面板通栏铺满：去掉圆角/阴影/边框，
     与 Wallet.vue 的 balance-card 桌面端通栏基准保持一致 */
  .panel {
    border-radius: 0;
    box-shadow: none;
    border: none;
  }

  .nickname {
    font-size: var(--font-xl);
  }

  .edit-btn {
    padding: var(--space-2xs) var(--space-sm);
  }
}
/* #endif */

/* 320 窄屏：昵称与 VIP/编辑按钮同排时宽度不足，改为 18px 两行展示，避免名字被截断 */
@media (max-width: 359px) {
  .nickname {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 18px;
    line-height: 1.25;
    max-width: 100%;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
}

/* 移动端昵称字号 14px（桌面端 18px）；放在窄屏规则之后，保持全移动端口径一致 */
@media (max-width: 767px) {
  .nickname {
    font-size: var(--font-base);
  }

  .service-name {
    font-size: var(--font-xs);
  }

  /* 统计格固定 80px 宽并整体居中（仅「我的」页，RecordsCenter 等其他 StatTile 页面不受影响） */
  .stats-row {
    justify-content: center;
  }

  .stats-row :deep(.stat-item) {
    /* 基准 80px，窄屏（如 320）可等比收窄，避免 4×80 超出面板产生挤压/重叠 */
    flex: 0 1 80px;
    width: 80px;
    min-width: 0;
    /* 去掉圆角：分隔线改为直线上/下贯穿，避免相邻格圆角描边看起来相互叠压 */
    border-radius: 0;
  }
}
</style>
