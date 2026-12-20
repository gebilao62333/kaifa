<template>
  <PageLayout>
    <template #nav>
      <NavBar title="优先匹配" />
    </template>

    <view class="content">
      <section class="intro-card">
        <view class="intro-icon"><AppIcon name="zap" :size="40" /></view>
        <view class="intro-text">
          <view class="intro-title">优先匹配特权</view>
          <view class="intro-desc">VIP用户享有优先匹配权，订单将被优先推送，匹配速度更快</view>
        </view>
      </section>

      <SectionPanel title="当前状态">
        <template #action>
          <text class="status-badge" :class="{ active: priorityEnabled }">{{ priorityEnabled ? '已开启' : '未开启' }}</text>
        </template>
        <view class="status-body">
          <view class="status-row">
            <text class="row-label">优先队列</text>
            <text class="row-value">{{ priorityEnabled && queuePosition !== null ? `第 ${queuePosition} 位` : '—' }}</text>
          </view>
          <view class="status-row">
            <text class="row-label">预计匹配时间</text>
            <text class="row-value highlight">{{ priorityEnabled && avgMatchTime ? avgMatchTime : '—' }}</text>
          </view>
          <view class="status-row">
            <text class="row-label">本月优先匹配</text>
            <text class="row-value">{{ priorityEnabled && monthMatchCount !== null ? `${monthMatchCount} 次` : '—' }}</text>
          </view>
        </view>
      </SectionPanel>

      <SectionPanel title="匹配设置">
        <ToggleRow
          name="优先推送"
          desc="下单后优先推送给优质搭子"
          :model-value="settings.priorityPush"
          @update:model-value="toggleSetting('priorityPush')"
        />
        <ToggleRow
          name="智能推荐"
          desc="根据偏好智能匹配最佳搭子"
          :model-value="settings.smartRecommend"
          @update:model-value="toggleSetting('smartRecommend')"
        />
        <ToggleRow
          name="自动接单"
          desc="优先匹配的订单自动确认"
          :model-value="settings.autoAccept"
          @update:model-value="toggleSetting('autoAccept')"
        />
        <ToggleRow
          name="同城优先"
          desc="优先匹配同城搭子"
          :model-value="settings.sameCity"
          @update:model-value="toggleSetting('sameCity')"
        />
      </SectionPanel>

      <SectionPanel title="数据统计">
        <template #action>
          <text class="stats-hint">统计接入后展示，当前不展示推测数据</text>
        </template>
        <view class="stats-grid">
          <view class="stat-card" v-for="item in statCards" :key="item.label">
            <AppIcon :name="item.icon" :size="28" class="stat-icon" :class="item.tone" />
            <text class="stat-value">{{ item.value === null ? '—' : item.value }}</text>
            <text class="stat-label">{{ item.label }}</text>
          </view>
        </view>
      </SectionPanel>

      <SectionPanel title="身份权益对比">
        <view class="compare-item active">
          <view class="compare-left">
            <text class="compare-level">普通用户</text>
            <text class="compare-desc">标准匹配，按下单顺序排队</text>
          </view>
          <text class="compare-check"></text>
        </view>
        <view class="compare-item" :class="{ active: isVip }">
          <view class="compare-left">
            <text class="compare-level">VIP</text>
            <text class="compare-desc">优先推送 · 智能推荐 · 同城优先</text>
          </view>
          <text class="compare-check"><AppIcon v-if="isVip" name="check" :size="20" /></text>
        </view>
      </SectionPanel>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import ToggleRow from '../components/ui/ToggleRow.vue'
import AppIcon from '@/components/AppIcon.vue'
import userPrefService from '../services/userPrefService'
import { toast } from '../composables/useToast'
import storage from '../common/storage'
import { useUserStore } from '../store/user-info'

// VIP 身份必须取自登录用户；此前写死等级导致未开通用户也显示已开启。
// 用户体系二元化后只有「普通用户 / VIP」，vip===1 即为 VIP。
const userStore = useUserStore()
const isVip = ref(false)
// 真实统计接口尚未提供：全部保持 null，页面显示 “—”，不再编造第 3 位/30 秒/94%。
const queuePosition = ref(null)
const avgMatchTime = ref(null)
const monthMatchCount = ref(null)
const totalPriorityOrders = ref(null)
const avgResponseTime = ref(null)
const matchSuccessRate = ref(null)
const totalMatched = ref(null)

const settings = reactive({
  priorityPush: true,
  smartRecommend: true,
  autoAccept: false,
  sameCity: true
})

const priorityEnabled = computed(() => isVip.value && (
  settings.priorityPush || settings.smartRecommend || settings.autoAccept || settings.sameCity
))

// 四宫格统计改为配置驱动：无数据时统一显示 “—”
const statCards = computed(() => [
  { icon: 'zap', tone: 'warning', label: '优先订单', value: totalPriorityOrders.value },
  { icon: 'calendar', tone: 'primary', label: '平均响应', value: avgResponseTime.value === null ? null : `${avgResponseTime.value}s` },
  { icon: 'check-circle', tone: 'success', label: '匹配成功率', value: matchSuccessRate.value === null ? null : `${matchSuccessRate.value}%` },
  { icon: 'trophy', tone: 'warning', label: '累计匹配', value: totalMatched.value }
])

const syncVipStatus = () => {
  const profile = userStore.profile || {}
  isVip.value = Number(profile.vip) === 1
}

const loadSettings = () => {
  try {
    const saved = storage.getItem('priorityMatchingSettings')
    if (saved) {
      const parsed = JSON.parse(saved)
      Object.assign(settings, parsed)
    }
  } catch {}
}

const saveSettings = () => {
  storage.setItem('priorityMatchingSettings', JSON.stringify(settings))
  // 优先匹配为 VIP 专属权益，服务端拒绝时必须让用户看到原因
  userPrefService.save({ priorityMatchingSettings: { ...settings } })
    .catch((e) => { if (e?.status === 422) toast.show(e.message) })
}

// 服务端回填期间抑制 watch，避免「拉取 → 覆盖本地值 → 立刻再 POST 一次」的重复写入
let hydrating = false

const loadPref = async () => {
  hydrating = true
  try {
    const res = await userPrefService.get()
    const prefs = res?.data?.data || {}
    if (prefs.priorityMatchingSettings) Object.assign(settings, prefs.priorityMatchingSettings)
  } catch (e) { /* 静默 */ }
  await nextTick()
  hydrating = false
}

onMounted(() => {
  syncVipStatus()
  loadPref()
})

const toggleSetting = (key) => {
  settings[key] = !settings[key]
}

loadSettings()

watch(settings, () => {
  if (hydrating) return
  saveSettings()
}, { deep: true })
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.intro-card {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  background: var(--gradient-primary);
  border-radius: var(--card-radius, 12px);
  padding: var(--space-md);
  box-shadow: var(--shadow-primary-btn);
}

.intro-icon {
  flex: none;
  color: #fff;
}

.intro-text {
  flex: 1;
  min-width: 0;
}

.intro-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: #fff;
  margin-bottom: var(--space-2xs);
}

.intro-desc {
  font-size: var(--font-sm);
  color: rgba(255, 255, 255, 0.82);
  line-height: 1.6;
}

.status-badge {
  flex: none;
  font-size: var(--font-xs);
  font-weight: 600;
  padding: var(--space-2xs) var(--space-sm);
  border-radius: var(--radius-pill);
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.status-badge.active {
  background: var(--color-success-soft);
  color: var(--color-success);
}

.status-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.row-label {
  font-size: var(--font-base);
  color: var(--text-secondary);
}

.row-value {
  font-size: var(--font-base);
  font-weight: 500;
  color: var(--text-primary);
}

.row-value.highlight {
  color: var(--color-success);
  font-weight: 600;
}

.stats-hint {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-sm);
}

.stat-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2xs);
  padding: var(--space-md);
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
  text-align: center;
}

.stat-icon.warning {
  color: var(--color-warning);
}

.stat-icon.primary {
  color: var(--color-primary);
}

.stat-icon.success {
  color: var(--color-success);
}

.stat-value {
  font-size: var(--font-2xl);
  font-weight: 700;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.stat-label {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.compare-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
  transition: background-color var(--duration-base) var(--ease-standard);
}

.compare-item + .compare-item {
  margin-top: var(--space-xs);
}

.compare-item.active {
  background: var(--bg-primary-soft);
}

.compare-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.compare-level {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
}

.compare-desc {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.compare-check {
  flex: none;
  width: 28px;
  text-align: center;
  color: var(--border-strong);
}

.compare-item.active .compare-check {
  color: var(--color-success);
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>
