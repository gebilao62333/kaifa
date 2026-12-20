<template>
  <PageLayout>
    <template #nav>
      <NavBar title="隐身访问" />
    </template>

    <view class="content">
      <section class="intro-card">
        <view class="intro-icon"><AppIcon name="ghost" :size="40" /></view>
        <view class="intro-text">
          <view class="intro-title">隐身模式</view>
          <view class="intro-desc">开启后，您可以悄悄浏览其他用户的主页和动态，对方不会收到访客通知</view>
        </view>
      </section>

      <SectionPanel title="隐身设置">
        <ToggleRow
          name="隐身访问"
          desc="开启后浏览他人主页不留下访客记录"
          :model-value="settings.stealth"
          @update:model-value="toggleSetting('stealth')"
        />
        <ToggleRow
          name="隐藏在线状态"
          desc="在线时对其他用户显示为离线"
          :model-value="settings.hideOnline"
          :disabled="!settings.stealth"
          @update:model-value="toggleSetting('hideOnline')"
        />
        <ToggleRow
          name="隐身浏览动态"
          desc="浏览动态时不会出现在访客列表"
          :model-value="settings.stealthBrowse"
          :disabled="!settings.stealth"
          @update:model-value="toggleSetting('stealthBrowse')"
        />
        <ToggleRow
          name="屏蔽通知提醒"
          desc="隐身期间屏蔽所有访客相关通知"
          :model-value="settings.muteNotify"
          :disabled="!settings.stealth"
          @update:model-value="toggleSetting('muteNotify')"
        />
      </SectionPanel>

      <SectionPanel title="隐身说明">
        <view class="info-list">
          <view class="info-item" v-for="(note, index) in notes" :key="index">
            <AppIcon :name="note.ok ? 'check-circle' : 'x-circle'" :size="16" :class="note.ok ? 'ok' : 'no'" />
            <text class="info-text">{{ note.text }}</text>
          </view>
        </view>
      </SectionPanel>

      <SectionPanel title="VIP 专属权益">
        <view class="vip-level-list">
          <view class="vip-level-item" :class="{ achieved: isVip }" v-for="item in vipItems" :key="item.name">
            <view class="vip-level-left">
              <AppIcon :name="item.icon" :size="20" class="vip-level-icon" />
              <text class="vip-level-name">{{ item.name }}</text>
            </view>
            <text class="vip-level-tag">VIP</text>
          </view>
        </view>
        <view class="vip-level-hint" v-if="!isVip">开通 VIP 解锁全部隐身功能</view>
      </SectionPanel>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, reactive, watch, nextTick, onMounted } from 'vue'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import ToggleRow from '../components/ui/ToggleRow.vue'
import AppIcon from '@/components/AppIcon.vue'
import userPrefService from '../services/userPrefService'
import { toast } from '../composables/useToast'
import storage from '../common/storage'
import { useUserStore } from '../store/user-info'

// 用户体系二元化：四项隐身功能均为 VIP 专属，身份取自登录用户
const userStore = useUserStore()
const isVip = ref(false)

const settings = reactive({
  stealth: false,
  hideOnline: false,
  stealthBrowse: false,
  muteNotify: false
})

// 说明清单与 VIP 权益清单改为配置驱动，模板只负责渲染
const notes = [
  { ok: true, text: '访客列表不会出现您的记录' },
  { ok: true, text: '动态浏览量仍会计入' },
  { ok: false, text: '私信和评论仍然可见' },
  { ok: false, text: '对方主动搜索仍可找到您' }
]

const vipItems = [
  { icon: 'ghost', name: '隐身访问' },
  { icon: 'moon', name: '隐藏在线状态' },
  { icon: 'glasses', name: '隐身浏览动态' },
  { icon: 'volume-x', name: '屏蔽通知提醒' }
]

const loadSettings = () => {
  try {
    const saved = storage.getItem('stealthSettings')
    if (saved) {
      const parsed = JSON.parse(saved)
      Object.assign(settings, parsed)
    }
  } catch {}
}

// 服务端回填期间抑制 watch，避免「拉取 → 覆盖本地值 → 立刻再 POST 一次」的重复写入
let hydrating = false

// 服务端已确认的状态：被服务端拒绝（如非 VIP）时用它回滚，
// 否则开关会停在“看起来已生效”的位置，与刷新后的真实状态不一致
let confirmedSettings = { ...settings }

const saveSettings = async () => {
  const pending = { ...settings }
  storage.setItem('stealthSettings', JSON.stringify(pending))
  // VIP 门槛等服务端拒绝原因要让用户看到，网络类错误保持静默
  try {
    await userPrefService.save({ stealthSettings: pending })
    confirmedSettings = pending
  } catch (e) {
    if (e?.status === 422) {
      toast.show(e.message)
      // 回滚会再次触发 watch，用 hydrating 抑制，避免「回滚 → 保存 → 再回滚」循环
      hydrating = true
      Object.assign(settings, confirmedSettings)
      await nextTick()
      hydrating = false
    }
  }
}

const loadPref = async () => {
  hydrating = true
  try {
    const res = await userPrefService.get()
    const prefs = res?.data?.data || {}
    if (prefs.stealthSettings) Object.assign(settings, prefs.stealthSettings)
    confirmedSettings = { ...settings }
  } catch (e) { /* 静默 */ }
  await nextTick()
  hydrating = false
}

onMounted(() => {
  isVip.value = userStore.isVip
  loadPref()
})

// 总开关关闭时联动关闭子项，避免留下「隐身已关但子项仍开」的矛盾状态
const toggleSetting = (key) => {
  if (key === 'stealth') {
    settings.stealth = !settings.stealth
    if (!settings.stealth) {
      settings.hideOnline = false
      settings.stealthBrowse = false
      settings.muteNotify = false
    }
    return
  }
  if (!settings.stealth) return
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

.info-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.info-item {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
}

.info-item .ok {
  flex: none;
  color: var(--color-success);
}

.info-item .no {
  flex: none;
  color: var(--color-danger);
}

.info-text {
  font-size: var(--font-base);
  color: var(--text-secondary);
}

.vip-level-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  margin-bottom: var(--space-sm);
}

.vip-level-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
  transition: background-color var(--duration-base) var(--ease-standard);
}

.vip-level-item.achieved {
  background: var(--bg-primary-soft);
}

.vip-level-left {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

.vip-level-icon {
  flex: none;
  color: var(--color-primary);
}

.vip-level-name {
  font-size: var(--font-base);
  color: var(--text-primary);
}

.vip-level-tag {
  flex: none;
  font-size: var(--font-xs);
  font-weight: 600;
  padding: 3px var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--border-strong);
  color: var(--text-muted);
}

.vip-level-item.achieved .vip-level-tag {
  background: var(--gradient-primary);
  color: #fff;
}

.vip-level-hint {
  font-size: var(--font-sm);
  color: var(--text-muted);
  text-align: center;
  padding-top: var(--space-sm);
  border-top: 1px solid var(--divider);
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
