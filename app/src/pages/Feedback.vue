<template>
  <PageLayout>
    <template #nav>
      <NavBar title="意见反馈" />
    </template>

    <view class="content">
      <SectionPanel title="反馈类型">
        <view class="type-grid">
          <view
            class="type-item"
            :class="{ active: feedbackType === item.value }"
            v-for="item in typeList"
            :key="item.value"
            role="button"
            @click="feedbackType = item.value"
          >
            <AppIcon :name="item.icon" :size="32" class="type-icon" :style="item.color ? { color: item.color } : null" />
            <text class="type-text">{{ item.label }}</text>
          </view>
        </view>
      </SectionPanel>

      <section class="form-card">
        <view class="form-item">
          <view class="form-label">
            反馈内容
            <text class="count">{{ feedbackContent.length }}/500</text>
          </view>
          <textarea
            class="form-textarea"
            v-model="feedbackContent"
            placeholder="请详细描述你遇到的问题或建议"
            maxlength="500"
          ></textarea>
        </view>

        <view class="form-item">
          <view class="form-label">上传图片（选填）</view>
          <view class="upload-list">
            <view class="upload-item" v-for="(img, index) in uploadImages" :key="index">
              <image mode="aspectFill" class="upload-img" :src="img" alt="" />
              <text class="upload-remove" role="button" @click="removeImage(index)">
                <AppIcon name="x" :size="14" />
              </text>
            </view>
            <view class="upload-btn" v-if="uploadImages.length < MAX_IMAGE_COUNT" role="button" @click="uploadImage">
              <AppIcon name="plus" :size="24" />
              <text class="upload-hint">{{ uploadImages.length }}/{{ MAX_IMAGE_COUNT }}</text>
            </view>
          </view>
        </view>

        <view class="form-item">
          <view class="form-label">联系方式（选填）</view>
          <input type="text" class="form-input" v-model="contact" placeholder="手机号或微信，方便我们联系您" />
        </view>
      </section>

      <button class="submit-btn" :disabled="submitting || uploading" @click="submitFeedback">
        {{ submitting ? '提交中…' : (uploading ? '图片上传中…' : '提交反馈') }}
      </button>

      <SectionPanel title="我的反馈">
        <StateBlock
          v-if="historyList.length === 0"
          state="empty"
          empty-icon="message"
          empty-text="还没有提交过反馈"
        />
        <view v-else class="history-list">
          <view class="history-item" v-for="(item, index) in historyList" :key="index">
            <view class="history-header">
              <text class="history-type">{{ item.type }}</text>
              <text class="history-status" :class="item.status">{{ item.statusText }}</text>
            </view>
            <view class="history-content">{{ item.content }}</view>
            <view class="history-time">{{ item.time }}</view>
          </view>
        </view>
      </SectionPanel>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import { toast } from '../composables/useToast'
import { uploadFile } from '../services/uploadService'
import { chooseImages } from '../services/mediaPicker'
import { isApp } from '../common/platform'
import feedbackService from '../services/feedbackService'
import { openFilePicker } from '../utils/filePicker'

const feedbackType = ref('bug')
const feedbackContent = ref('')
const contact = ref('')
const uploadImages = ref([])
const uploading = ref(false)
const submitting = ref(false)

const MAX_IMAGE_SIZE = 10 * 1024 * 1024
const MAX_IMAGE_COUNT = 6

const typeList = [
  { label: '功能问题', value: 'bug', icon: 'alert', color: 'var(--color-warning)' },
  { label: '意见建议', value: 'suggest', icon: 'bulb', color: 'var(--color-warning)' },
  { label: '内容举报', value: 'report', icon: 'x-circle', color: 'var(--color-danger)' },
  { label: '其他问题', value: 'other', icon: 'help-circle' }
]

const historyList = ref([])

const formatTime = (sec) => {
  if (!sec) return ''
  return new Date(Number(sec) * 1000).toLocaleString()
}

const loadHistory = async () => {
  try {
    const res = await feedbackService.getMyFeedbacks({ page: 1, pageSize: 20 })
    if (res?.code === 200 && res.data) {
      historyList.value = (res.data.list || []).map(item => ({
        type: item.typeText || '其他问题',
        status: item.status,
        statusText: item.statusText,
        content: item.content,
        time: formatTime(item.createTime)
      }))
    }
  } catch (e) {
    console.warn('加载反馈历史失败:', e?.message)
  }
}

onMounted(loadHistory)

// App 端没有可点击的 <input type=file>，统一走 mediaPicker（相册/相机）
const uploadImage = async () => {
  if (!isApp) { openFilePicker({ accept: 'image/*', multiple: true }, handleFileChange); return }
  if (uploading.value) return
  const remaining = MAX_IMAGE_COUNT - uploadImages.value.length
  if (remaining <= 0) {
    toast.error(`最多上传${MAX_IMAGE_COUNT}张图片`)
    return
  }
  try {
    const { supported, files } = await chooseImages(remaining)
    if (supported && files.length) await applyFeedbackFiles(files)
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

// H5 与 App 共用：H5 传 File，App 传 mediaPicker 的 { path, name, type, size }。
// 截图选中后立即上传，列表中保存的是可提交的URL而非base64
const applyFeedbackFiles = async (files) => {
  if (!files.length || uploading.value) return

  uploading.value = true
  try {
    for (const file of files) {
      if (uploadImages.value.length >= MAX_IMAGE_COUNT) {
        toast.error(`最多上传${MAX_IMAGE_COUNT}张图片`)
        break
      }
      if (!file.type?.startsWith('image/')) {
        toast.error(`${file.name} 不是图片文件`)
        continue
      }
      if (file.size > MAX_IMAGE_SIZE) {
        toast.error(`${file.name} 超过10MB`)
        continue
      }
      try {
        const res = await uploadFile(file, 'image')
        if (res?.code === 200 && res.data?.url) {
          uploadImages.value.push(res.data.url)
        } else {
          toast.error(res?.message || '图片上传失败')
        }
      } catch (err) {
        toast.error(err.message || '图片上传失败')
      }
    }
  } finally {
    uploading.value = false
  }
}

const handleFileChange = async (e) => {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  await applyFeedbackFiles(files)
}

const removeImage = (index) => {
  uploadImages.value.splice(index, 1)
}

const submitFeedback = async () => {
  if (submitting.value) return

  if (!feedbackContent.value.trim()) {
    toast.error('请输入反馈内容')
    return
  }
  if (uploading.value) {
    toast.error('图片上传中，请稍候')
    return
  }

  submitting.value = true
  try {
    const res = await feedbackService.submitFeedback({
      type: feedbackType.value,
      content: feedbackContent.value.trim(),
      images: uploadImages.value,
      contact: contact.value.trim()
    })

    if (res?.code === 200) {
      toast.success('感谢你的反馈，我们会尽快处理')
      feedbackContent.value = ''
      contact.value = ''
      uploadImages.value = []
      await loadHistory()
    } else {
      toast.error(res?.message || '提交失败')
    }
  } catch (err) {
    toast.error(err.message || '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.form-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-md);
  border: 1px solid var(--border);
}

.type-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-sm);
}

.type-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-md);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard),
    background-color var(--duration-base) var(--ease-standard);
}

.type-item.active {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.type-text {
  font-size: var(--font-base);
  color: var(--text-primary);
}

.form-item {
  margin-bottom: var(--space-md);
}

.form-item:last-child {
  margin-bottom: 0;
}

.form-label {
  font-size: var(--font-base);
  color: var(--text-primary);
  margin-bottom: var(--space-xs);
  font-weight: 500;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.count {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.form-textarea {
  width: 100%;
  min-height: 120px;
  padding: var(--space-sm) var(--space-md);
  font-size: var(--font-lg);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  resize: vertical;
  box-sizing: border-box;
  transition: border-color var(--duration-base) var(--ease-standard);
}

.form-textarea:focus {
  border-color: var(--color-primary);
  outline: none;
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

.upload-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
}

.upload-item {
  position: relative;
  width: 80px;
  height: 80px;
}

.upload-img {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-md);
  object-fit: cover;
}

.upload-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 22px;
  height: 22px;
  background: var(--text-primary);
  color: #fff;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-lg);
  cursor: pointer;
}

.upload-btn {
  width: 80px;
  height: 80px;
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  color: var(--text-hint);
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard);
}

@media (hover: hover) {
  .upload-btn:hover {
    border-color: var(--color-primary);
  }
}

.upload-hint {
  font-size: var(--font-xs);
  color: var(--text-muted);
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

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.submit-btn:disabled,
.submit-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.history-item {
  padding: var(--space-sm) var(--space-md);
  background: var(--surface-sunken, #f7f8fa);
  border-radius: var(--radius-md);
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-xs);
  margin-bottom: var(--space-xs);
}

.history-type {
  font-size: var(--font-sm);
  color: var(--color-primary);
  background: var(--bg-primary-soft);
  padding: var(--space-2xs) var(--space-xs);
  border-radius: var(--radius-pill);
}

.history-status {
  flex: none;
  font-size: var(--font-sm);
}

.history-status.done {
  color: var(--color-success);
}

.history-status.pending {
  color: var(--color-warning);
}

.history-content {
  font-size: var(--font-base);
  color: var(--text-primary);
  margin-bottom: var(--space-xs);
  word-break: break-word;
}

.history-time {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

/* 移动端表单标签统一 13px */
@media (max-width: 767px) {
  .form-label {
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
