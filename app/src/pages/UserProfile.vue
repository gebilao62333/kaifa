<template>
  <PageLayout>
    <template #nav>
      <NavBar title="用户资料" />
    </template>

    <view class="profile-header">
      <view class="user-info-top">
        <view class="avatar-frame" :style="avatarFrameStyle">
          <SafeImage class="avatar" :src="user.avatar" alt="" :fallback="user.name" mode="aspectFill" />
        </view>
        <view class="info-right">
          <view class="name-row">
            <text class="name">{{ user.name }}</text>
            <text class="vip-tag" v-if="user.vip">VIP</text>
          </view>
          <view class="signature">{{ user.signature }}</view>
          <view class="id">ID: {{ user.id }}</view>
        </view>
      </view>
    </view>

    <view class="stats-row">
      <view class="stat-item">
        <view class="num">{{ user.follows }}</view>
        <view class="label">关注</view>
      </view>
      <view class="divider"></view>
      <view class="stat-item">
        <view class="num">{{ user.fans }}</view>
        <view class="label">粉丝</view>
      </view>
      <view class="divider"></view>
      <view class="stat-item">
        <view class="num">{{ user.likes }}</view>
        <view class="label">获赞</view>
      </view>
    </view>

    <view class="content">
      <view class="action-bar">
        <button class="follow-btn" :class="{ followed: isFollowed }" @click="toggleFollow">
          {{ isFollowed ? '已关注' : '+ 关注' }}
        </button>
        <button class="chat-btn" @click="goChat"><AppIcon name="message" :size="16" /> 私信</button>
        <button class="reserve-btn" @click="openReserve"><AppIcon name="calendar" :size="16" /> 预约</button>
      </view>

      <view class="section">
        <view class="section-title">基本信息</view>
        <view class="info-grid">
          <view class="info-item">
            <text class="key">性别</text>
            <text class="value">{{ user.gender === 'male' ? '男' : user.gender === 'female' ? '女' : '保密' }}</text>
          </view>
          <view class="info-item">
            <text class="key">年龄</text>
            <text class="value">{{ user.age }}岁</text>
          </view>
          <view class="info-item">
            <text class="key">身高</text>
            <text class="value">{{ user.height }}cm</text>
          </view>
          <view class="info-item">
            <text class="key">地区</text>
            <text class="value">{{ user.region }}</text>
          </view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">服务状态</view>
        <view class="service-status">
          <view class="service-item" :class="{ active: user.onlineService }">
            <AppIcon name="monitor" :size="28" class="service-icon" />
            <text class="service-name">线上服务</text>
            <text class="service-badge">{{ user.onlineService ? '已开通' : '未开通' }}</text>
          </view>
          <view class="service-item" :class="{ active: user.offlineService }">
            <AppIcon name="map-pin" :size="28" class="service-icon" />
            <text class="service-name">线下服务</text>
            <text class="service-badge">{{ user.offlineService ? '已开通' : '未开通' }}</text>
          </view>
        </view>
      </view>

      <view class="section hobby-section">
        <view class="section-title">兴趣爱好</view>
        <view class="tags-list hobby-tags">
          <text class="tag" v-for="(tag, i) in user.tags" :key="i">{{ tag }}</text>
        </view>
      </view>

      <view class="section" v-if="user.slogans.length">
        <view class="section-title">交友口号</view>
        <view class="tags-list">
          <text class="tag" v-for="(slogan, i) in user.slogans" :key="i">「{{ slogan }}」</text>
        </view>
      </view>

      <view class="section games-section">
        <view class="section-title">擅长游戏</view>
        <view class="game-list">
          <view class="game-card" v-for="(game, i) in user.games" :key="i">
            <view class="game-name">{{ game.name }}</view>
            <view class="game-level">{{ game.level }}</view>
          </view>
        </view>
      </view>

      <view class="section">
        <view class="section-title">相册</view>
        <view class="photo-grid">
          <SafeImage class="photo" v-for="(photo, i) in user.photos.slice(0, 4)" :key="i" :src="photo" alt="" @click="viewPhoto(photo, i)" :fallback="user.name" mode="aspectFill" />
        </view>
      </view>
    </view>

    <ReserveModal
      v-if="showReserve"
      :visible="showReserve"
      :companion="reserveCompanion"
      @close="showReserve = false"
      @submit="handleReserveSubmit"
    />
  </PageLayout>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter, useRoute } from '@/common/route'
import { DEFAULT_AVATAR } from '@/common/constants'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '@/components/AppIcon.vue'
import ReserveModal from '../components/ReserveModal.vue'
import reserveService from '../services/reserveService'
import authService from '../services/authService'
import gamesService from '../services/gamesService'
import { albumService } from '../services/albumService'
import { toast } from '../composables/useToast'
import SafeImage from '../components/SafeImage.vue'

const router = useRouter()
const route = useRoute()

const avatarFrameStyle = ref({})

const loadVipItems = () => {
  try {
    const savedFrame = localStorage.getItem('selectedAvatarFrame')
    if (savedFrame) {
      const frame = JSON.parse(savedFrame)
      avatarFrameStyle.value = frame.style || {}
    }
  } catch {}
}

const isFollowed = ref(false)

const user = ref({
  id: '',
  avatar: DEFAULT_AVATAR,
  name: '',
  vip: false,
  signature: '',
  follows: 0,
  fans: 0,
  likes: 0,
  gender: '',
  age: null,
  height: null,
  region: '',
  onlineService: false,
  offlineService: false,
  price: 0,
  gameId: 0,
  tags: [],
  slogans: [],
  games: [],
  photos: []
})

const toggleFollow = async () => {
  const uid = Number(user.value.id)
  if (!uid) return
  const next = !isFollowed.value
  try {
    if (next) await authService.follow(uid)
    else await authService.unfollow(uid)
    isFollowed.value = next
  } catch (e) {
    toast.error(e.message || '操作失败')
  }
}

const goChat = () => {
  router.push({ name: 'ChatRoom', params: { id: user.value.id } })
}

const showReserve = ref(false)

const reserveCompanion = computed(() => ({
  id: user.value.id,
  name: user.value.name,
  avatar: user.value.avatar,
  game: user.value.games?.[0]?.name || '',
  onlineService: user.value.onlineService === true,
  offlineService: !!user.value.offlineService,
  offlineLocation: user.value.region || '',
  price: Number(user.value.price) || 0
}))

const openReserve = () => {
  showReserve.value = true
}

// 价格由服务端按搭子定价重新计算，客户端不再提交 price
const handleReserveSubmit = async (data, done) => {
  try {
    const res = await reserveService.createReserve({
      companionId: Number(data.companionId),
      gameId: Number(data.gameId) || 0,
      date: data.date,
      time: data.startTime,
      endTime: data.endTime,
      duration: data.duration,
      remark: data.remark,
      serviceType: data.serviceType,
      offlineLocation: data.offlineLocation
    })

    if (res?.code === 200 || res?.code === 201) {
      toast.success('预约成功，等待对方确认')
      showReserve.value = false
    } else {
      toast.error(res?.message || '预约失败')
    }
  } catch (err) {
    toast.error(err.message || '预约失败，请稍后重试')
  } finally {
    done?.()
  }
}

const loadUser = async () => {
  const id = Number(route.params.id)
  if (!id) return
  try {
    const res = await gamesService.getCompanionDetail(id)
    const d = res?.data || {}
    user.value = {
      ...user.value,
      id: d.userId || id,
      name: d.nickname || '',
      avatar: d.avatar || DEFAULT_AVATAR,
      signature: d.signature || '',
      region: d.city || '',
      gender: d.gender === 1 ? 'male' : d.gender === 2 ? 'female' : 'unknown',
      age: d.age || null,
      fans: d.fansCount || 0,
      tags: Array.isArray(d.tags) ? d.tags : [],
      // 详情接口返回 serviceType（online/offline）；旧字段 offlineService 仅作兼容
      onlineService: d.serviceType ? d.serviceType !== 'offline' : !!d.gameId,
      offlineService: d.serviceType ? d.serviceType === 'offline' : !!d.offlineService,
      price: Number(d.servicePrice) || 0,
      gameId: Number(d.gameId) || 0
    }
    // 统计头卡（关注/粉丝/获赞）来自服务端计数，详情接口本身不返回
    try {
      const statsRes = await authService.getUserStats(id)
      const s = statsRes?.data || {}
      user.value.follows = Number(s.followCount) || 0
      user.value.fans = Number(s.fansCount) || 0
      user.value.likes = Number(s.likeCount) || 0
    } catch (e) { /* 统计失败不影响资料展示 */ }
    // 交友口号在 profileExtra（公开字段），搭子详情接口不返回，随 /api/user/get 单独拉取
    try {
      const infoRes = await authService.getUserInfo(id)
      const info = infoRes?.data?.user || infoRes?.data || {}
      const slogans = info.profileExtra?.slogans
      user.value.slogans = Array.isArray(slogans) ? slogans : []
    } catch (e) { /* 口号拉取失败不影响资料展示 */ }
    // 擅长游戏：用详情 gameId 映射分类名称
    try {
      const catRes = await gamesService.getCategories()
      const catData = catRes?.data !== undefined ? catRes.data : catRes
      const list = Array.isArray(catData) ? catData : (catData?.list || [])
      const game = list.find(g => Number(g.gameId || g.id) === Number(d.gameId))
      if (game) user.value.games = [{ name: game.gameName || game.name, level: '主玩' }]
    } catch (e) { /* 分类失败不影响资料展示 */ }
    // U-13：公开相册
    try {
      const albumRes = await albumService.getUserPhotos(id)
      const albumData = albumRes?.data || {}
      user.value.photos = (albumData.list || []).map(item => item.url).filter(Boolean)
    } catch (e) { /* 相册失败不影响资料展示 */ }
  } catch (e) {
    // 回退到通用用户接口
    try {
      const res = await authService.getUserInfo(id)
      const d = res?.data?.user || res?.data || {}
      if (d && (d.userId || d.id)) {
        user.value = {
          ...user.value,
          id: d.userId || d.id,
          name: d.nickname || d.nickName || '',
          avatar: d.avatar || DEFAULT_AVATAR,
          signature: d.signature || d.description || d.dec || '',
          region: d.city || d.region || ''
        }
      }
    } catch (e2) { /* 静默 */ }
  }
  try {
    const fr = await authService.checkFollowStatus(id)
    const v = fr?.data?.isFollow ?? fr?.data?.isFollowed
    if (v !== undefined) isFollowed.value = !!v
  } catch (e) { /* 静默 */ }
}

// 从关注/粉丝/聊天等页返回时静默刷新资料与关注态、本地装扮选择，
// 不重走 onMounted 里的访问上报，也不加整页 loading
const refreshOnShow = () => {
  loadVipItems()
  loadUser()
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
  loadVipItems()
  loadUser()
  // 记录一次主页访问（用于「访客记录」）
  const visitId = Number(route.params.id)
  if (visitId) authService.visitUser(visitId).catch(() => {})
})

const viewPhoto = (url, index) => {
  const urls = (user.value.photos || []).filter(Boolean)
  if (typeof uni !== 'undefined' && typeof uni.previewImage === 'function') {
    uni.previewImage({
      urls: urls.length ? urls : [url],
      current: url,
      fail: () => toast.info('图片预览失败，请稍后重试')
    })
    return
  }
  // 非 uni 环境（旧浏览器）保留带序号的兜底提示
  toast.info(`查看第 ${index + 1} 张图片：${url}`)
}
</script>

<style scoped>
/* 导航结构由 NavBar 提供，本页无需额外导航样式 */
/* 用户主页返回按钮单独缩小为 30×30，不影响其他页面的全局 44px 口径 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

.profile-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0;
}

.user-info-top {
  display: flex;
  align-items: center;
  padding: 20px 20px 16px 30px;
  flex: 1 1 auto;
  min-width: 260px;
}

.avatar {
  width: 100px;
  height: 100px;
  border-radius: 10px;
  object-fit: cover;
}

.avatar-frame {
  width: 100px;
  height: 100px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-frame .avatar {
  width: 92px;
  height: 92px;
  border-radius: 8px;
  border: none;
}

.info-right {
  margin-left: 16px;
  flex: 1;
  min-width: 0;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.name {
  font-size: var(--font-xl);
  font-weight: 400;
  color: var(--text-primary, #222222);
}

.vip-tag {
  background: linear-gradient(135deg, #ff6b6b, #ee5a24);
  color: white;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: bold;
}

.signature {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 4px;
}

.id {
  font-size: 12px;
  color: var(--text-muted);
}

.stats-row {
  display: flex;
  background: var(--surface, #fff);
  padding: 16px 20px;
  gap: 10px;
}

.stat-item {
  flex: 1;
  text-align: center;
}

.stat-item .num {
  font-size: 22px;
  font-weight: bold;
  color: var(--text-primary);
}

.stat-item .label {
  font-size: 13px;
  color: var(--text-muted);
}

.divider {
  width: 1px;
  background: var(--surface-sunken, #f0f0f0);
}

.content {
  padding: 12px var(--page-gutter) 0;
}

.action-bar {
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
  padding-left: 10px;
  padding-right: 10px;
}

.action-bar button {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px;
  border-radius: 15px;
  border: none;
  font-size: var(--font-base);
  font-weight: 600;
  color: #fff;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  /* 禁止文字折行：窄屏下宁可收起装饰图标，也不要「立即/下单」拆成两行 */
  white-space: nowrap;
}

/* 窄屏（≤430，手机阶梯上沿）四个按钮平分一行时，「图标 + 4 个字」放不下：
   隐藏装饰图标并收紧内边距，保证按钮单行且高度一致 */
@media (max-width: 430px) {
  .action-bar {
    gap: 8px;
  }

  .action-bar button {
    padding: 12px 8px;
    font-size: 14px;
  }

  .action-bar button :deep(.app-icon) {
    display: none;
  }
}

.action-bar button:active {
  opacity: 0.7;
}

/* 统一多巴胺色块：高饱和纯色 + 白字，不再混用渐变与白底描边 */
.follow-btn {
  background: #ff5c8a;
}

.follow-btn.followed {
  background: #17b059;
  color: #ffffff;
  box-shadow: none;
}

.chat-btn {
  background: #12cbc4;
}

.reserve-btn {
  background: #ff9f43;
}

.section {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin: 12px 0 0;
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 12px;
}

/* 兴趣爱好卡片固定 68px 高：纵向留白与标题下间距同步收紧，避免内容被裁切 */
.section.hobby-section {
  height: 68px;
  padding: 10px var(--space-md);
}

.section.hobby-section .section-title {
  margin-bottom: 10px;
}

/* 擅长游戏卡片单独收紧：上间距 6px，纵向 8px、左右 0，游戏卡直接顶到卡片内边 */
.section.games-section {
  margin-top: 6px;
  padding: 8px 0;
}

.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.info-item .key {
  font-size: 12px;
  color: var(--text-muted);
}

.info-item .value {
  font-size: 14px;
  color: var(--text-primary);
}

.service-status {
  display: flex;
  gap: 12px;
}

.service-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16px;
  background: var(--surface-sunken, #f8f8f8);
  border-radius: 12px;
  border: 2px solid transparent;
  transition: all 0.2s;
}

.service-item.active {
  /* 已开通：整块填充与「关注」按钮一致的红色块 + 白字，与未开通的灰色块形成明确区分
     （原写法 border-color 取渐变值是无效 CSS，边框从未生效，这里一并去掉） */
  background: #ff5c8a;
  border-color: transparent;
  box-shadow: 0 6px 16px rgba(255, 92, 138, 0.3);
}

.service-icon {
  margin-bottom: 8px;
  color: #bbb;
}

.service-name {
  font-size: 13px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.service-badge {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 10px;
  background: var(--surface-sunken, #e5e5e5);
  color: var(--text-muted);
}

.service-item.active .service-icon {
  color: #fff;
}

.service-item.active .service-badge {
  background: rgba(255, 255, 255, 0.22);
  color: white;
}

.service-item.active .service-name {
  color: #fff;
}

.tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tags-list .tag {
  padding: 6px 14px;
  background: var(--gradient-primary);
  color: white;
  font-size: 13px;
  border-radius: 16px;
}

/* 兴趣爱好标签单独定为 22px 高：纵向留白收到 4px，配合 14px 行高刚好填满，避免文字溢出 */
.tags-list.hobby-tags .tag {
  height: 22px;
  padding: 4px 14px;
}

.game-list {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.game-card {
  /* 不再用 flex:1 撑满整行：单个游戏时按内容宽度显示，最多占半行，
     多个游戏时每行两个自动换行，长名字不会互相挤压 */
  flex: 0 0 auto;
  min-width: 100px;
  max-width: calc(50% - 5px);
  box-sizing: border-box;
  background: linear-gradient(135deg, #f093fb, #f5576c);
  padding: 12px;
  border-radius: 12px;
  text-align: center;
}

.game-name {
  font-size: 14px;
  color: white;
  font-weight: 500;
  margin-bottom: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.game-level {
  font-size: 12px;
  color: rgba(255,255,255,0.9);
}

.photo-grid {
  display: grid;
  /* 按最小 100px 自动排布：移动端每行 3 张，桌面端容器变宽时自动增加列数，
     不会因三列平分把每张图撑到 200px 高 */
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 8px;
}

.photo {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 8px;
  object-fit: cover;
  cursor: pointer;
}
/* 移动端：区块标题 14px、操作按钮 13px、服务名 12px */
@media (max-width: 767px) {
  .section-title {
    font-size: var(--font-base);
  }

  .action-bar button {
    font-size: var(--font-sm);
  }

  .service-name {
    font-size: var(--font-xs);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .profile-header {
    gap: 24px;
  }

  .user-info-top {
    padding: 20px 0 16px 10px;
    flex: 0 0 auto;
  }

  .stats-row {
    padding: 16px 0;
  }

  .content {
    padding: 12px 0 0;
  }
}
</style>
