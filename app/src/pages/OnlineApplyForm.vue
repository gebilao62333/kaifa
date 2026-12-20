<template>
  <view class="apply-body">
    <view class="form-item">
      <label class="form-label">所在城市</label>
      <view class="form-select" @click="emit('openPicker', 'city')">
        {{ getCityLabel(modelValue.city) || '请选择' }}
        <text class="select-arrow">›</text>
      </view>
    </view>

    <view class="form-item">
      <label class="form-label">技能等级</label>
      <view class="form-select" @click="emit('openPicker', 'level')">
        {{ getLevelLabel(modelValue.level) || '请选择' }}
        <text class="select-arrow">›</text>
      </view>
    </view>

    <view class="form-item">
      <label class="form-label">上传图片（禁止盗用他人图片，发现将封号）</label>
      <view class="upload-area" @click="showImageSourceMenu">
        <image mode="aspectFit" v-if="modelValue.imageUrl" :src="modelValue.imageUrl" class="upload-preview" />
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
        <text class="select-btn" @click="emit('openPicker', 'skill')">选择常用 ›</text>
      </view>
      <textarea class="form-textarea" v-model="modelValue.skillIntro" placeholder="声音特点、擅长位置、KD、技术特点、娱乐、技术陪、聊天、唱歌等"></textarea>
    </view>

    <view class="form-item">
      <label class="form-label">接单大区</label>
      <view class="form-select" @click="emit('openPicker', 'zone')">
        {{ getZoneLabel(modelValue.zone) || '请选择' }}
        <text class="select-arrow">›</text>
      </view>
    </view>

    <view class="form-item">
      <label class="form-label">擅长位置</label>
      <view class="form-select" @click="emit('openPicker', 'position')">
        {{ getPositionLabel(modelValue.position) || '请选择' }}
        <text class="select-arrow">›</text>
      </view>
    </view>

    <view class="form-item">
      <label class="form-label">搭子类型</label>
      <view class="form-select" @click="emit('openPicker', 'playType')">
        {{ getPlayTypeLabel(modelValue.playType) || '请选择' }}
        <text class="select-arrow">›</text>
      </view>
    </view>

    <view class="form-item">
      <label class="form-label">设置价格（金币/段）</label>
      <view class="form-input-wrap">
        <input type="number" class="form-input" v-model.number="modelValue.price" placeholder="输入你的价格" min="1" max="9999" />
      </view>
    </view>

    <view class="form-item">
      <label class="form-label">语音介绍</label>
      <view class="audio-container">
        <view v-show="!modelValue.audioUrl" :class="['record-area', { recording: isRecording }]" @click="emit('toggleRecording')">
          <view class="record-icon"><AppIcon name="mic" :size="40" style="color:var(--color-primary)" /></view>
          <view class="record-text">{{ isRecording ? '录音中…' : '点击录音' }}</view>
          <view class="record-hint">{{ isRecording ? recordDuration + '秒' : '录制一段自我介绍' }}</view>
          <view class="record-wave" v-show="isRecording">
            <text></text><text></text><text></text><text></text><text></text>
          </view>
        </view>
        <view v-show="modelValue.audioUrl" class="audio-preview">
          <audio v-if="!isApp" :src="modelValue.audioUrl" controls class="audio-player"></audio>
          <view v-else class="audio-player app-audio-player" @click="emit('toggleAudioPlay')">
            <AppIcon :name="audioPlaying ? 'pause' : 'volume-2'" :size="16" style="vertical-align:-2px" /> {{ audioPlaying ? '播放中' : '点击试听' }}
          </view>
          <button class="delete-audio-btn" @click="emit('deleteAudio')">删除重录</button>
        </view>
      </view>
    </view>

    <view class="form-actions">
      <button class="submit-btn" @click="emit('submit')">提交审核</button>
    </view>
  </view>
  
  <PermissionGuide
    v-model="showPermissionGuide"
    :type="permissionError.type"
    :message="permissionError.message"
    :error-type="permissionError.errorType"
    :steps="getPermissionGuideSteps(permissionError.type)"
    :alternative-text="permissionError.type === 'camera' ? '从相册选择图片' : '使用文字介绍'"
    @alternative="handlePermissionAlternative"
  />
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { usePermissions } from '../composables/usePermissions'
import PermissionGuide from '../components/ui/PermissionGuide.vue'
import ImageSourceSheet from '../components/ui/ImageSourceSheet.vue'
import AppIcon from '@/components/AppIcon.vue'
import regionService from '../services/regionService'
import { uploadFile } from '../services/uploadService'
import { chooseImages } from '../services/mediaPicker'
import { isApp } from '../common/platform'
import { openFilePicker } from '../utils/filePicker'
import { toast } from '../composables/useToast'

const props = defineProps({
  modelValue: { type: Object, required: true },
  isRecording: { type: Boolean, default: false },
  recordDuration: { type: Number, default: 0 },
  // App 端 <audio> 不能稳定播放本地临时文件，由父组件用 innerAudioContext 播放
  audioPlaying: { type: Boolean, default: false }
})

const emit = defineEmits(['openPicker', 'imageUpload', 'toggleRecording', 'deleteAudio', 'toggleAudioPlay', 'submit'])

const { 
  requestCameraPermission, 
  getPermissionGuideSteps 
} = usePermissions()

const imageUploading = ref(false)
const showSourceMenu = ref(false)
const showPermissionGuide = ref(false)
const permissionError = ref({ type: 'camera', errorType: 'denied', message: '' })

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

onMounted(() => {
  loadCities()
})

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

const getCityLabel = (value) => {
  const item = cityOptions.value.find(opt => opt.value === value)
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

const onImageChange = (e) => {
  showSourceMenu.value = false
  emit('imageUpload', e)
}

// 点上传区：H5 弹出自定义来源菜单；App 没有可靠的文件 input，直接走 mediaPicker（拍照/相册）
const showImageSourceMenu = () => {
  if (isApp) { pickImageFromApp(); return }
  showSourceMenu.value = true
}

const pickImageFromApp = async () => {
  try {
    const { supported, files } = await chooseImages(1)
    if (supported && files.length) await applyImageFile(files[0])
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

// App 端没有可读的 File，无法沿用父组件的 FileReader 预览：
// 先用 uni 临时路径占位预览，再直传拿到真实 URL 回填表单（父组件提交时只需跳过 blob:/data:）
const applyImageFile = async (file) => {
  showSourceMenu.value = false
  if (!file || imageUploading.value) return
  if (file.size > 5 * 1024 * 1024) {
    toast.error('图片大小不能超过5MB')
    return
  }
  const prev = props.modelValue.imageUrl
  props.modelValue.imageUrl = file.path
  imageUploading.value = true
  try {
    const res = await uploadFile(file, 'image')
    if (res?.code === 200 && res.data?.url) {
      props.modelValue.imageUrl = res.data.url
    } else {
      props.modelValue.imageUrl = prev
      toast.error(res?.message || '图片上传失败')
    }
  } catch (err) {
    props.modelValue.imageUrl = prev
    toast.error(err.message || '图片上传失败')
  } finally {
    imageUploading.value = false
  }
}

const selectCamera = async () => {
  showSourceMenu.value = false

  // App 端没有可靠的相机权限弹窗和 <input capture>，统一交给 mediaPicker
  if (isApp) { pickImageFromApp(); return }
  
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
  if (isApp) { pickImageFromApp(); return }
  openFilePicker({ accept: 'image/*' }, onImageChange)
}

const handlePermissionRetry = () => {
  showPermissionGuide.value = false
  selectCamera()
}

const handlePermissionAlternative = () => {
  showPermissionGuide.value = false
  openFilePicker({ accept: 'image/*' }, onImageChange)
}

const handlePermissionContinue = () => {
  showPermissionGuide.value = false
}
</script>

<style scoped>
.apply-body {
  /* 与全站二级页同口径：内容通栏铺满，卡片贴边 */
  padding: 16px 0;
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
  height: 130px;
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

/* H5 把 <text> 编译成 <uni-text>，只写 text 标签选择器匹配数为 0（波形柱会塌成 0 尺寸） */
.record-wave text,
.record-wave uni-text {
  width: 4px;
  height: 24px;
  background: var(--surface, #fff);
  border-radius: 2px;
  animation: wave 0.5s ease-in-out infinite;
  transform-origin: center bottom;
}

.record-wave text:nth-child(2), .record-wave uni-text:nth-child(2) { animation-delay: 0.1s; }
.record-wave text:nth-child(3), .record-wave uni-text:nth-child(3) { animation-delay: 0.2s; }
.record-wave text:nth-child(4), .record-wave uni-text:nth-child(4) { animation-delay: 0.3s; }
.record-wave text:nth-child(5), .record-wave uni-text:nth-child(5) { animation-delay: 0.4s; }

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

.form-actions {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--divider);
}

.submit-btn {
  width: 100%;
  padding: 14px;
  background: var(--gradient-primary);
  border: none;
  border-radius: 12px;
  color: white;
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

/* 桌面端跟随首页通栏基准：横向留白归零 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .apply-body {
    padding: 16px 0;
  }
}
/* #endif */

</style>
