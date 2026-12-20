<template>
  <PageLayout>
    <template #nav>
      <NavBar title="实名认证" />
    </template>

    <view class="content" v-if="showForm">
      <view class="tips-card">
        <view class="tips-icon"><AppIcon name="help-circle" :size="32" /></view>
        <view class="tips-text">
          <view class="tips-title">为什么需要实名认证？</view>
          <view class="tips-desc">保障用户权益，确保服务安全</view>
        </view>
      </view>

      <view class="form-card">
        <view class="form-item">
          <view class="form-label">真实姓名</view>
          <input type="text" class="form-input" v-model="realName" placeholder="请输入真实姓名" />
        </view>

        <view class="form-item">
          <view class="form-label">身份证号</view>
          <input type="text" class="form-input" v-model="idCard" placeholder="请输入身份证号码" maxlength="18" />
        </view>

        <view class="form-item">
          <view class="form-label">身份证正面</view>
          <view class="upload-area" role="button" @click="uploadFront">
            <view class="upload-icon" v-if="!frontImg"><AppIcon name="camera" :size="48" /></view>
            <image mode="aspectFill" class="upload-preview" v-else :src="frontImg" alt="" />
            <view class="upload-text" v-if="!frontImg">点击上传身份证正面</view>
          </view>
        </view>

        <view class="form-item">
          <view class="form-label">身份证反面</view>
          <view class="upload-area" role="button" @click="uploadBack">
            <view class="upload-icon" v-if="!backImg"><AppIcon name="camera" :size="48" /></view>
            <image mode="aspectFill" class="upload-preview" v-else :src="backImg" alt="" />
            <view class="upload-text" v-if="!backImg">点击上传身份证反面</view>
          </view>
        </view>

        <view class="agreement">
          <input type="checkbox" id="agree" v-model="agreed" />
          <label for="agree">我已阅读并同意《用户认证协议》</label>
        </view>

        <button class="submit-btn" @click="submitForm">提交认证</button>
      </view>
    </view>

    <view class="content" v-else-if="!enabled">
      <view class="success-card">
        <view class="success-icon">
          <AppIcon name="help-circle" :size="64" />
        </view>
        <view class="success-title">实名认证暂未开放</view>
        <view class="success-desc">该功能已关闭，请稍后再试</view>
      </view>
    </view>

    <view class="content" v-else>
      <view class="success-card">
        <view class="success-icon" :style="{ color: statusMeta.iconColor }">
          <AppIcon :name="statusMeta.iconName" :size="64" />
        </view>
        <view class="success-title">{{ statusMeta.title }}</view>
        <view class="success-desc">{{ statusMeta.desc }}</view>
      </view>

      <ListCard title="认证信息">
        <ListRow label="真实姓名">
          <template #value>
            <text class="info-value">{{ maskedName || '—' }}</text>
          </template>
        </ListRow>
        <ListRow label="身份证号">
          <template #value>
            <text class="info-value">{{ maskedIdCard || '—' }}</text>
          </template>
        </ListRow>
        <ListRow label="提交时间">
          <template #value>
            <text class="info-value">{{ verifyTime ? formatTime(verifyTime, 'YYYY-MM-DD') : '—' }}</text>
          </template>
        </ListRow>
      </ListCard>

      <view class="status-badge" :class="{ pending: status === 1, rejected: status === 3 }">
        <text class="status-dot"></text>
        {{ statusMeta.badge }}
      </view>

      <button class="submit-btn resubmit-btn" v-if="status === 3" @click="status = 0">重新提交认证</button>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import ListCard from '../components/ui/ListCard.vue'
import ListRow from '../components/ui/ListRow.vue'
import AppIcon from '@/components/AppIcon.vue'
import authService from '../services/authService'
import { uploadFile } from '../services/uploadService'
import { chooseImages } from '../services/mediaPicker'
import { isApp } from '../common/platform'
import { toast } from '../composables/useToast'
import { formatTime } from '../common/common'
import { openFilePicker } from '../utils/filePicker'

const router = useRouter()

// 后端 real_name_status：0-未认证 1-待审 2-已认证 3-驳回
const status = ref(0)
const maskedName = ref('')
const maskedIdCard = ref('')
const verifyTime = ref(0)
// 管理后台「实名认证」总开关：关闭时不展示表单，改为提示暂未开放
const enabled = ref(true)

// 驳回态先展示结果卡（含原因），由「重新提交认证」回到表单，避免用户看不到审核结论
const showForm = computed(() => status.value === 0 && enabled.value)

// 状态图标统一走 AppIcon：审核中=clock（琥珀色），成功/驳回=check-circle/x-circle
const STATUS_META = {
  1: { iconName: 'clock', iconColor: '#f59e0b', title: '认证审核中', desc: '认证信息已提交，将在 1-3 个工作日内完成审核', badge: '审核中' },
  2: { iconName: 'check-circle', iconColor: '#22c55e', title: '认证成功', desc: '您已完成实名认证', badge: '已认证' },
  3: { iconName: 'x-circle', iconColor: '#ef4444', title: '认证未通过', desc: '请核对姓名与身份证照片后重新提交', badge: '未通过' }
}

const statusMeta = computed(() => STATUS_META[status.value] || STATUS_META[2])
const realName = ref('')
const idCard = ref('')
const frontImg = ref('')
const backImg = ref('')
const agreed = ref(false)
const currentUpload = ref('')

// App 端选到的是 mediaPicker 的临时文件（只有 path），需在提交时交给 uploadFile 走 uni.uploadFile
const frontFile = ref(null)
const backFile = ref(null)

const selectIdCard = async (side) => {
  currentUpload.value = side
  // App 端没有可点击的 <input type=file>，统一走 mediaPicker（相册/相机）
  if (!isApp) { openFilePicker({ accept: 'image/*' }, handleFileChange); return }
  try {
    const { supported, files } = await chooseImages(1)
    if (supported && files.length) applyIdCardFile(files[0])
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

const uploadFront = () => selectIdCard('front')

const uploadBack = () => selectIdCard('back')

// H5 与 App 共用：H5 仍用 FileReader 转 dataURL 预览（提交时再转 File），
// App 直接用临时路径预览并记录文件对象，提交时走 uni.uploadFile。
const applyIdCardFile = (file) => {
  if (!file) return
  const side = currentUpload.value
  const urlRef = side === 'back' ? backImg : frontImg
  const fileRef = side === 'back' ? backFile : frontFile
  if (isApp) {
    urlRef.value = file.path
    fileRef.value = file
    return
  }
  const reader = new FileReader()
  reader.onload = (event) => {
    urlRef.value = event.target?.result || ''
  }
  reader.readAsDataURL(file)
}

const handleFileChange = (e) => {
  const files = e.target.files
  const file = files && files[0]
  e.target.value = ''
  if (file) applyIdCardFile(file)
}

const dataUrlToFile = (dataUrl, name) => {
  const [meta, b64] = dataUrl.split(',')
  const mime = (meta.match(/:(.*?);/) || [])[1] || 'application/octet-stream'
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new File([arr], name, { type: mime })
}

const submitting = ref(false)

const submitForm = async () => {
  if (!realName.value.trim()) {
    toast.error('请输入真实姓名')
    return
  }
  if (!idCard.value || idCard.value.length < 15) {
    toast.error('请输入正确的身份证号码')
    return
  }
  if (!frontImg.value || !backImg.value) {
    toast.error('请上传身份证照片')
    return
  }
  if (!agreed.value) {
    toast.error('请先同意认证协议')
    return
  }
  if (submitting.value) return
  submitting.value = true

  try {
    // 正反面照片先直传 COS 换真实 URL，再提交认证：
    // App 上传 mediaPicker 选到的临时文件，H5 保持原有 dataURL → File 流程
    let frontUrl = frontImg.value
    let backUrl = backImg.value
    if (frontFile.value) {
      const r = await uploadFile(frontFile.value, 'image')
      frontUrl = r.data.url
      frontFile.value = null
    } else if (frontUrl.startsWith('data:')) {
      const r = await uploadFile(dataUrlToFile(frontUrl, `idcard_front_${Date.now()}.jpg`), 'image')
      frontUrl = r.data.url
    }
    if (backFile.value) {
      const r = await uploadFile(backFile.value, 'image')
      backUrl = r.data.url
      backFile.value = null
    } else if (backUrl.startsWith('data:')) {
      const r = await uploadFile(dataUrlToFile(backUrl, `idcard_back_${Date.now()}.jpg`), 'image')
      backUrl = r.data.url
    }

    const res = await authService.submitRealName({
      realName: realName.value.trim(),
      idCard: idCard.value.trim(),
      front: frontUrl,
      back: backUrl
    })
    // 自动通过开启时服务端直接返回 status=2，需按真实结果展示，不能固定写「审核中」
    const nextStatus = Number(res?.data?.status) || 1
    toast.success(nextStatus === 2 ? '实名认证已通过' : '认证信息已提交，将在1-3个工作日内审核')
    status.value = nextStatus
    frontImg.value = frontUrl
    backImg.value = backUrl
  } catch (err) {
    toast.error(err.message || '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  try {
    const res = await authService.getRealNameStatus()
    const st = res?.data || {}
    status.value = Number(st.status) || 0
    maskedName.value = st.realName || ''
    maskedIdCard.value = st.idCard || ''
    verifyTime.value = Number(st.time) || 0
    enabled.value = st.enabled !== false
  } catch (e) { /* 未登录或接口异常时忽略 */ }
})
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.tips-card {
  background: var(--bg-primary-soft);
  border-radius: var(--card-radius, 12px);
  padding: var(--space-md);
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  border: 1px solid var(--color-primary-soft-border, rgba(102, 126, 234, 0.18));
}

.tips-icon {
  flex: none;
  color: var(--color-primary);
}

.tips-title {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--space-2xs);
}

.tips-desc {
  font-size: var(--font-sm);
  color: var(--text-secondary);
}

.form-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-md);
  border: 1px solid var(--border);
}

.form-item {
  margin-bottom: var(--space-md);
}

.form-label {
  font-size: var(--font-base);
  color: var(--text-primary);
  margin-bottom: var(--space-xs);
  font-weight: 500;
}

.form-input {
  width: 100%;
  height: 44px;
  padding: 0 var(--space-md);
  font-size: var(--font-lg);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  box-sizing: border-box;
  transition: border-color var(--duration-base) var(--ease-standard);
}

.form-input:focus {
  border-color: var(--color-primary);
  outline: none;
}

.upload-area {
  width: 100%;
  aspect-ratio: 16 / 10;
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard),
    background-color var(--duration-base) var(--ease-standard);
  overflow: hidden;
  position: relative;
  color: var(--text-hint);
}

@media (hover: hover) {
  .upload-area:hover {
    border-color: var(--color-primary);
    background: var(--bg-primary-soft);
  }
}

.upload-area:active {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.upload-icon {
  margin-bottom: var(--space-xs);
}

.upload-preview {
  width: 100%;
  height: 100%;
  object-fit: cover;
  position: absolute;
  top: 0;
  left: 0;
}

.upload-text {
  font-size: var(--font-base);
  color: var(--text-muted);
}

.agreement {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  /* 勾选协议整行热区 44px，避免只点中小方块 */
  min-height: 44px;
  margin-bottom: var(--space-md);
  cursor: pointer;
  touch-action: manipulation;
}

.agreement input {
  width: 22px;
  height: 22px;
  flex: none;
  cursor: pointer;
}

.agreement label {
  flex: 1;
  display: flex;
  align-items: center;
  /* 协议文字撑满整行 44px 热区，点文字即可勾选 */
  min-height: 44px;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  cursor: pointer;
}

.submit-btn {
  width: 100%;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，只缩高度与字号 */
  height: calc(48px * var(--ui-scale));
  background: var(--gradient-primary);
  color: #fff;
  font-size: calc(var(--font-lg) * var(--ui-scale));
  font-weight: 600;
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  transition: transform var(--duration-fast) var(--ease-standard);
}

.submit-btn:active {
  transform: scale(0.97);
}

.success-card {
  text-align: center;
  padding: var(--space-xl) var(--space-md);
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  border: 1px solid var(--border);
}

.success-icon {
  margin-bottom: var(--space-md);
  color: var(--text-hint);
}

.success-title {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: var(--space-xs);
}

.success-desc {
  font-size: var(--font-base);
  color: var(--text-muted);
}

.info-value {
  font-size: var(--font-base);
  color: var(--text-primary);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.status-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  padding: var(--space-xs) var(--space-lg);
  font-size: var(--font-base);
  font-weight: 500;
  border-radius: var(--radius-pill);
  margin: 0 auto;
  width: fit-content;
  background: var(--color-success-soft);
  color: var(--color-success);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.status-badge.pending {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}

.status-badge.rejected {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.resubmit-btn {
  display: block;
  width: 100%;
  margin: 0;
}

/* 移动端结果说明统一 13px */
@media (max-width: 767px) {
  .success-desc {
    font-size: var(--font-sm);
  }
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
