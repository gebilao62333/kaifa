<template>
  <PageLayout>
    <template #nav>
      <NavBar title="申请服务" />
    </template>

    <view class="service-tabs" role="tablist">
      <button 
        :class="['tab-btn', { active: activeTab === 'online' }]" 
        @click="activeTab = 'online'"
      >
        <AppIcon name="monitor" :size="20" class="tab-icon" />
        <text class="tab-text">线上搭子</text>
      </button>
      <button 
        :class="['tab-btn', { active: activeTab === 'offline' }]" 
        @click="activeTab = 'offline'"
      >
        <AppIcon name="runner" :size="20" class="tab-icon" />
        <text class="tab-text">线下搭子</text>
      </button>
    </view>

    <!-- 管理后台「暂停业务申请」开启时：提示并禁止勾选协议/选择服务/提交申请 -->
    <view class="apply-status-bar" v-if="applyPaused">
      <text class="apply-status-dot paused"></text>
      <view class="apply-status-main">
        <text class="apply-status-text">业务申请已暂停，暂不接受新的入驻申请</text>
      </view>
    </view>

    <view class="selection-tip">
      <view class="selection-text">请阅读协议后再选择服务</view>
      <!-- uni-app H5 下原生 checkbox 会被编译成 text input，改用自定义勾选框 -->
      <view class="agreement-container">
        <view class="agreement-item">
          <view
            :id="activeTab + '-register-agreement'"
            :class="['agreement-checkbox', { checked: currentAgreement.agreeRegister }]"
            role="checkbox"
            :aria-checked="currentAgreement.agreeRegister"
            @click="toggleAgreement('agreeRegister')"
          >
            <AppIcon v-if="currentAgreement.agreeRegister" name="check" :size="12" />
          </view>
          <text class="agreement-label" @click="toggleAgreement('agreeRegister')">
            同意<text class="agreement-link">用户注册协议</text>
          </text>
        </view>
        <view class="agreement-item">
          <view
            :id="activeTab + '-privacy-agreement'"
            :class="['agreement-checkbox', { checked: currentAgreement.agreePrivacy }]"
            role="checkbox"
            :aria-checked="currentAgreement.agreePrivacy"
            @click="toggleAgreement('agreePrivacy')"
          >
            <AppIcon v-if="currentAgreement.agreePrivacy" name="check" :size="12" />
          </view>
          <text class="agreement-label" @click="toggleAgreement('agreePrivacy')">
            <text class="agreement-link">隐私保护政策</text>
          </text>
        </view>
        <view class="agreement-item">
          <view
            :id="activeTab + '-minor-agreement'"
            :class="['agreement-checkbox', { checked: currentAgreement.agreeMinor }]"
            role="checkbox"
            :aria-checked="currentAgreement.agreeMinor"
            @click="toggleAgreement('agreeMinor')"
          >
            <AppIcon v-if="currentAgreement.agreeMinor" name="check" :size="12" />
          </view>
          <text class="agreement-label" @click="toggleAgreement('agreeMinor')">
            <text class="agreement-link">未成年人保护</text>
          </text>
        </view>
      </view>
    </view>

    <view class="service-content" v-show="activeTab === 'online'">
      <view class="agreement-hint" v-if="!isAgreementAccepted">
        <AppIcon name="lock" :size="14" />
        <text>勾选上方 3 个协议后即可选择服务</text>
      </view>
      <OnlineCompanion v-model="selectedOnlineIds" @change="onOnlineServicesChange" :status-map="onlineCardStatusMap" :class="{ 'disabled-content': !isAgreementAccepted || applyPaused }" />
    </view>

    <view class="service-content" v-show="activeTab === 'offline'">
      <view class="agreement-hint" v-if="!isAgreementAccepted">
        <AppIcon name="lock" :size="14" />
        <text>勾选上方 3 个协议后即可选择服务</text>
      </view>
      <OfflineCompanion v-model="selectedOfflineIds" @change="onOfflineServicesChange" :class="{ 'disabled-content': !isAgreementAccepted || applyPaused }" />
    </view>

    <!-- 统一申请入口：线上/线下选择跨 Tab 共存，一次性提交所有已选 -->
    <view class="apply-actions" v-if="totalSelectedCount > 0 && isAgreementAccepted && !applyPaused">
      <view class="apply-summary" v-if="hasBothTypes">
        已选线上 {{ selectedOnlineIds.length }} 项 + 线下 {{ selectedOfflineIds.length }} 项，将分别提交审核
      </view>
      <button class="confirm-btn" @click="openApplyModal">{{ applyBtnText }}</button>
    </view>

    <CenterModal
      :model-value="showCompanionModal"
      title="申请认证"
      :teleport="false"
      :close-on-mask="false"
      overlay-class="modal-overlay apply-modal-overlay"
      box-class="modal-content apply-modal"
      @update:model-value="!$event && closeCompanionModal()"
    >
      <OnlineApplyForm
        v-if="selectedService?.category === 'online'"
        v-model="formData"
        :is-recording="isRecording"
        :record-duration="recordDuration"
        :audio-playing="audioPlaying"
        @open-picker="openPicker"
        @image-upload="handleImageUpload"
        @toggle-recording="toggleRecording"
        @delete-audio="deleteAudio"
        @toggle-audio-play="toggleAudioPreview"
        @submit="submitForm"
      />
      <OfflineApplyForm
        v-else
        v-model="formData"
        :is-recording="isRecording"
        :record-duration="recordDuration"
        :audio-playing="audioPlaying"
        @open-picker="openPicker"
        @image-upload="handleImageUpload"
        @toggle-recording="toggleRecording"
        @delete-audio="deleteAudio"
        @toggle-audio-play="toggleAudioPreview"
        @submit="submitForm"
      />
    </CenterModal>

    <CenterModal
      :model-value="showCityPicker || showLevelPicker || showSkillPicker || showZonePicker || showPositionPicker || showTypePicker"
      :title="pickerTitle"
      :teleport="false"
      overlay-class="modal-overlay"
      box-class="modal-content picker-modal"
      @update:model-value="!$event && closeAllPickers()"
    >
      <view class="picker-list">
        <view
          v-for="item in pickerOptions"
          :key="item.value"
          :class="['picker-item', { active: getPickerValue() === item.value }]"
          role="button"
          @click="selectPickerItem(item)"
        >
          {{ item.label }}
        </view>
      </view>
    </CenterModal>

    <CenterModal
      :model-value="showDetailModal"
      title="搭子详情"
      :teleport="false"
      overlay-class="modal-overlay"
      box-class="modal-content detail-modal"
      @update:model-value="!$event && closeDetailModal()"
    >
      <view class="detail-body" v-if="selectedCompanion">
          <view class="detail-header">
            <view class="detail-avatar-wrap">
              <SafeImage mode="aspectFill" :src="selectedCompanion.avatar" :fallback="selectedCompanion.nickname || selectedCompanion.name || '搭子'" class="detail-avatar" />
              <text v-if="selectedCompanion.isOnline" class="online-dot"></text>
            </view>
            <view class="detail-info">
              <view class="detail-name">
                {{ selectedCompanion.nickName }}
                <text v-if="selectedCompanion.vip" class="vip-badge">VIP</text>
              </view>
              <view class="detail-meta">
                <text>{{ selectedCompanion.gameName }}</text>
              </view>
            </view>
          </view>
          <view class="stats-row">
            <view class="stat">
              <view class="stat-value">{{ selectedCompanion.rating }}</view>
              <view class="stat-label">评分</view>
            </view>
            <view class="stat">
              <view class="stat-value">{{ selectedCompanion.orders }}</view>
              <view class="stat-label">接单数</view>
            </view>
            <view class="stat">
              <view class="stat-value">{{ selectedCompanion.isOnline ? '在线' : '离线' }}</view>
              <view class="stat-label">状态</view>
            </view>
          </view>
          <view class="detail-section">
            <view class="section-title">服务标签</view>
            <view class="tags-wrap">
              <text v-for="tag in selectedCompanion.tags" :key="tag" class="tag">{{ tag }}</text>
            </view>
          </view>
          <view class="detail-section">
            <view class="section-title">价格</view>
            <view class="price-wrap">
              <text class="price-value">{{ selectedCompanion.price }} 金币</text>
              <text class="price-unit">/{{ selectedService?.category === 'online' ? '小时' : '次' }}</text>
            </view>
          </view>
        <view class="action-buttons">
          <button class="action-btn" @click="sendMessage(selectedCompanion)">
            <AppIcon name="message" :size="14" /> 聊天
          </button>
          <button class="action-btn primary" @click="confirmBook(selectedCompanion)">立即预约</button>
        </view>
      </view>
    </CenterModal>

    <view class="toast-overlay" v-if="showToast">{{ toastMessage }}</view>
    
    <PermissionGuide
      v-model="showPermissionGuide"
      type="microphone"
      :message="permissionError.message"
      :error-type="permissionError.errorType"
      :steps="getPermissionGuideSteps('microphone')"
    />
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import OnlineCompanion from './OnlineCompanion.vue'
import OfflineCompanion from './OfflineCompanion.vue'
import OnlineApplyForm from './OnlineApplyForm.vue'
import OfflineApplyForm from './OfflineApplyForm.vue'
import { usePermissions } from '../composables/usePermissions'
import { useFullscreenOverlay } from '../composables/useFullscreenOverlay'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import PermissionGuide from '../components/ui/PermissionGuide.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import regionService from '../services/regionService'
import gamesService from '../services/gamesService'
import configService from '../services/configService'
import { uploadFile } from '../services/uploadService'
import { isApp } from '../common/platform'
import audioRecorder from '../services/audioRecorder'
import { useRouter } from '@/common/route'

const { 
  requestMicrophonePermission,
  getPermissionGuideSteps 
} = usePermissions()

const router = useRouter()

const activeTab = ref('online')
const showCompanionModal = ref(false)
// 申请认证弹窗铺满页面后，BottomNav 在 uni-app transform 层外、z-index 压不住，
// 会盖住弹窗底部「提交审核」按钮：打开期间注册全屏弹窗，让 GlobalUI 隐藏底部导航
useFullscreenOverlay(showCompanionModal)
const showDetailModal = ref(false)
const selectedService = ref(null)
// 待提交队列：同时勾选线上+线下时按 [0] 提交，剩余排队等下一轮表单
const pendingServices = ref([])
const submitting = ref(false)
const selectedCompanion = ref(null)
const selectedOfflineIds = ref([])
const selectedOfflineServices = ref([])
const selectedOnlineIds = ref([])
const selectedOnlineServices = ref([])

// 跨 Tab 汇总数：线上/线下已选共存，统一入口一次性提交
const totalSelectedCount = computed(() => selectedOnlineIds.value.length + selectedOfflineIds.value.length)
const hasBothTypes = computed(() => selectedOnlineIds.value.length > 0 && selectedOfflineIds.value.length > 0)
const applyBtnText = computed(() => {
  if (hasBothTypes.value) {
    return `申请认证（线上 ${selectedOnlineIds.value.length} + 线下 ${selectedOfflineIds.value.length}）`
  }
  return `申请认证（已选 ${totalSelectedCount.value} 项）`
})
const showToast = ref(false)
const toastMessage = ref('')
const showPermissionGuide = ref(false)
const permissionError = ref({ type: 'microphone', errorType: 'denied', message: '' })

// 协议状态：线上/线下共用一份，避免切换 Tab 后要求重复勾选
const agreement = ref({
  agreeRegister: false,
  agreePrivacy: false,
  agreeMinor: false
})

// 获取当前标签的协议状态
const currentAgreement = computed(() => agreement.value)

// 检查当前协议是否全部勾选
const isAgreementAccepted = computed(() => {
  const item = currentAgreement.value
  return item.agreeRegister && item.agreePrivacy && item.agreeMinor
})

const toggleAgreement = (key) => {
  if (applyPaused.value) {
    showToastMsg('业务申请已暂停，暂不接受新的入驻申请')
    return
  }
  currentAgreement.value[key] = !currentAgreement.value[key]
}

const formData = ref({
  city: '',
  level: '',
  skillIntro: '',
  zone: '',
  position: '',
  playType: '',
  price: '',
  audioUrl: '',
  imageUrl: '',
  agreeRegister: false,
  agreePrivacy: false,
  agreeMinor: false
})

const isRecording = ref(false)
const recordDuration = ref(0)
const mediaRecorder = ref(null)
const audioChunks = ref([])
let recordTimer = null

// App 端原生录音的本地临时文件：试听与上传都直接用它；H5 仍是 blob -> File 转换
const appVoiceFile = ref(null)
const audioPlaying = ref(false)
let appAudioPlayer = null

const showCityPicker = ref(false)
const showLevelPicker = ref(false)
const showSkillPicker = ref(false)
const showZonePicker = ref(false)
const showPositionPicker = ref(false)
const showTypePicker = ref(false)

const currentPicker = ref('')

const cityOptions = ref([])

// 从 API 加载省份列表作为城市选项
const loadCities = async () => {
  try {
    const res = await regionService.getProvinces()
    if (res.code === 0 || res.code === 200) {
      const cities = res.data || res.list || []
      cityOptions.value = cities.map(c => ({
        value: c.code || c.id,
        label: c.name
      }))
    }
  } catch (e) {
    console.error('加载城市失败:', e)
  }
}

// P1-9：申请审核状态。后端 getApplyStatus.status：0=不通过 1=审核中 2=开通成功 3=已暂停
// 线上/线下双业务并行申请：两类状态并行查询、按键隔离，同屏各自独立展示，互不覆盖
const applyStatusMap = ref({ online: null, offline: null })

const loadApplyStatus = async () => {
  // 两类业务并行查询，结果按类型键入，后到的响应不会覆盖另一类的状态
  const [onlineRes, offlineRes] = await Promise.all([
    gamesService.getApplyStatus('online').catch(() => null),
    gamesService.getApplyStatus('offline').catch(() => null)
  ])
  // 审核状态是辅助信息：某类接口失败只隐藏该类的状态条，不阻塞申请主流程
  applyStatusMap.value = {
    online: (onlineRes && onlineRes.data && typeof onlineRes.data === 'object') ? onlineRes.data : null,
    offline: (offlineRes && offlineRes.data && typeof offlineRes.data === 'object') ? offlineRes.data : null
  }
}

// 线上服务卡片状态：{ gameId: 1|2 }。1=审核中 2=已开通，均置灰禁选（卡片角标区分文案），防止重复申请
const onlineCardStatusMap = computed(() => {
  const info = applyStatusMap.value.online
  if (!info) return {}
  // 新版 list 数组优先，旧版单条字段兜底
  const items = Array.isArray(info.list) && info.list.length ? info.list : [info]
  const map = {}
  for (const it of items) {
    if (it && it.gameId && (it.status === 1 || it.status === 2)) map[it.gameId] = it.status
  }
  return map
})

// 全局「暂停业务申请」开关：开启时禁止勾选协议/选择服务/提交申请，后端仍会二次拦截
const applyPaused = ref(false)

const loadApplyPaused = async () => {
  try {
    const res = await configService.getCompanionApplyConfig()
    applyPaused.value = res?.data?.paused === true
  } catch (e) {
    // 开关读取失败按未暂停处理，不阻塞申请主流程
    applyPaused.value = false
  }
}

onMounted(() => {
  loadCities()
  loadApplyStatus()
  loadApplyPaused()
})

const levelOptions = [
  { value: 'beginner', label: '新手' },
  { value: 'amateur', label: '业余' },
  { value: 'semi-pro', label: '半职业' },
  { value: 'professional', label: '职业' },
  { value: 'master', label: '大师' },
  { value: 'god', label: '王者' }
]

const skillOptions = [
  { value: 'voice', label: '声音特点' },
  { value: 'position', label: '擅长位置' },
  { value: 'kd', label: 'KD' },
  { value: 'tech', label: '技术特点' },
  { value: 'entertainment', label: '娱乐' },
  { value: 'carry', label: '技术陪' },
  { value: 'chat', label: '聊天' },
  { value: 'sing', label: '唱歌' }
]

const zoneOptions = [
  { value: 'china-east', label: '华东大区' },
  { value: 'china-south', label: '华南大区' },
  { value: 'china-west', label: '西部大区' },
  { value: 'china-north', label: '华北大区' },
  { value: 'china-central', label: '华中大区' },
  { value: 'china-southwest', label: '西南大区' }
]

const positionOptions = [
  { value: 'top', label: '上路' },
  { value: 'jungle', label: '打野' },
  { value: 'mid', label: '中路' },
  { value: 'adc', label: 'ADC' },
  { value: 'support', label: '辅助' },
  { value: 'all', label: '全能' }
]

const playTypeOptions = [
  { value: 'entertainment', label: '娱乐搭子' },
  { value: 'carry', label: '技术带飞' },
  { value: 'teaching', label: '教学指导' },
  { value: 'rank', label: '冲分陪练' },
  { value: 'chat', label: '聊天陪伴' }
]

const pickerTitle = computed(() => {
  const titles = {
    city: '选择城市',
    level: '选择技能等级',
    skill: '选择技能标签',
    zone: '选择接单大区',
    position: '选择擅长位置',
    playType: '选择搭子类型'
  }
  return titles[currentPicker.value] || ''
})

const pickerOptions = computed(() => {
  const options = {
    city: cityOptions.value,
    level: levelOptions,
    skill: skillOptions,
    zone: zoneOptions,
    position: positionOptions,
    playType: playTypeOptions
  }
  return options[currentPicker.value] || []
})

const getPickerValue = () => {
  return formData.value[currentPicker.value] || ''
}

const selectPickerItem = (item) => {
  if (currentPicker.value === 'skill') {
    if (formData.value.skillIntro) {
      formData.value.skillIntro += '/' + item.label
    } else {
      formData.value.skillIntro = item.label
    }
  } else {
    formData.value[currentPicker.value] = item.value
  }
  closeAllPickers()
}

const closeAllPickers = () => {
  showCityPicker.value = false
  showLevelPicker.value = false
  showSkillPicker.value = false
  showZonePicker.value = false
  showPositionPicker.value = false
  showTypePicker.value = false
  currentPicker.value = ''
}

// 把 dataURL / blob URL 还原为 File，便于直传
const urlToFile = async (url, name) => {
  if (url.startsWith('data:')) {
    const [meta, b64] = url.split(',')
    const mime = (meta.match(/:(.*?);/) || [])[1] || 'application/octet-stream'
    const bin = atob(b64)
    const arr = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
    return new File([arr], name, { type: mime })
  }
  const blob = await (await fetch(url)).blob()
  return new File([blob], name, { type: blob.type || 'application/octet-stream' })
}

const submitForm = async () => {
  // 检查当前标签的协议状态
  if (!currentAgreement.value.agreeRegister || !currentAgreement.value.agreePrivacy || !currentAgreement.value.agreeMinor) {
    showToastMsg('请先同意所有协议')
    return
  }
  
  if (!formData.value.skillIntro) {
    showToastMsg('请填写技能介绍')
    return
  }

  const gameId = selectedService.value?.gameId || selectedService.value?.id
  if (!gameId) {
    showToastMsg('请选择要申请的游戏')
    return
  }

  if (!formData.value.price || Number(formData.value.price) <= 0) {
    showToastMsg('请输入有效的价格')
    return
  }

  if (submitting.value) return
  submitting.value = true

  // 同时勾选多类型时按队列循环提交，逐项成功后才弹出下一项表单
  const currentService = selectedService.value
  const queue = pendingServices.value.slice(1)
  let successCount = 0
  const totalCount = pendingServices.value.length
  const failed = []

  try {
    // 图片/语音先直传 COS 换取真实 URL，再提交（此前只存本地 base64/blob）
    let imageUrl = formData.value.imageUrl || ''
    if (imageUrl && (imageUrl.startsWith('data:') || imageUrl.startsWith('blob:'))) {
      const f = await urlToFile(imageUrl, `apply_${Date.now()}.jpg`)
      const r = await uploadFile(f, 'image')
      imageUrl = r.data.url
    }
    let voiceIntro = formData.value.audioUrl || ''
    if (isApp) {
      // App 端 audioUrl 是 uni 录音产出的本地临时路径，直接交给 uploadFile 的
      // App 分支（取 file.path）；缺少对应临时文件时不要把本地路径提交给后端
      if (appVoiceFile.value && voiceIntro) {
        const r = await uploadFile(appVoiceFile.value, 'audio')
        voiceIntro = r.data.url
        // 回写真实 URL：此后重试提交不会再把本地临时路径当音频，也不会重复上传
        formData.value.audioUrl = voiceIntro
        appVoiceFile.value = null
      } else if (voiceIntro && !/^https?:/i.test(voiceIntro)) {
        voiceIntro = ''
      }
    } else if (voiceIntro && voiceIntro.startsWith('blob:')) {
      const f = await urlToFile(voiceIntro, `voice_${Date.now()}.webm`)
      const r = await uploadFile(f, 'audio')
      voiceIntro = r.data.url
    }

    // 多类型/多服务共享同一份表单资料，仅 gameId/serviceType/tags 按服务区分
    for (const svc of [currentService, ...queue]) {
      const gid = svc?.gameId || svc?.id
      if (!gid) {
        failed.push({ svc, reason: '缺少 gameId' })
        continue
      }
      try {
        await gamesService.applyCompanion({
          gameId: Number(gid),
          serviceType: svc?.category || 'online',
          price: Number(formData.value.price),
          tags: (svc?.tags || []).join(','),
          description: formData.value.skillIntro,
          icon: imageUrl,
          voiceIntro,
          voiceTime: voiceIntro ? recordDuration.value : 0,
          // P1-9：入驻表单收集的 5 个资料字段随申请一起提交（此前父组件已收集但未提交）
          city: formData.value.city || '',
          skillLevel: formData.value.level || '',
          zone: formData.value.zone || '',
          position: formData.value.position || '',
          playType: formData.value.playType || ''
        })
        successCount++
      } catch (err) {
        failed.push({ svc, reason: err.message || '提交失败' })
      }
    }

    if (failed.length === 0) {
      showToastMsg(totalCount > 1 ? `已提交 ${successCount} 项申请，等待审核` : '提交成功，等待审核')
      // 清空选择，避免重复提交
      selectedOnlineIds.value = []
      selectedOnlineServices.value = []
      selectedOfflineIds.value = []
      selectedOfflineServices.value = []
      // 提交成功后刷新审核状态（服务端新申请为审核中，编辑已通过服务仍为已通过）
      loadApplyStatus()
      closeCompanionModal()
      formData.value = {
        city: '',
        level: '',
        skillIntro: '',
        zone: '',
        position: '',
        playType: '',
        price: '',
        imageUrl: '',
        audioUrl: '',
        agreeRegister: false,
        agreePrivacy: false,
        agreeMinor: false
      }
      // 清除协议勾选状态
      agreement.value = { agreeRegister: false, agreePrivacy: false, agreeMinor: false }
    } else {
      const firstFail = failed[0]
      const name = firstFail.svc?.name || firstFail.svc?.gameName || `#${firstFail.svc?.gameId || firstFail.svc?.id}`
      showToastMsg(successCount > 0
        ? `已提交 ${successCount} 项，${name} 等 ${failed.length} 项失败：${firstFail.reason}`
        : (firstFail.reason || '提交失败，请稍后重试'))
      // 部分成功：刷新状态，让用户看到已成功项；保留选择方便重试失败项
      if (successCount > 0) loadApplyStatus()
    }
  } catch (err) {
    showToastMsg(err.message || '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

const showToastMsg = (msg) => {
  toastMessage.value = msg
  showToast.value = true
  setTimeout(() => {
    showToast.value = false
  }, 2000)
}

const openPicker = (type) => {
  currentPicker.value = type
  switch(type) {
    case 'city': showCityPicker.value = true; break
    case 'level': showLevelPicker.value = true; break
    case 'skill': showSkillPicker.value = true; break
    case 'zone': showZonePicker.value = true; break
    case 'position': showPositionPicker.value = true; break
    case 'playType': showTypePicker.value = true; break
  }
}

const handleImageUpload = (e) => {
  const file = e.target.files?.[0]
  if (file) {
    if (file.size > 5 * 1024 * 1024) {
      showToastMsg('图片大小不能超过 5MB')
      return
    }
    const reader = new FileReader()
    reader.onload = (event) => {
      formData.value.imageUrl = event.target?.result
    }
    reader.readAsDataURL(file)
  }
}

const toggleRecording = async () => {
  if (isRecording.value) {
    stopRecording()
  } else {
    await startRecording()
  }
}

const startRecording = async () => {
  if (isApp) {
    // App 端没有 getUserMedia/MediaRecorder，且 usePermissions 的权限探测是浏览器实现，
    // 直接交给 audioRecorder，由原生录音器负责权限弹窗与失败回调
    const res = await audioRecorder.startRecord()
    if (!res.supported) {
      showToastMsg('当前环境不支持录音')
      return
    }
    if (!res.started) {
      showToastMsg(res.denied ? '麦克风权限被拒绝，请在系统设置中开启录音权限' : (res.message || '录音启动失败'))
      return
    }
    isRecording.value = true
    recordDuration.value = 0
    recordTimer = setInterval(() => {
      recordDuration.value++
      if (recordDuration.value >= 60) {
        stopRecording()
      }
    }, 1000)
    return
  }
  const result = await requestMicrophonePermission()
  
  if (!result.granted) {
    permissionError.value = {
      type: 'microphone',
      errorType: result.error,
      message: result.message
    }
    showPermissionGuide.value = true
    return
  }

  if (!window.MediaRecorder) {
    permissionError.value = {
      type: 'microphone',
      errorType: 'not_supported',
      message: '当前浏览器不支持录音功能'
    }
    showPermissionGuide.value = true
    return
  }

  try {
    if (mediaRecorder.value && mediaRecorder.value.state !== 'inactive') {
      mediaRecorder.value.stop()
    }
    
    const stream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      } 
    })
    
    const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4'
    mediaRecorder.value = new MediaRecorder(stream, { mimeType })
    audioChunks.value = []
    
    mediaRecorder.value.ondataavailable = (e) => {
      if (e.data.size > 0) {
        audioChunks.value.push(e.data)
      }
    }
    
    mediaRecorder.value.onstop = () => {
      if (audioChunks.value.length > 0) {
        const audioBlob = new Blob(audioChunks.value, { type: mimeType })
        formData.value.audioUrl = URL.createObjectURL(audioBlob)
      }
      stream.getTracks().forEach(track => track.stop())
      audioChunks.value = []
    }
    
    mediaRecorder.value.onerror = (e) => {
      console.error('录音出错:', e)
      permissionError.value = {
        type: 'microphone',
        errorType: 'unknown',
        message: '录音出错，请稍后重试'
      }
      showPermissionGuide.value = true
      stream.getTracks().forEach(track => track.stop())
      audioChunks.value = []
      isRecording.value = false
    }
    
    mediaRecorder.value.start(100)
    isRecording.value = true
    recordDuration.value = 0
    
    recordTimer = setInterval(() => {
      recordDuration.value++
      if (recordDuration.value >= 60) {
        stopRecording()
      }
    }, 1000)
  } catch (error) {
    console.error('麦克风权限错误:', error)
    
    permissionError.value = {
      type: 'microphone',
      errorType: 'unknown',
      message: error.message || '无法访问麦克风'
    }
    showPermissionGuide.value = true
    isRecording.value = false
  }
}

const stopRecording = () => {
  if (isApp) {
    if (recordTimer) {
      clearInterval(recordTimer)
      recordTimer = null
    }
    if (!isRecording.value) return
    isRecording.value = false
    // 原生 stop 是异步回调：拿到临时文件后写回 audioUrl 供试听，提交时再上传
    audioRecorder.stopRecord().then((file) => {
      if (!file) return
      appVoiceFile.value = file
      formData.value.audioUrl = file.path
      recordDuration.value = file.duration
    }).catch(() => { /* stopRecord 内部已兜底 resolve null */ })
    return
  }
  if (mediaRecorder.value && mediaRecorder.value.state !== 'inactive') {
    try {
      mediaRecorder.value.stop()
    } catch (e) {
      console.warn('停止录音时出错:', e)
    }
  }
  if (recordTimer) {
    clearInterval(recordTimer)
    recordTimer = null
  }
  isRecording.value = false
}

// App 端试听：uni.createInnerAudioContext 播放本地临时文件；H5 由子组件 <audio controls> 负责
const stopAudioPreview = () => {
  if (appAudioPlayer) {
    try {
      if (typeof appAudioPlayer.stop === 'function') appAudioPlayer.stop()
    } catch (e) { /* 忽略 */ }
    try {
      if (typeof appAudioPlayer.destroy === 'function') appAudioPlayer.destroy()
    } catch (e) { /* 忽略 */ }
    appAudioPlayer = null
  }
  audioPlaying.value = false
}
const toggleAudioPreview = () => {
  if (!isApp) return
  const url = formData.value.audioUrl
  if (!url) return
  if (audioPlaying.value) {
    stopAudioPreview()
    return
  }
  if (typeof uni === 'undefined' || typeof uni.createInnerAudioContext !== 'function') {
    showToastMsg('语音播放失败')
    return
  }
  stopAudioPreview()
  const player = uni.createInnerAudioContext()
  appAudioPlayer = player
  player.src = url
  player.onEnded(() => {
    if (appAudioPlayer !== player) return
    appAudioPlayer = null
    audioPlaying.value = false
  })
  player.onError(() => {
    if (appAudioPlayer !== player) return
    stopAudioPreview()
    showToastMsg('语音播放失败')
  })
  audioPlaying.value = true
  try {
    player.play()
  } catch (e) {
    stopAudioPreview()
    showToastMsg('语音播放失败')
  }
}

const deleteAudio = () => {
  stopAudioPreview()
  appVoiceFile.value = null
  const audioUrl = formData.value.audioUrl
  formData.value.audioUrl = ''
  if (audioUrl && audioUrl.startsWith('blob:')) {
    setTimeout(() => {
      URL.revokeObjectURL(audioUrl)
    }, 100)
  }
}



const onServiceSelect = (service) => {
  selectedService.value = service
  showCompanionModal.value = true
}

const onOnlineServicesChange = (services) => {
  selectedOnlineServices.value = services
}

const onOfflineServicesChange = (services) => {
  selectedOfflineServices.value = services
}

// 统一申请入口：把线上+线下已选合并成队列，一次表单提交所有（含跨类型）
const openApplyModal = () => {
  if (applyPaused.value) {
    showToastMsg('业务申请已暂停，暂不接受新的入驻申请')
    return
  }
  const queue = [
    ...selectedOnlineServices.value.map(s => ({ ...s, category: 'online' })),
    ...selectedOfflineServices.value.map(s => ({ ...s, category: 'offline' }))
  ]
  if (queue.length === 0) return
  pendingServices.value = queue
  selectedService.value = queue[0]
  // 把协议状态同步到 formData
  formData.value.agreeRegister = currentAgreement.value.agreeRegister
  formData.value.agreePrivacy = currentAgreement.value.agreePrivacy
  formData.value.agreeMinor = currentAgreement.value.agreeMinor
  showCompanionModal.value = true
}

const closeCompanionModal = () => {
  if (isRecording.value) {
    if (isApp) {
      // 关闭弹窗即丢弃本次录音，避免残留原生录音器占麦
      isRecording.value = false
      if (recordTimer) { clearInterval(recordTimer); recordTimer = null }
      audioRecorder.cancelRecord()
    } else {
      stopRecording()
    }
  }
  stopAudioPreview()
  appVoiceFile.value = null
  const audioUrl = formData.value.audioUrl
  formData.value.audioUrl = ''
  showCompanionModal.value = false
  selectedService.value = null
  pendingServices.value = []
  if (audioUrl && audioUrl.startsWith('blob:')) {
    setTimeout(() => {
      URL.revokeObjectURL(audioUrl)
    }, 100)
  }
}

const closeDetailModal = () => {
  showDetailModal.value = false
  selectedCompanion.value = null
}

const sendMessage = (companion) => {
  showToastMessage('开始聊天：' + companion.nickName)
}

const confirmBook = (companion) => {
  showToastMessage('预约成功，即将为你安排：' + companion.nickName)
  closeDetailModal()
  closeCompanionModal()
}

const showToastMessage = (message) => {
  toastMessage.value = message
  showToast.value = true
  setTimeout(() => {
    showToast.value = false
  }, 2000)
}

onUnmounted(() => {
  // 清理录音相关资源
  if (isRecording.value) {
    if (isApp) {
      // 切页时丢弃未提交的录音，原生录音器必须显式取消
      audioRecorder.cancelRecord()
    } else {
      stopRecording()
    }
  }
  stopAudioPreview()
  if (recordTimer) {
    clearInterval(recordTimer)
    recordTimer = null
  }
  // 延迟释放音频URL，避免页面切换时仍在使用
  const audioUrl = formData.value.audioUrl
  if (audioUrl && audioUrl.startsWith('blob:')) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(audioUrl)
      } catch (e) {
        console.warn('释放音频URL失败:', e)
      }
    }, 1000)
  }
})
</script>

<style scoped>
/* 搭子申请页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

/* 顶部分类：两张等分卡片，选中态才用主色渐变（此前 74px 顶部补偿值是固定头遗留，已随导航栏归一）
   注意：service-tabs 的类名与 .tab-btn 结构被 companion-apply 测试依赖 */
.service-tabs {
  display: flex;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--page-gutter) 0;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  /* 固定 50px 高，纵向留白按内容高度收紧 */
  height: 50px;
  padding: 11px var(--page-gutter);
  background: var(--surface, #fff);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard),
    border-color var(--duration-base) var(--ease-standard);
}

.tab-btn:active {
  transform: scale(0.97);
}

.tab-btn.active {
  background: var(--gradient-primary);
  border-color: transparent;
  color: #fff;
  box-shadow: var(--shadow-primary-btn);
}

.tab-icon {
  display: inline-flex;
}

.tab-text {
  font-size: var(--font-base);
  font-weight: 600;
}

.apply-status-bar {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  margin: var(--space-sm) var(--page-gutter) 0;
  padding: var(--space-xs) var(--space-md);
  background: var(--card-bg, #fff);
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
}

.apply-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-hint);
  flex: none;
}

.apply-status-dot.paused { background: var(--text-muted); }

.apply-status-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.apply-status-text {
  font-size: var(--font-sm);
  color: var(--text-secondary);
}

.selection-tip {
  margin: 10px 12px;
  background: rgba(245, 108, 108, 0.1);
  border-radius: 12px;
  padding: 8px;
}

.agreement-container {
  margin-top: 10px;
  padding-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  justify-content: center;
  border-top: 1px dashed rgba(245, 108, 108, 0.3);
}

.agreement-item {
  display: flex;
  align-items: center;
  gap: 6px;
  /* 每条协议行 44px 高，勾选框与文字点击同一状态 */
  min-height: 44px;
  touch-action: manipulation;
}

.agreement-item:last-child {
  margin-bottom: 0;
}

/* 自定义勾选框：uni-app H5 会把原生 checkbox 编译成 text input，无法勾选 */
.agreement-checkbox {
  position: relative;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border: 1.5px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface, #fff);
  display: flex;
  align-items: center;
  justify-content: center;
  color: transparent;
  cursor: pointer;
  transition: all 0.2s;
}

/* 视觉仍是 20px 勾选框，热区通过透明扩展层抬到 44×44 */
.agreement-checkbox::after {
  content: '';
  position: absolute;
  left: -12px;
  right: -12px;
  top: -12px;
  bottom: -12px;
}

.agreement-checkbox.checked {
  background: var(--gradient-primary);
  border-color: transparent;
  color: #fff;
}

.agreement-label {
  font-size: 14px;
  color: var(--text-primary);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 4px;
}

.agreement-link {
  color: #f56c6c;
  text-decoration: underline;
  cursor: pointer;
}

.agreement-link:hover {
  color: #f093fb;
}

.selection-text {
  text-align: center;
  font-size: 14px;
  color: #f56c6c;
  font-weight: 500;
}

.service-content {
  padding: 4px 12px 0;
  position: relative;
}

/* 协议未勾选时给明确提示，不再用白遮罩盖住列表 */
.agreement-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-bottom: 10px;
  padding: 10px;
  background: var(--bg-primary-soft, rgba(102, 126, 234, 0.08));
  color: var(--color-primary);
  border-radius: 12px;
  font-size: 13px;
}

.disabled-content {
  pointer-events: none;
  opacity: 0.55;
}


.apply-actions {
  padding: 16px 20px;
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  margin: 12px var(--page-gutter) 0;
}

.apply-summary {
  margin-bottom: 10px;
  font-size: 12px;
  color: var(--color-primary);
  text-align: center;
}

.confirm-btn {
  width: 100%;
  padding: 16px;
  background: var(--gradient-primary);
  border: none;
  border-radius: 12px;
  color: white;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s;
}

.confirm-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(102, 126, 234, 0.4);
}

/* 申请认证弹窗铺满页面：遮罩去留白，内容盒撑满整页（移动端视口 / 桌面端画布） */
:deep(.apply-modal-overlay) {
  padding: 0;
}

:deep(.apply-modal) {
  max-width: none;
  max-height: none;
  height: 100%;
  border-radius: 0;
  padding-top: calc(var(--status-bar-height, 0px) + env(safe-area-inset-top, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0);
}

/* 弹层容器/标题/滚动区由 CenterModal 提供，这里只留选择器与详情内容样式 */
.picker-list {
  display: flex;
  flex-direction: column;
}

.picker-item {
  padding: 16px 20px;
  font-size: var(--font-base);
  color: var(--text-primary);
  cursor: pointer;
  transition: background 0.2s;
}

.picker-item:hover {
  background: var(--surface-sunken, #f2f3f7);
}

.picker-item.active {
  background: var(--bg-primary-soft, #f0f5ff);
  color: var(--color-primary);
}

.toast-overlay {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: rgba(0, 0, 0, 0.7);
  color: white;
  padding: 12px 24px;
  border-radius: 8px;
  font-size: 14px;
  z-index: 2000;
  animation: fadeIn 0.3s ease;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.9);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

.detail-body {
  padding: 24px;
}

.detail-header {
  display: flex;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--divider);
}

.detail-avatar-wrap {
  position: relative;
  margin-right: 16px;
}

.detail-avatar {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  object-fit: cover;
}

.online-dot {
  position: absolute;
  bottom: 2px;
  right: 2px;
  width: 14px;
  height: 14px;
  background: #10b981;
  border-radius: 50%;
  border: 2px solid white;
}

.detail-info {
  flex: 1;
}

.detail-name {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 6px;
}

.vip-badge {
  font-size: 12px;
  color: var(--color-warning);
  background: rgba(245, 158, 11, 0.1);
  padding: 2px 8px;
  border-radius: 4px;
  margin-left: 8px;
}

.detail-meta {
  font-size: 13px;
  color: var(--text-secondary);
}

.stats-row {
  display: flex;
  gap: 16px;
  margin-bottom: 24px;
}

.stat {
  flex: 1;
  text-align: center;
  padding: 16px;
  background: var(--surface-sunken, #f8f9fa);
  border-radius: 12px;
}

.stat-value {
  font-size: var(--font-2xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 4px;
}

.stat-label {
  font-size: 12px;
  color: var(--text-muted);
}

.detail-section {
  margin-bottom: 20px;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 10px;
}

.tags-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag {
  font-size: 12px;
  color: var(--color-primary);
  background: var(--bg-primary-soft);
  padding: 4px 10px;
  border-radius: 10px;
}

.price-wrap {
  display: flex;
  align-items: baseline;
}

.price-symbol {
  font-size: 18px;
  font-weight: 600;
  color: #f5576c;
}

.price-value {
  font-size: 32px;
  font-weight: 700;
  color: #f5576c;
}

.action-buttons {
  display: flex;
  gap: 12px;
  margin-top: 24px;
}

.action-btn {
  flex: 1;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface, #fff);
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: var(--shadow-sm);
}

.action-btn:hover {
  border-color: var(--color-primary);
  color: var(--color-primary);
}

.action-btn.primary {
  background: var(--gradient-primary);
  border-color: transparent;
  color: white;
}

.action-btn.primary:hover {
  transform: scale(1.02);
  box-shadow: 0 4px 16px rgba(102, 126, 234, 0.4);
}



/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .service-tabs {
    padding: 74px 0 12px;
  }

  .apply-status-bar {
    margin: 0 0 10px;
  }

  .selection-tip {
    margin: 10px 0;
  }

  .service-content {
    padding: 4px 0 0;
  }

  .apply-actions {
    margin: 12px 0 0;
  }
}
</style>
