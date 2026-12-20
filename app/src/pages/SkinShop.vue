<template>
  <view class="skin-shop-page">
    <view class="header">
      <view class="back-btn" aria-label="返回" @click="goBack">
        <AppIcon name="chevron-left" :size="18" />
      </view>
      <text class="title">装扮商城</text>
      <text class="balance-display">
        <AppIcon class="balance-icon" name="coins" :size="16" />
        <text class="balance-value">{{ userBalance }}</text>
      </text>
    </view>

    <view class="tabs" role="tablist">
      <view
        v-for="tab in typeTabs"
        :key="tab.value"
        class="tab-item"
        :class="{ active: activeTab === tab.value }"
        role="tab"
        @click="activeTab = tab.value"
      >{{ tab.label }}</view>
    </view>

    <view class="content">
      <!-- 三类预览形态不同，但卡片骨架一致：只按 Tab 切换预览区，不再复制三份网格 -->
      <view class="skin-grid">
        <view
          class="skin-card"
          v-for="item in currentList"
          :key="item.id"
          :class="{ owned: item.owned, using: item.using }"
          role="button"
          @click="actionItem(item)"
        >
          <view v-if="activeTab === 'theme'" class="theme-preview" :style="{ background: item.bg }">
            <view class="theme-preview-item" :style="{ background: item.primary }"></view>
            <view class="theme-preview-item sm" :style="{ background: item.secondary }"></view>
          </view>
          <view v-else-if="activeTab === 'bubble'" class="bubble-preview" :style="item.style">
            <text class="bubble-text">{{ item.preview }}</text>
          </view>
          <view v-else class="skin-preview" :style="item.style">
            <image mode="aspectFill" class="skin-avatar" :src="demoAvatar" alt="" />
          </view>

          <view class="skin-name">{{ item.name }}</view>
          <view class="skin-tag" v-if="item.using">使用中</view>
          <view class="skin-tag owned-tag" v-else-if="item.owned">已拥有</view>
          <view class="skin-price" v-else-if="!item.vipOnly">
            <AppIcon class="price-icon" name="coins" :size="14" />
            <text>{{ item.price }}</text>
          </view>
          <view class="skin-price vip-price" v-else>
            <text>VIP 专属</text>
          </view>
        </view>
      </view>

      <StateBlock
        v-if="currentList.length === 0"
        state="empty"
        empty-icon="sparkles"
        empty-text="该类装扮暂未上架"
      />
    </view>

    <view class="toast" v-if="toast.show">{{ toast.message }}</view>
  </view>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { DEFAULT_AVATAR } from '@/common/constants'
import AppIcon from '@/components/AppIcon.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import skinService from '../services/skinService'
import { confirm } from '../composables/useConfirm'
import { applyLegacySkinSelection } from '../utils/skinBridge'

// Tab 与列表的映射：模板只关心「当前 Tab 的那一列」
const typeTabs = [
  { value: 'frame', label: '头像框' },
  { value: 'bubble', label: '聊天气泡' },
  { value: 'theme', label: '主题皮肤' }
]

const router = useRouter()

const userBalance = ref(0)
const demoAvatar = ref(DEFAULT_AVATAR)
const activeTab = ref('frame')
const busy = ref(false)

const toast = reactive({ show: false, message: '' })

const showToast = (msg) => {
  toast.message = msg
  toast.show = true
  setTimeout(() => { toast.show = false }, 2000)
}

// 审计 H-6：装扮目录、价格、VIP 门槛、所有权与扣款金额全部由服务端决定。
// 此前这里硬编码四个目录、把 owned/using 快照连同客户端自报的 spend 发给 /api/user/pref，
// 抓包改 spend=0 即可白拿任意装扮；现在组件只认 GET /api/user/skins 的返回，也不再写本地所有权缓存。
const frameList = ref([])
const bubbleList = ref([])
const themeList = ref([])

const LISTS = { frame: frameList, bubble: bubbleList, theme: themeList }

const currentList = computed(() => LISTS[activeTab.value]?.value || [])

const renderGroups = (payload) => {
  const groups = { frame: [], bubble: [], theme: [] }
  const items = Array.isArray(payload.items) ? payload.items : []
  items.forEach((item) => {
    const group = groups[item.type]
    if (!group) return
    // 展示资源（style / icon / preview / bg 等）随目录一起下发，摊平后模板无需变化
    group.push({ ...item.assets, ...item })
  })
  Object.keys(groups).forEach((type) => { LISTS[type].value = groups[type] })
  // C-3：进入商城时把服务端「使用中」同步成历史页面读的 localStorage 展示态，
  // 避免在其它设备/会话买过的装扮，本机聊天页、我的、用户主页仍显示旧装扮。
  Object.keys(LISTS).forEach((type) => {
    LISTS[type].value.forEach((item) => {
      if (item.using) applyLegacySkinSelection(item)
    })
  })
  if (payload.balance != null) userBalance.value = Number(payload.balance) || 0
}

const loadSkins = async () => {
  try {
    const res = await skinService.list()
    const payload = (res && res.data) || {}
    renderGroups(payload)
  } catch (e) {
    showToast(e.message || '装扮列表加载失败')
  }
}

onMounted(loadSkins)

// 从其它页面返回时以服务端为准重拉所有权/使用中状态与余额，避免展示旧快照
const refreshOnShow = () => {
  loadSkins()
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

// 服务端是唯一事实来源：四类共用一个「使用中」位，成功后按回传刷新视图，
// 下次进页面仍以 GET /api/user/skins 为准。
const markUsed = (skinId) => {
  Object.keys(LISTS).forEach((type) => {
    LISTS[type].value.forEach((item) => {
      item.using = item.id === skinId
      if (item.id === skinId) item.owned = true
    })
  })
}

// 余额与 VIP 都不做本地预判：本地值可能已过期，判定权交给服务端，
// 用户看到的是服务端给出的真实原因（需要开通 VIP / 金币不足）。
const actionItem = async (item) => {
  if (busy.value || item.using) return
  const wasOwned = !!item.owned
  busy.value = true
  try {
    // 购买是不可逆扣费，先二次确认；已拥有后的「切换」与 VIP 专属/免费项不弹，避免打扰
    const price = Number(item.price) || 0
    if (!wasOwned && !item.vipOnly && price > 0) {
      const ok = await confirm({
        title: '确认购买',
        content: `「${item.name}」需 ${price} 金币\n余额 ${userBalance.value} → ${userBalance.value - price}`,
        confirmText: `确认支付 ${price} 金币`
      })
      if (!ok) return
    }
    const res = wasOwned
      ? await skinService.use(item.id)
      : await skinService.purchase(item.id)
    const payload = (res && res.data) || {}
    markUsed(payload.skin && payload.skin.id ? payload.skin.id : item.id)
    // C-3：切换成功后同步历史页面的 localStorage 展示态（frame）
    applyLegacySkinSelection(item)
    if (payload.balance != null) userBalance.value = Number(payload.balance) || 0
    if (payload.charged > 0) showToast(`购买成功，已切换至「${item.name}」`)
    else if (!wasOwned) showToast(`已获得「${item.name}」`)
    else showToast(`已切换至「${item.name}」`)
  } catch (e) {
    showToast(e.message || '操作失败')
  } finally {
    busy.value = false
  }
}

const goBack = () => {
  router.back()
}
</script>

<style scoped>
.skin-shop-page {
  min-height: 100vh;
  min-height: 100dvh;
  background-color: var(--surface-sunken, #f2f3f7);
  /* 与 BottomNav 共用高度变量（含实心底栏内边距与 iPhone 安全区） */
  padding-bottom: calc(var(--bottom-nav-height) + var(--bottom-nav-safe) + 24px);
}

.header {
  position: sticky;
  top: 0;
  z-index: 100;

  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  background: var(--gradient-primary);
}

.back-btn {
  display: flex;
  align-items: center;
  color: #fff;
  cursor: pointer;
}

.title {
  font-size: var(--font-xl);
  font-weight: 700;
  color: #fff;
}

.balance-display {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  background: rgba(255, 255, 255, 0.2);
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
}

.balance-icon {
  display: inline-flex;
  color: var(--color-gold);
}

.balance-value {
  font-size: var(--font-base);
  font-weight: 600;
  color: #fff;
  font-variant-numeric: tabular-nums;
}

/* 三类装扮是固定三项，用等分下划线标签而非横滑胶囊 */
.tabs {
  display: flex;
  background: var(--surface, #fff);
  border-bottom: 1px solid var(--divider);
}

.tab-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  /* 分类 Tab 热区 44px */
  min-height: 44px;
  padding: 0 var(--space-xs);
  font-size: var(--font-base);
  color: var(--text-secondary);
  position: relative;
  cursor: pointer;
  white-space: nowrap;
  touch-action: manipulation;
  transition: color var(--duration-base) var(--ease-standard);
}

.tab-item.active {
  color: var(--color-primary);
  font-weight: 600;
}

.tab-item.active::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 40px;
  height: 3px;
  background: var(--gradient-primary);
  border-radius: 2px;
}

.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.skin-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-sm);
}

.skin-card {
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  padding: var(--space-md);
  text-align: center;
  border: 2px solid var(--border);
  cursor: pointer;
  position: relative;
  transition: border-color var(--duration-base) var(--ease-standard),
    background-color var(--duration-base) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

@media (hover: hover) {
  .skin-card:hover {
    border-color: var(--border-strong);
  }
}

.skin-card:active {
  transform: scale(0.97);
}

.skin-card.using {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.skin-preview,
.theme-preview {
  width: 80px;
  margin: 0 auto var(--space-xs);
  display: flex;
  align-items: center;
  justify-content: center;
}

.skin-preview {
  height: 80px;
}

.skin-avatar {
  width: 74px;
  height: 74px;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.skin-name {
  font-size: var(--font-base);
  color: var(--text-primary);
  font-weight: 500;
  margin-bottom: var(--space-2xs);
}

.skin-tag {
  display: inline-block;
  font-size: var(--font-xs);
  font-weight: 600;
  padding: 3px var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--gradient-primary);
  color: #fff;
}

.skin-tag.owned-tag {
  background: var(--surface-sunken, #e5e5e5);
  color: var(--text-muted);
}

.skin-price {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: var(--font-sm);
  font-weight: 600;
  color: var(--color-price);
}

.price-icon {
  display: inline-flex;
}

.skin-price.vip-price {
  color: var(--color-gold);
}

.bubble-preview {
  display: inline-flex;
  max-width: 100%;
  margin-bottom: var(--space-xs);
}

.bubble-text {
  font-size: var(--font-sm);
}

.theme-preview {
  height: 56px;
  border-radius: var(--radius-md);
  gap: var(--space-2xs);
  padding: var(--space-xs);
}

.theme-preview-item {
  width: 24px;
  height: 24px;
  border-radius: 6px;
}

.theme-preview-item.sm {
  width: 20px;
  height: 20px;
  border-radius: 4px;
}

.toast {
  position: fixed;
  bottom: 120px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.75);
  color: white;
  font-size: 14px;
  padding: 12px 24px;
  border-radius: 10px;
  z-index: 1000;
  animation: fadeInUp 0.3s ease;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}
/* 移动端分段 Tab 统一 0.8 缩放口径：等分宽度不整体 zoom，
   只按 --ui-scale 缩高度、内边距与字号（与我的订单/派单大厅视觉一致） */
@media (max-width: 767px) {
  .tab-item {
    min-height: calc(44px * var(--ui-scale));
    padding: 0 calc(var(--space-xs) * var(--ui-scale));
    font-size: calc(var(--font-sm) * var(--ui-scale));
  }

  .skin-name {
    font-size: var(--font-xs);
  }
}

/* 旧版 App.vue 的 route-shell 会给所有非全屏页做 PC 居中；本页没有用 PageLayout，这里补上 */
/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .skin-shop-page {
    position: relative;
  }

  .content {
    padding: 12px 0;
  }
}
/* #endif */
</style>
