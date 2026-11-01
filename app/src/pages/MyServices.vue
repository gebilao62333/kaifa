<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的服务" />
    </template>

    <!-- 申请审核状态：线上/线下双业务并行独立展示，互不影响（接口失败静默隐藏） -->
    <view class="apply-status-list" v-if="applyStatusList.length">
      <view
        v-for="item in applyStatusList"
        :key="item.serviceType"
        :class="['apply-status-bar', 'is-' + item.class, { 'is-selected': filterType === item.serviceType }]"
        @click="filterByType(item.serviceType)"
      >
        <text :class="['apply-status-dot', item.class]"></text>
        <view class="apply-status-main">
          <view class="apply-status-title">
            <text class="apply-status-tag">{{ item.serviceName }}</text>
            <text class="apply-status-text">{{ item.text }}</text>
            <text v-if="item.class === 'pending'" class="apply-status-spinner" aria-hidden="true"></text>
          </view>
          <text class="apply-status-hint" v-if="item.class === 'pending'">资料审核中，请耐心等待</text>
        </view>
      </view>
    </view>

    <view class="service-list">
      <view 
        class="service-card" 
        v-for="(service, idx) in currentServices" 
        :key="service.id">
        <view class="service-header">
          <view class="service-info">
            <SafeImage mode="aspectFill" class="service-icon" :src="service.icon" :fallback="service.name || '服务'" lazy />
            <view class="info">
              <view class="name">{{ service.name }}</view>
              <view class="game-name">{{ service.gameName }}</view>
            </view>
          </view>
          <view class="status-badge" :class="service.status">
            {{ getStatusText(service.status) }}
          </view>
        </view>

        <view class="service-desc">{{ service.description }}</view>

        <!-- 被拒档案展示驳回原因，引导修改重提或放弃 -->
        <view class="reject-reason" v-if="service.status === 'rejected' && service.rejectReason">
          驳回原因：{{ service.rejectReason }}
        </view>

        <view class="service-tags">
          <text class="tag" v-for="(tag, tIdx) in service.tags" :key="tIdx">{{ tag }}</text>
        </view>

        <view class="service-footer">
          <view class="price">
            <text class="price-value">{{ service.price }} 金币</text>
            <text class="price-unit">/单</text>
          </view>
          <view class="stats">
            <text><AppIcon name="bar-chart" :size="13" style="vertical-align:-2px" /> {{ service.orderCount }} 单</text>
            <text><AppIcon name="star-filled" :size="13" style="color:#f59e0b;vertical-align:-2px" /> {{ service.rating }}</text>
          </view>
        </view>

        <view class="service-actions">
          <button class="action-btn" @click="editService(service)">{{ service.status === 'rejected' ? '修改重提' : '编辑' }}</button>
          <!-- 上下线切换只对接单中/已暂停开放；审核中（编辑保存后打回复审）与不通过的后端 toggle 都不认 -->
          <button
            v-if="service.status === 'active' || service.status === 'paused'"
            class="action-btn"
            :class="service.status === 'active' ? 'pause' : 'resume'"
            @click="toggleService(service)">
            {{ service.status === 'active' ? '暂停' : '开启' }}
          </button>
          <!-- 被拒档案可直接放弃（后端仅 status=0 允许删除） -->
          <button
            v-if="service.status === 'rejected'"
            class="action-btn abandon"
            @click="abandonService(service)">
            放弃
          </button>
        </view>
      </view>

      <StateBlock
        v-if="currentServices.length === 0"
        state="empty"
        empty-icon="clipboard"
        empty-text="暂无服务"
        empty-hint="去申请服务开启你的搭子之旅吧"
        action-text="去申请"
        @action="goApply"
      />
    </view>

    <CenterModal
      :model-value="showEditModal"
      title="编辑服务"
      :teleport="false"
      overlay-class="edit-modal"
      box-class="modal-content apply-modal"
      @update:model-value="!$event && closeEditModal()"
    >
      <view class="modal-body apply-body">
          <view class="form-item">
            <label class="form-label">所在城市</label>
            <view class="form-select" @click="openPicker('city')">
              {{ getCityLabel(editForm.city) || '请选择' }}
              <text class="select-arrow">›</text>
            </view>
          </view>

          <view class="form-item" v-if="activeTab === 'online'">
            <label class="form-label">技能等级</label>
            <view class="form-select" @click="openPicker('level')">
              {{ getLevelLabel(editForm.level) || '请选择' }}
              <text class="select-arrow">›</text>
            </view>
          </view>

          <view class="form-item">
            <label class="form-label">接单大区</label>
            <view class="form-select" @click="openPicker('zone')">
              {{ getZoneLabel(editForm.zone) || '请选择' }}
              <text class="select-arrow">›</text>
            </view>
          </view>

          <view class="form-item">
            <label class="form-label">上传图片（禁止盗用他人图片，发现将封号）</label>
            <view class="upload-area" @click="openIconPicker">
              <image mode="aspectFit" v-if="editForm.icon" :src="editForm.icon" class="upload-preview" />
              <template v-else>
                <view class="upload-icon"><AppIcon name="camera" :size="48" style="color:#999" /></view>
                <view class="upload-text">请上传与你技能等级相符的截图</view>
              </template>
            </view>
            <ImageSourceSheet v-model="showSourceMenu" @camera="selectCamera" @gallery="selectGallery" />
          </view>

          <view class="form-item">
            <view class="form-label-row">
              <label class="form-label required">技能介绍</label>
              <text class="label-hint">（一句话介绍自己有助于展示）</text>
              <text class="select-btn" @click="openPicker('skill')">选择常用 ›</text>
            </view>
            <textarea class="form-textarea" v-model="editForm.description" placeholder="声音特点、擅长位置、KD、技术特点、娱乐、技术陪、聊天、唱歌等"></textarea>
          </view>

          <view class="form-item" v-if="activeTab === 'online'">
            <label class="form-label">擅长位置</label>
            <view class="form-select" @click="openPicker('position')">
              {{ getPositionLabel(editForm.position) || '请选择' }}
              <text class="select-arrow">›</text>
            </view>
          </view>

          <view class="form-item" v-if="activeTab === 'online'">
            <label class="form-label">搭子类型</label>
            <view class="form-select" @click="openPicker('playType')">
              {{ getPlayTypeLabel(editForm.playType) || '请选择' }}
              <text class="select-arrow">›</text>
            </view>
          </view>

          <view class="form-item">
            <label class="form-label">设置价格（金币/{{ activeTab === 'online' ? '小时' : '次' }}）</label>
            <view class="form-input-wrap">
              <!-- H5 保留 number input；App 用 digit 才能输入小数价格 -->
              <input v-if="!isApp" type="number" class="form-input" v-model.number="editForm.price" placeholder="输入你的价格" min="0" max="9999" />
              <input v-else type="digit" class="form-input" v-model.number="editForm.price" placeholder="输入你的价格" />
            </view>
          </view>

          <view class="form-item">
            <label class="form-label">语音介绍</label>
            <view class="audio-container">
              <view v-show="!editForm.audioUrl" :class="['record-area', { recording: isRecording }]" @click="toggleRecording">
                <view class="record-icon"><AppIcon name="mic" :size="40" style="color:var(--color-primary)" /></view>
                <view class="record-text">{{ isRecording ? '录音中…' : '点击录音' }}</view>
                <view class="record-hint">{{ isRecording ? recordDuration + '秒' : '录制一段自我介绍' }}</view>
                <view class="record-wave" v-show="isRecording">
                  <text></text><text></text><text></text><text></text><text></text>
                </view>
              </view>
              <view v-show="editForm.audioUrl" class="audio-preview">
                <audio v-if="!isApp" :src="editForm.audioUrl" controls class="audio-player"></audio>
                <view v-else class="audio-player app-audio-player" @click="toggleAudioPreview">
                  <AppIcon :name="audioPlaying ? 'pause' : 'volume-2'" :size="16" style="vertical-align:-2px" /> {{ audioPlaying ? '播放中' : '点击试听' }}
                </view>
                <button class="delete-audio-btn" @click="deleteAudio">删除重录</button>
              </view>
            </view>
          </view>

      <view class="form-actions">
        <button class="cancel-btn" @click="closeEditModal">取消</button>
        <button class="submit-btn" @click="saveService">保存</button>
      </view>
      </view>
    </CenterModal>

    <CenterModal
      :model-value="showPicker"
      :title="pickerTitle"
      :teleport="false"
      overlay-class="picker-modal"
      box-class="modal-content picker-modal-content"
      @update:model-value="!$event && closePicker()"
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

    <PermissionGuide
      v-model="showPermissionGuide"
      :type="permissionError.type"
      :message="permissionError.message"
      :error-type="permissionError.errorType"
      :steps="getPermissionGuideSteps(permissionError.type)"
      :alternative-text="permissionError.type === 'camera' ? '从相册选择图片' : ''"
      @alternative="handlePermissionAlternative"
    />
  </PageLayout>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from '@/common/route'
import { usePermissions } from '../composables/usePermissions'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import PermissionGuide from '../components/ui/PermissionGuide.vue'
import ImageSourceSheet from '../components/ui/ImageSourceSheet.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import gamesService from '../services/gamesService'
import { uploadFile } from '../services/uploadService'
import { chooseImages } from '../services/mediaPicker'
import audioRecorder from '../services/audioRecorder'
import { isApp } from '../common/platform'
import { openFilePicker } from '../utils/filePicker'
import { toast } from '../composables/useToast'

const router = useRouter()

const { 
  requestCameraPermission, 
  requestMicrophonePermission,
  getPermissionGuideSteps 
} = usePermissions()

const activeTab = ref('online')
const togglingId = ref(null)
const showEditModal = ref(false)
const showPicker = ref(false)
const currentPicker = ref('')
const pickedIconFile = ref(null)
const showSourceMenu = ref(false)
const showPermissionGuide = ref(false)
const permissionError = ref({ type: 'camera', errorType: 'denied', message: '' })

const isRecording = ref(false)
const recordDuration = ref(0)
const mediaRecorder = ref(null)
const audioChunks = ref([])
let recordTimer = null

// App 端原生录音的本地临时文件：试听与保存上传都直接用它；H5 仍是 blob -> File 转换
const appVoiceFile = ref(null)
const audioPlaying = ref(false)
let appAudioPlayer = null

const editForm = ref({
  id: null,
  name: '',
  description: '',
  level: '',
  zone: '',
  position: '',
  playType: '',
  price: '',
  tags: [],
  icon: '',
  audioUrl: '',
  audioTime: 0,
  gameName: '',
  city: ''
})

const cityOptions = [
  { value: 'beijing', label: '北京市' },
  { value: 'shanghai', label: '上海市' },
  { value: 'guangzhou', label: '广州市' },
  { value: 'shenzhen', label: '深圳市' },
  { value: 'chengdu', label: '成都市' },
  { value: 'hangzhou', label: '杭州市' },
  { value: 'wuhan', label: '武汉市' },
  { value: 'xian', label: '西安市' }
]

const skillOptions = [
  { value: 'voice', label: '声音特点' },
  { value: 'position', label: '擅长位置' },
  { value: 'kd', label: 'KD战绩' },
  { value: 'tech', label: '技术特点' },
  { value: 'entertainment', label: '娱乐搭子' },
  { value: 'tech_play', label: '技术搭子' },
  { value: 'chat', label: '聊天陪伴' },
  { value: 'sing', label: '唱歌' }
]

const levelOptions = [
  { value: 'beginner', label: '新手' },
  { value: 'amateur', label: '业余' },
  { value: 'semi-pro', label: '半职业' },
  { value: 'professional', label: '职业' },
  { value: 'master', label: '大师' },
  { value: 'god', label: '王者' }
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
  const titleMap = {
    city: '选择城市',
    level: '选择技能等级',
    zone: '选择接单大区',
    position: '选择擅长位置',
    playType: '选择搭子类型',
    skill: '选择常用技能'
  }
  return titleMap[currentPicker.value] || ''
})

const pickerOptions = computed(() => {
  const optionMap = {
    city: cityOptions,
    level: levelOptions,
    zone: zoneOptions,
    position: positionOptions,
    playType: playTypeOptions,
    skill: skillOptions
  }
  return optionMap[currentPicker.value] || []
})

// 后端 CompanionProfile.status：1=审核中 2=接单中 3=已暂停
const mapService = (s) => ({
  id: s.serviceId,
  name: s.gameName ? `${s.gameName} 搭子` : '搭子服务',
  gameName: s.gameName,
  gameId: s.gameId,
  icon: s.serviceIcon || s.image,
  serviceType: s.serviceType === 'offline' ? 'offline' : 'online',
  audioUrl: s.voiceIntro || '',
  voiceTime: s.voiceTime || 0,
  description: (s.tags && s.tags.length) ? s.tags.join(' · ') : '暂无技能介绍',
  tags: s.tags || [],
  price: s.price,
  // P1-9：服务端返回的入驻资料字段，编辑弹窗据此回填
  city: s.city || '',
  level: s.level || '',
  zone: s.zone || '',
  position: s.position || '',
  playType: s.playType || '',
  status: s.status === 2 ? 'active' : (s.status === 3 ? 'paused' : (s.status === 0 ? 'rejected' : 'pending')),
  rejectReason: s.rejectReason || '',
  orderCount: s.orderCount,
  rating: s.rating,
  incomeTotal: s.incomeTotal
})

const services = ref([])

// 点击顶部状态条按业务类型筛选下方服务列表；再点同一类型取消筛选、恢复显示全部
const filterType = ref('')
const filterByType = (type) => {
  filterType.value = filterType.value === type ? '' : type
}

const currentServices = computed(() =>
  filterType.value ? services.value.filter(s => s.serviceType === filterType.value) : services.value
)

const loadServices = async () => {
  try {
    const res = await gamesService.getMyServices()
    services.value = (res.data?.list || []).map(mapService)
  } catch (err) {
    toast.error(err.message || '加载我的服务失败')
  }
}

// P1-9：申请审核状态。status：0=不通过 1=审核中 2=开通成功 3=已暂停
// 线上/线下双业务并行申请：两类状态并行查询、按键隔离，同屏各自独立展示，互不覆盖
const applyStatusMap = ref({ online: null, offline: null })

// 兼容旧版接口：没有 hasApplied 时用 gameId 是否存在判断是否提交过申请
const hasAppliedFor = (info) => {
  if (!info) return false
  return info.hasApplied === undefined ? !!info.gameId : !!info.hasApplied
}

const APPLY_STATUS_META = {
  1: { text: '审核中', class: 'pending' },
  2: { text: '开通成功', class: 'approved' },
  3: { text: '已暂停', class: 'paused' },
  0: { text: '不通过', class: 'rejected' }
}

// 只展示已提交过申请的业务；无申请的业务不占用状态条
const applyStatusList = computed(() => {
  const list = []
  for (const type of ['online', 'offline']) {
    const info = applyStatusMap.value[type]
    if (!hasAppliedFor(info)) continue
    // 不通过(0)由下方服务卡片承担展示与操作（驳回原因+修改重提/放弃），状态条不再重复
    if (info.status === 0) continue
    const meta = APPLY_STATUS_META[info.status]
    if (!meta) continue
    list.push({
      serviceType: type,
      serviceName: type === 'offline' ? '线下搭子' : '线上搭子',
      text: meta.text,
      class: meta.class,
      rejectReason: info.rejectReason || ''
    })
  }
  return list
})

const loadApplyStatus = async () => {
  // 两类业务并行查询，结果按类型键入，后到的响应不会覆盖另一类的状态
  const [onlineRes, offlineRes] = await Promise.all([
    gamesService.getApplyStatus('online').catch(() => null),
    gamesService.getApplyStatus('offline').catch(() => null)
  ])
  // 审核状态是辅助信息：某类接口失败只隐藏该类的状态条，不影响服务列表与编辑
  applyStatusMap.value = {
    online: (onlineRes && onlineRes.data && typeof onlineRes.data === 'object') ? onlineRes.data : null,
    offline: (offlineRes && offlineRes.data && typeof offlineRes.data === 'object') ? offlineRes.data : null
  }
}

const getStatusText = (status) => {
  const statusMap = {
    active: '接单中',
    paused: '已暂停',
    pending: '审核中',
    rejected: '不通过'
  }
  return statusMap[status] || status
}

const getCityLabel = (value) => {
  const item = cityOptions.find(opt => opt.value === value)
  return item ? item.label : ''
}

const getLevelLabel = (value) => {
  const item = levelOptions.find(opt => opt.value === value)
  return item ? item.label : ''
}

const getZoneLabel = (value) => {
  const item = zoneOptions.find(opt => opt.value === value)
  return item ? item.label : ''
}

const getPositionLabel = (value) => {
  const item = positionOptions.find(opt => opt.value === value)
  return item ? item.label : ''
}

const getPlayTypeLabel = (value) => {
  const item = playTypeOptions.find(opt => opt.value === value)
  return item ? item.label : ''
}

const getPickerValue = () => {
  return editForm.value[currentPicker.value]
}

const openPicker = (type) => {
  currentPicker.value = type
  showPicker.value = true
}

const closePicker = () => {
  showPicker.value = false
  currentPicker.value = ''
}

const selectPickerItem = (item) => {
  if (currentPicker.value === 'skill') {
    if (editForm.value.description) {
      editForm.value.description += '/' + item.label
    } else {
      editForm.value.description = item.label
    }
  } else {
    editForm.value[currentPicker.value] = item.value
  }
  closePicker()
}

const editService = (service) => {
  // 编辑弹窗沿用服务自身的类型（线上/线下），不再固定 online
  activeTab.value = service.serviceType || 'online'
  pickedIconFile.value = null
  stopAudioPreview()
  appVoiceFile.value = null
  editForm.value = {
    id: service.id,
    name: service.name,
    description: service.description,
    level: service.level || '',
    zone: service.zone || '',
    position: service.position || '',
    playType: service.playType || '',
    price: service.price,
    tags: [...(service.tags || [])],
    icon: service.icon,
    audioUrl: service.audioUrl || '',
    audioTime: service.voiceTime || 0,
    gameName: service.gameName || '',
    city: service.city || ''
  }
  showEditModal.value = true
}

const closeEditModal = () => {
  showEditModal.value = false
  pickedIconFile.value = null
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
  editForm.value = {
    id: null,
    name: '',
    description: '',
    level: '',
    zone: '',
    position: '',
    playType: '',
    price: '',
    tags: [],
    icon: '',
    audioUrl: '',
    audioTime: 0,
    gameName: '',
    city: ''
  }
}

// 点上传区：H5 弹出自定义来源菜单；App 没有可靠的文件 input，直接走 mediaPicker（拍照/相册）
const openIconPicker = () => {
  if (isApp) { pickIconFromApp(); return }
  showSourceMenu.value = true
}

const pickIconFromApp = async () => {
  try {
    const { supported, files } = await chooseImages(1)
    if (supported && files.length) applyIconFile(files[0])
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

// H5 与 App 共用：H5 传 File（保留 base64 预览），App 传 mediaPicker 的 { path, name, type, size }
const applyIconFile = (file) => {
  showSourceMenu.value = false
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    toast.error('图片大小不能超过5MB')
    return
  }
  if (isApp) {
    // App 端 FileReader 读不了 uni 临时文件：临时路径直接做预览，保存时再补传
    pickedIconFile.value = file
    editForm.value.icon = file.path
    return
  }
  const reader = new FileReader()
  reader.onload = (event) => {
    editForm.value.icon = event.target?.result
  }
  reader.readAsDataURL(file)
}

const onImageChange = (e) => {
  const file = e.target.files?.[0]
  applyIconFile(file)
}

const selectCamera = async () => {
  showSourceMenu.value = false

  // App 端没有可靠的相机权限弹窗和 <input capture>，统一交给 mediaPicker
  if (isApp) { pickIconFromApp(); return }
  
  const result = await requestCameraPermission()
  
  if (result.granted) {
    openFilePicker({ accept: 'image/*', capture: 'environment' }, onImageChange)
  } else {
    permissionError.value = {
      type: 'camera',
      errorType: result.error,
      message: result.message
    }
    showPermissionGuide.value = true
  }
}

const selectGallery = () => {
  showSourceMenu.value = false
  if (isApp) { pickIconFromApp(); return }
  openFilePicker({ accept: 'image/*' }, onImageChange)
}

const handlePermissionAlternative = () => {
  showPermissionGuide.value = false
  if (permissionError.value.type === 'camera') {
    openFilePicker({ accept: 'image/*' }, onImageChange)
  }
}

const handlePermissionContinue = () => {
  showPermissionGuide.value = false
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
      toast.error('当前环境不支持录音')
      return
    }
    if (!res.started) {
      toast.error(res.denied ? '麦克风权限被拒绝，请在系统设置中开启录音权限' : (res.message || '录音启动失败，请稍后重试'))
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
        editForm.value.audioUrl = URL.createObjectURL(audioBlob)
        editForm.value.audioTime = recordDuration.value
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
    // 原生 stop 是异步回调：拿到临时文件后写回 audioUrl 供试听，保存时再上传
    audioRecorder.stopRecord().then((file) => {
      if (!file) return
      appVoiceFile.value = file
      editForm.value.audioUrl = file.path
      editForm.value.audioTime = file.duration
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

// App 端试听：uni.createInnerAudioContext 播放本地临时文件；H5 继续用子页面里的 <audio controls>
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
  const url = editForm.value.audioUrl
  if (!url) return
  if (audioPlaying.value) {
    stopAudioPreview()
    return
  }
  if (typeof uni === 'undefined' || typeof uni.createInnerAudioContext !== 'function') {
    toast.error('语音播放失败')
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
    toast.error('语音播放失败')
  })
  audioPlaying.value = true
  try {
    player.play()
  } catch (e) {
    stopAudioPreview()
    toast.error('语音播放失败')
  }
}
const deleteAudio = () => {
  stopAudioPreview()
  appVoiceFile.value = null
  const audioUrl = editForm.value.audioUrl
  editForm.value.audioUrl = ''
  editForm.value.audioTime = 0
  if (audioUrl && audioUrl.startsWith('blob:')) {
    setTimeout(() => {
      URL.revokeObjectURL(audioUrl)
    }, 100)
  }
}

// 把 dataURL / blob URL 还原为 File，便于直传（本地预览用的临时地址不能入库）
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

const saveService = async () => {
  if (!editForm.value.price || editForm.value.price <= 0) {
    toast.error('请输入有效的价格')
    return
  }

  const target = services.value.find(s => s.id === editForm.value.id)
  if (!target) return

  try {
    // 图片/语音先直传 COS 换取真实 URL，再提交（此前只存本地 base64/blob）
    let iconUrl = editForm.value.icon || ''
    if (isApp && pickedIconFile.value) {
      // App 端 icon 只是 uni 临时路径，保存时用原始临时文件补传
      const r = await uploadFile(pickedIconFile.value, 'image')
      iconUrl = r.data.url
    } else if (iconUrl && (iconUrl.startsWith('data:') || iconUrl.startsWith('blob:'))) {
      const f = await urlToFile(iconUrl, `service_${Date.now()}.jpg`)
      const r = await uploadFile(f, 'image')
      iconUrl = r.data.url
    }
    let voiceIntro = editForm.value.audioUrl || ''
    if (isApp) {
      // App 端录音是 uni 原生录音的本地临时路径，直接交给 uploadFile 的 App 分支
      // （取 file.path）；只有路径没有文件（异常中断/已被清理）时不提交本地路径
      if (appVoiceFile.value && voiceIntro) {
        const r = await uploadFile(appVoiceFile.value, 'audio')
        voiceIntro = r.data.url
        // 回写真实 URL：此后重试保存不会再把本地临时路径当音频，也不会重复上传
        editForm.value.audioUrl = voiceIntro
        appVoiceFile.value = null
      } else if (voiceIntro && !/^https?:/i.test(voiceIntro)) {
        voiceIntro = ''
      }
    } else if (voiceIntro && voiceIntro.startsWith('blob:')) {
      const f = await urlToFile(voiceIntro, `voice_${Date.now()}.webm`)
      const r = await uploadFile(f, 'audio')
      voiceIntro = r.data.url
    }

    await gamesService.applyCompanion({
      edit: true,
      gameId: target.gameId,
      serviceType: activeTab.value,
      price: Number(editForm.value.price),
      tags: (target.tags || []).join(','),
      description: editForm.value.description || '',
      icon: iconUrl,
      voiceIntro,
      voiceTime: editForm.value.audioTime || 0,
      // P1-9：编辑弹窗回填的 5 个入驻资料字段此前只回填不提交，这里补上
      city: editForm.value.city || '',
      skillLevel: editForm.value.level || '',
      zone: editForm.value.zone || '',
      position: editForm.value.position || '',
      playType: editForm.value.playType || ''
    })
    closeEditModal()
    // 编辑已上架服务免审核即时生效；被拒档案修改重提后回到审核中
    toast.success(target.status === 'rejected' ? '已重新提交，等待审核' : '保存成功')
    loadServices()
    loadApplyStatus()
  } catch (err) {
    toast.error(err.message || '保存失败，请稍后重试')
  }
}

const toggleService = async (service) => {
  if (togglingId.value === service.id) return
  togglingId.value = service.id
  try {
    const res = await gamesService.toggleServiceStatus(service.id)
    const st = res.data?.status
    if (st === 2) service.status = 'active'
    else if (st === 3) service.status = 'paused'
    toast.success(st === 2 ? '已开启接单' : '已暂停接单')
  } catch (err) {
    toast.error(err.message || '操作失败，请稍后重试')
  } finally {
    togglingId.value = null
  }
}

const goApply = () => {
  router.push('/companion-apply')
}

// 与各列表页一致：优先 uni.showModal，非 uni 环境回退浏览器 confirm
const confirmAction = (message) => new Promise((resolve) => {
  if (typeof uni !== 'undefined' && uni.showModal) {
    uni.showModal({
      title: '提示',
      content: message,
      success: (res) => resolve(!!res.confirm),
      fail: () => resolve(false)
    })
    return
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    resolve(window.confirm(message))
    return
  }
  resolve(false)
})

// 放弃被拒档案：删除后从列表消失，想再做该服务需重新走申请流程
const abandonService = async (service) => {
  if (!(await confirmAction(`确定放弃「${service.name}」吗？放弃后需重新申请。`))) return
  try {
    await gamesService.abandonService(service.id)
    toast.success('已放弃该服务')
    loadServices()
    loadApplyStatus()
  } catch (err) {
    toast.error(err.message || '操作失败，请稍后重试')
  }
}

onMounted(() => {
  loadServices()
  loadApplyStatus()
})

// 编辑弹窗全屏铺满：显示时锁定 body/html 滚动，关闭或切页时恢复
const originalBodyOverflow = ref('')
watch(showEditModal, (visible) => {
  if (typeof document === 'undefined') return
  if (visible) {
    originalBodyOverflow.value = document.body.style.overflow || ''
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = originalBodyOverflow.value
    document.documentElement.style.overflow = ''
  }
})

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = originalBodyOverflow.value
    document.documentElement.style.overflow = ''
  }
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
  const audioUrl = editForm.value.audioUrl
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
/* 我的服务页返回按钮单独设为 30×30，不影响其他页面 */
:deep(.back-btn) {
  width: 30px !important;
  height: 30px !important;
  min-width: 30px !important;
  min-height: 30px !important;
}

/* 多条状态条一行均分横排（与 .service-actions 按钮行同款 flex 均分布局）；
   内容过长或窄屏（单条不足 220px）时自动换行为整行堆叠 */
.apply-status-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--page-gutter) 0;
  /* 用 min-height 而非 height：窄屏换行为两行时固定 60px 会裁掉第二条 */
  min-height: 60px;
}

.apply-status-bar {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  flex: 1 1 220px;
  min-width: 0;
  margin: 0;
  /* 固定 40px 高：8px 上下内边距 + 2px 描边 + 内容刚好填满 */
  height: 40px;
  padding: var(--space-xs) var(--space-md);
  background: var(--card-bg, #fff);
  /* 描边比操作按钮（.action-btn 主色）加粗一档，视觉分量对齐 */
  border: 2px solid var(--color-primary);
  border-radius: var(--radius-md);
  box-sizing: border-box;
  /* 可点击筛选：点击后下方列表只显示该业务类型已开通的服务 */
  cursor: pointer;
  transition: background-color var(--duration-base) var(--ease-standard),
    border-color var(--duration-base) var(--ease-standard);
}

/* 选中筛选中的状态条：实心主色底 + 反白文字，与未选中态一眼区分 */
.apply-status-bar.is-selected {
  border-color: var(--color-primary);
  background: var(--color-primary);
}

.apply-status-bar.is-selected .apply-status-tag {
  color: #fff;
  background: rgba(255, 255, 255, 0.24);
}

.apply-status-bar.is-selected .apply-status-text,
.apply-status-bar.is-selected .apply-status-hint,
.apply-status-bar.is-selected .apply-status-reason {
  color: #fff;
}

/* 审核中：整条高亮 + 左侧描边，一眼识别在走审核流程。
   描边用 inset 阴影而非 border-left：border 会占布局把内容右推 3px，
   导致审核中/已开通两种状态条的圆点和文字不在同一竖直线上 */
.apply-status-bar.is-pending {
  background: var(--color-warning-soft);
  box-shadow: inset 3px 0 0 0 var(--color-warning);
}

.apply-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-hint);
  flex: none;
}

.apply-status-dot.pending {
  background: var(--color-warning);
  animation: applyStatusPulse 1.2s ease-in-out infinite;
}
.apply-status-dot.approved { background: var(--color-success); }
.apply-status-dot.paused { background: var(--text-muted); }
.apply-status-dot.rejected { background: var(--color-danger); }
.apply-status-dot.none { background: var(--border-strong); }

@keyframes applyStatusPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(245, 166, 35, 0.45); }
  50% { box-shadow: 0 0 0 5px rgba(245, 166, 35, 0); }
}

.apply-status-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.apply-status-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

/* 业务专属标签：多条状态并行时区分线上/线下；字号继承容器（.apply-status-list 20px） */
.apply-status-tag {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: inherit;
  line-height: 1.4;
  /* 深色模式下浅底标签保留可读的主色文字 */
  color: var(--color-primary, #000000);
  background: var(--bg-primary-soft, rgba(245, 87, 108, 0.1));
}

.apply-status-text {
  /* 继承容器字号（20px） */
  font-size: inherit;
  color: var(--text-secondary);
}

/* 「开通成功」文字与状态圆点同色（绿），审核中/失败等仍用默认灰 */
.apply-status-bar.is-approved .apply-status-text {
  color: #4cd964;
}

/* 审核中动态加载圈 */
.apply-status-spinner {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  border: 2px solid rgba(245, 166, 35, 0.25);
  border-top-color: #f5a623;
  border-radius: 50%;
  animation: applyStatusSpin 0.8s linear infinite;
}

@keyframes applyStatusSpin {
  to { transform: rotate(360deg); }
}

.apply-status-hint {
  font-size: 13px;
  color: #b97f1f;
  line-height: 1.4;
}

.apply-status-reason {
  font-size: 13px;
  color: #f5576c;
  line-height: 1.4;
}





.service-list {
  /* 四边留白统一收紧为 8px */
  padding: 8px;
  /* 服务卡片固定两列田字格，一屏看到更多已开通服务 */
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
@media (min-width: 768px) {
  .apply-status-list {
    padding: 12px 0 0;
  }

  .service-list {
    padding: 8px 0;
  }
}

/* 空状态/加载态横跨两列 */
.service-list > .state-block {
  grid-column: 1 / -1;
}

.service-card {
  display: flex;
  flex-direction: column;
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  /* 半宽卡片收紧内边距；网格内间距由 gap 控制 */
  padding: 14px;
  border: var(--card-border, 1px solid var(--border));
}

.service-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 12px;
}

.service-info {
  display: flex;
  gap: 12px;
  align-items: center;
}

.service-icon {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  object-fit: cover;
}

.info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.name {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
}

.game-name {
  font-size: 13px;
  color: var(--text-muted);
}

.status-badge {
  font-size: 12px;
  padding: 4px 12px;
  border-radius: 12px;
  font-weight: 500;
}

.status-badge.active {
  background: rgba(76, 217, 100, 0.1);
  color: #4cd964;
}

.status-badge.paused {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.status-badge.rejected {
  background: rgba(245, 87, 108, 0.1);
  color: #f5576c;
}

/* 被拒卡片上的驳回原因 */
.reject-reason {
  font-size: 13px;
  color: #f5576c;
  line-height: 1.5;
  margin: -4px 0 12px;
}

.service-desc {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
  margin-bottom: 12px;
}

.service-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  /* 吃掉卡片剩余高度：同一行两张卡的价格/统计行与按钮行据此贴底对齐 */
  flex: 1;
  margin-bottom: 16px;
}

.service-tags .tag {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  font-size: 12px;
  padding: 4px 12px;
  border-radius: 12px;
}

.service-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  margin-bottom: 16px;
  border-top: 1px solid var(--divider);
}

.price {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.price-value {
  font-size: 24px;
  font-weight: bold;
  color: var(--color-price);
}

.price-unit {
  font-size: 13px;
  color: var(--text-muted);
}

.stats {
  display: flex;
  gap: 16px;
  font-size: 13px;
  color: var(--text-secondary);
}

.service-actions {
  display: flex;
  gap: 12px;
  /* 同一行两张卡等高时，按钮行贴底挤齐，跨卡水平对齐 */
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--divider);
}

.action-btn {
  flex: 1;
  padding: 10px 0;
  border: 1px solid var(--color-primary);
  background: var(--surface, #fff);
  color: var(--color-primary);
  border-radius: 20px;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.action-btn:hover {
  background: rgba(102, 126, 234, 0.05);
}

.action-btn.pause {
  border-color: var(--color-price);
  color: var(--color-price);
}

.action-btn.pause:hover {
  background: rgba(255, 107, 107, 0.05);
}

.action-btn.resume {
  border-color: #4cd964;
  color: #4cd964;
  background: rgba(76, 217, 100, 0.05);
}

.action-btn.resume:hover {
  background: rgba(76, 217, 100, 0.1);
}

/* 放弃：危险色描边，与「修改重提」（主色）区分 */
.action-btn.abandon {
  border-color: var(--color-danger, #f5576c);
  color: var(--color-danger, #f5576c);
}

.action-btn.abandon:hover {
  background: rgba(245, 87, 108, 0.06);
}


.empty-icon {
  margin-bottom: 16px;
}

.empty-text {
  font-size: 18px;
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.empty-hint {
  font-size: 14px;
  color: var(--text-muted);
  margin-bottom: 24px;
}


/* 弹层容器/标题/滚动区由 CenterModal 提供（overlay-class / box-class 保留旧类名） */
.apply-body {
  display: flex;
  flex-direction: column;
}

/* 编辑服务弹窗铺满页面：遮罩去留白，内容盒撑满整页（移动端视口 / 桌面端画布） */
:deep(.edit-modal) {
  padding: 0;
}

:deep(.apply-modal) {
  max-width: none;
  max-height: none;
  border-radius: 0;
  /* 高度限定在视口内（桌面端即 800×1200 画布），超出内容走弹窗内部 .modal-body 滚动，
     避免把画布撑出右侧滚动条 */
  height: 100dvh;
  max-height: 100dvh;
  padding-top: calc(var(--status-bar-height, 0px) + env(safe-area-inset-top, 0px));
  /* 底部预留底栏占位高度：底栏挂载在 body 下、层级高于画布内的弹窗，
     不预留会遮挡弹窗底部的「取消/保存修改」按钮 */
  padding-bottom: calc(var(--bottom-nav-height) + var(--bottom-nav-safe) + 8px);
}

/* 桌面端画布固定 1200px，铺满弹窗对齐画布高度 */
@media (min-width: 768px) {
  :deep(.apply-modal) {
    height: 1200px;
    max-height: 1200px;
  }
}

.form-item {
  margin-bottom: 20px;
}

.form-label {
  font-size: 14px;
  color: var(--text-primary);
  font-weight: 500;
  margin-bottom: 10px;
  display: block;
}

.form-label.required::after {
  content: '*';
  color: #f5576c;
  margin-left: 4px;
}

.form-label-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.label-hint {
  font-size: 12px;
  color: var(--text-muted);
}

.select-btn {
  margin-left: auto;
  font-size: 13px;
  color: var(--color-primary);
  cursor: pointer;
}

.form-select {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  background: var(--surface-sunken, #f8f9fa);
  border-radius: 12px;
  font-size: 14px;
  color: var(--text-primary);
  cursor: pointer;
}

.select-arrow {
  font-size: var(--font-xl);
  color: var(--text-muted);
}

.form-input-wrap {
  background: var(--surface-sunken, #f8f9fa);
  border-radius: 12px;
  padding: 0 16px;
}

.form-input {
  width: 100%;
  height: 44px;
  padding: 0;
  background: transparent;
  border: none;
  font-size: 14px;
  outline: none;
}

.form-textarea {
  width: 100%;
  padding: 12px 16px;
  background: var(--surface-sunken, #f8f9fa);
  border: none;
  border-radius: 12px;
  font-size: 14px;
  min-height: 80px;
  resize: none;
  outline: none;
  box-sizing: border-box;
}

.upload-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  background: var(--surface-sunken, #f8f9fa);
  border-radius: 12px;
  border: 2px dashed var(--border-strong);
  cursor: pointer;
  position: relative;
  overflow: hidden;
}

.upload-preview {
  max-width: 100%;
  max-height: 200px;
  border-radius: 8px;
  object-fit: contain;
}

.upload-icon {
  margin-bottom: 12px;
}

.upload-text {
  font-size: 14px;
  color: var(--text-secondary);
}

.audio-container {
  height: 150px;
}

.audio-container .record-area,
.audio-container .audio-preview {
  height: 150px;
  box-sizing: border-box;
}

.record-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 30px;
  background: var(--gradient-primary);
  border-radius: 12px;
  cursor: pointer;
  position: relative;
}

.record-area.recording {
  background: linear-gradient(135deg, #f5576c 0%, #f093fb 100%);
}

.record-wave {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 12px;
  will-change: transform;
}

.record-wave text {
  width: 4px;
  height: 24px;
  background: var(--surface, #fff);
  border-radius: 2px;
  animation: wave 0.5s ease-in-out infinite;
  transform-origin: center bottom;
}

.record-wave text:nth-child(2) { animation-delay: 0.1s; }
.record-wave text:nth-child(3) { animation-delay: 0.2s; }
.record-wave text:nth-child(4) { animation-delay: 0.3s; }
.record-wave text:nth-child(5) { animation-delay: 0.4s; }

@keyframes wave {
  0%, 100% { transform: scaleY(0.4); }
  50% { transform: scaleY(1); }
}

.audio-preview {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--surface-sunken, #f8f9fa);
  border-radius: 12px;
}

.audio-player {
  width: 100%;
}

/* App 端试听按钮：uni 没有可直接播放本地临时文件的 <audio>，走 innerAudioContext */
.app-audio-player {
  padding: 10px;
  text-align: center;
  background: var(--surface, #fff);
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: 14px;
  color: #f5576c;
}

.delete-audio-btn {
  padding: 8px 16px;
  background: #f5576c;
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 13px;
  cursor: pointer;
}

.record-icon {
  margin-bottom: 8px;
}

.record-text {
  font-size: 16px;
  font-weight: 600;
  color: white;
  margin-bottom: 4px;
}

.record-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
}

.picker-list {
  max-height: 300px;
  overflow-y: auto;
}

.picker-item {
  padding: 14px 16px;
  border-radius: 12px;
  font-size: var(--font-base);
  color: var(--text-primary);
  cursor: pointer;
  margin-bottom: 4px;
  transition: all 0.2s;
}

.picker-item:hover {
  background: var(--surface-sunken, #f8f9fa);
}

.picker-item.active {
  background: var(--gradient-primary);
  color: white;
}

.form-actions {
  display: flex;
  gap: 12px;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--divider);
}

.cancel-btn {
  flex: 1;
  padding: 14px;
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
  border: none;
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}

/* 移动端表单标签统一 13px */
@media (max-width: 767px) {
  .form-label {
    font-size: var(--font-sm);
  }
}

</style>
