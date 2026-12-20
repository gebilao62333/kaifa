<template>
  <PageLayout>
    <template #nav>
      <NavBar title="推荐热门" />
    </template>

    <view class="content">
      <section class="balance-card">
        <view class="balance-head">
          <text class="balance-label">当前金币</text>
          <text class="balance-hint">每小时单价 × 购买时长 = 实扣金币</text>
        </view>
        <view class="balance-value">
          {{ formatCoins(balance) }}
          <text class="balance-unit">{{ currencyUnit }}</text>
        </view>
      </section>

      <SectionPanel v-if="activeBoosts.length" title="进行中的热门">
        <view class="active-item" v-for="item in activeBoosts" :key="item.id">
          <view class="active-main">
            <text class="active-scene">{{ item.sceneLabel }}</text>
            <text class="active-desc">{{ item.hours }}小时 · 剩余 {{ formatRemain(item.remainSeconds) }}</text>
          </view>
          <text class="active-coins">{{ formatCoins(item.coins) }} {{ currencyUnit }}</text>
        </view>
      </SectionPanel>

      <SectionPanel title="选择推荐场景">
        <view class="scene-grid">
          <view
            v-for="item in scenes"
            :key="item.scene"
            class="scene-tile"
            :class="{ active: selectedScene === item.scene }"
            role="button"
            tabindex="0"
            :aria-label="item.label"
            @click="selectScene(item.scene)"
            @keydown.enter.prevent="selectScene(item.scene)"
          >
            <AppIcon :name="sceneIcon(item.scene)" :size="24" class="scene-icon" />
            <text class="scene-name">{{ item.label }}</text>
            <text class="scene-price">每小时 {{ formatCoins(item.perHourCoins) }} 金币</text>
          </view>
        </view>
      </SectionPanel>

      <SectionPanel title="选择时长">
        <view class="duration-grid">
          <view
            v-for="item in currentDurations"
            :key="item.hours"
            class="duration-chip"
            :class="{ active: selectedHours === item.hours }"
            role="button"
            tabindex="0"
            :aria-label="item.hours + '小时'"
            @click="selectHours(item.hours)"
            @keydown.enter.prevent="selectHours(item.hours)"
          >
            <text class="duration-hours">{{ item.hours }}小时</text>
            <text class="duration-coins">{{ formatCoins(item.coins) }}金币</text>
          </view>
        </view>
        <view class="summary">
          <text class="summary-rate">每小时 {{ formatCoins(currentPerHour) }} 金币</text>
          <text class="summary-total">合计 {{ formatCoins(totalCoins) }} 金币</text>
        </view>
      </SectionPanel>

      <view
        class="submit-btn"
        :class="{ disabled: submitting || !scenes.length }"
        role="button"
        tabindex="0"
        aria-label="确认上热门"
        @click="submit"
        @keydown.enter.prevent="submit"
      >
        {{ submitting ? '提交中...' : `确认上热门（${formatCoins(totalCoins)} 金币）` }}
      </view>
      <text class="submit-hint">确认后立即扣除金币，热门生效期内你的卡片会置顶到对应推荐位</text>
    </view>
  </PageLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import AppIcon from '@/components/AppIcon.vue'
import recommendBoostService from '../services/recommendBoostService'
import { toast } from '../composables/useToast'

const scenes = ref([])
const currencyUnit = ref('金币')
const balance = ref(0)
const activeBoosts = ref([])
const selectedScene = ref('recommend')
const selectedHours = ref(1)
const loading = ref(false)
const submitting = ref(false)

const currentScene = computed(() => scenes.value.find(item => item.scene === selectedScene.value) || null)
const currentDurations = computed(() => (currentScene.value ? currentScene.value.durations : []))
const currentPerHour = computed(() => (currentScene.value ? currentScene.value.perHourCoins : 0))
// 总价只用服务端下发的档位价格，前端不做乘法，避免与后端计价口径漂移
const totalCoins = computed(() => {
  const hit = currentDurations.value.find(item => item.hours === selectedHours.value)
  return hit ? Number(hit.coins) || 0 : 0
})

const formatCoins = (n) => {
  const num = Number(n) || 0
  return Number.isInteger(num) ? String(num) : num.toFixed(2)
}

const formatRemain = (seconds) => {
  const total = Math.max(0, Number(seconds) || 0)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours > 0) return minutes > 0 ? `${hours}小时${minutes}分` : `${hours}小时`
  return minutes > 0 ? `${minutes}分钟` : '不足1分钟'
}

const sceneIcon = (scene) => ({
  recommend: 'flame',
  friend: 'star-filled',
  offline: 'pin',
  online: 'target'
}[scene] || 'flame')

const load = async () => {
  if (loading.value) return
  loading.value = true
  try {
    const res = await recommendBoostService.getOptions()
    if (!res) return
    const data = res.data || res
    scenes.value = Array.isArray(data.scenes) ? data.scenes : []
    currencyUnit.value = data.currencyUnit || '金币'
    balance.value = Number(data.balance) || 0
    activeBoosts.value = Array.isArray(data.activeBoosts) ? data.activeBoosts : []
    if (scenes.value.length && !scenes.value.some(item => item.scene === selectedScene.value)) {
      selectedScene.value = scenes.value[0].scene
    }
    if (!currentDurations.value.some(item => item.hours === selectedHours.value)) {
      selectedHours.value = currentDurations.value.length ? currentDurations.value[0].hours : 1
    }
  } catch (e) {
    toast.error('加载推荐热门信息失败')
  } finally {
    loading.value = false
  }
}

const selectScene = (scene) => {
  selectedScene.value = scene
}

const selectHours = (hours) => {
  selectedHours.value = hours
}

const submit = async () => {
  if (submitting.value || !scenes.value.length) return
  if (!currentScene.value) {
    toast.error('请先选择推荐场景')
    return
  }
  if (totalCoins.value <= 0) {
    toast.error('该场景暂未开放上热门')
    return
  }
  if (balance.value < totalCoins.value) {
    toast.error('金币不足，请先充值')
    return
  }
  submitting.value = true
  try {
    const res = await recommendBoostService.create({
      scene: selectedScene.value,
      hours: selectedHours.value
    })
    if (!res) return
    toast.success(`上热门成功，已生效 ${selectedHours.value} 小时`)
    await load()
  } catch (e) {
    toast.error(e && e.message ? e.message : '上热门失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  load()
})

// 首次 onShow 与 onMounted 同时发生，跳过首帧；之后从其它页返回时静默刷新余额与进行中记录
let firstShow = true
onShow(() => {
  if (firstShow) {
    firstShow = false
    return
  }
  load()
})
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
}

.balance-card {
  padding: var(--space-lg);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
  background: linear-gradient(135deg, #fff7e6 0%, #ffe9c7 100%);
}

.balance-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
}

.balance-label {
  font-size: 13px;
  color: #8a5a00;
}

.balance-hint {
  font-size: 11px;
  color: #b07a1f;
}

.balance-value {
  margin-top: var(--space-sm);
  font-size: 28px;
  font-weight: 700;
  color: #b25e00;
}

.balance-unit {
  font-size: 13px;
  font-weight: 400;
  margin-left: 4px;
}

.active-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-md) 0;
  border-bottom: 1px solid var(--border);
}

.active-item:last-child {
  border-bottom: none;
}

.active-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.active-scene {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.active-desc {
  font-size: 12px;
  color: var(--text-secondary);
}

.active-coins {
  font-size: 13px;
  color: #b25e00;
}

.scene-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--space-md);
}

.scene-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: var(--space-lg) var(--space-sm);
  border-radius: var(--radius-md, 10px);
  border: 1.5px solid var(--border);
  background: var(--card-bg, #fff);
  cursor: pointer;
  transition: all var(--duration-fast, 0.15s) ease;
}

.scene-tile.active {
  border-color: var(--primary, #ff6b35);
  background: rgba(255, 107, 53, 0.06);
}

.scene-icon {
  color: var(--text-secondary);
}

.scene-tile.active .scene-icon {
  color: var(--primary, #ff6b35);
}

.scene-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.scene-price {
  font-size: 11px;
  color: var(--text-secondary);
}

.duration-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--space-sm);
}

.duration-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: var(--space-sm) 0;
  border-radius: var(--radius-sm, 8px);
  border: 1px solid var(--border);
  background: var(--card-bg, #fff);
  cursor: pointer;
}

.duration-chip.active {
  border-color: var(--primary, #ff6b35);
  background: rgba(255, 107, 53, 0.06);
}

.duration-hours {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.duration-coins {
  font-size: 10px;
  color: var(--text-secondary);
}

.duration-chip.active .duration-hours,
.duration-chip.active .duration-coins {
  color: var(--primary, #ff6b35);
}

.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--space-md);
  padding-top: var(--space-md);
  border-top: 1px dashed var(--border);
}

.summary-rate {
  font-size: 12px;
  color: var(--text-secondary);
}

.summary-total {
  font-size: 15px;
  font-weight: 700;
  color: var(--primary, #ff6b35);
}

.submit-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 46px;
  border-radius: 23px;
  background: var(--primary, #ff6b35);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.submit-btn.disabled {
  opacity: 0.6;
  pointer-events: none;
}

.submit-hint {
  margin-top: calc(-1 * var(--space-sm));
  text-align: center;
  font-size: 11px;
  color: var(--text-secondary);
}
</style>
