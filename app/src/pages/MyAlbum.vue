<template>
  <PageLayout>
    <template #nav>
      <NavBar title="我的相册">
        <template #right>
          <view class="add-btn" role="button" @click="handleAddClick"><AppIcon name="plus" :size="22" /></view>
        </template>
      </NavBar>
    </template>

    <view class="content">
      <view class="album-info" v-if="!isLoading">
        <view class="album-stats">
          <view class="stat-item">
            <view class="stat-num">{{ totalPhotos }}</view>
            <view class="stat-label">照片</view>
          </view>
          <view class="stat-item">
            <view class="stat-num">{{ totalViews }}</view>
            <view class="stat-label">浏览</view>
          </view>
          <view class="stat-item">
            <view class="stat-num">{{ totalLikes }}</view>
            <view class="stat-label">获赞</view>
          </view>
        </view>
      </view>

      <!-- 相册名分组筛选：null=全部，''=未分组，其余=具体相册名 -->
      <view class="album-filter" v-if="!isLoading && albumNameList.length > 0">
        <text class="filter-chip" :class="{ active: activeAlbumName === null }" role="button" @click="selectAlbum(null)">全部</text>
        <text class="filter-chip" :class="{ active: activeAlbumName === '' }" role="button" @click="selectAlbum('')">未分组</text>
        <view
          v-for="item in albumNameList"
          :key="item.name"
          class="filter-chip"
          :class="{ active: activeAlbumName === item.name }"
          role="button"
          @click="selectAlbum(item.name)"
        >{{ item.name }} {{ item.count }}<view class="chip-del" role="button" @click.stop="askDeleteAlbum(item)"><AppIcon name="x" :size="15" /></view></view>
      </view>

      <StateBlock v-if="isLoading" state="loading" loading-text="加载中…" />

      <!-- 「全部」：相册封面墙，封面=分组最新照片，点击进入对应分组 -->
      <view class="cover-grid" v-else-if="activeAlbumName === null && coverList.length > 0">
        <view class="cover-item" v-for="item in coverList" :key="item.key" @click="selectAlbum(item.key)">
          <SafeImage
            class="cover-img"
            :src="item.cover"
            :fallback="item.label"
            mode="aspectFill"
          />
          <view class="cover-meta">
            <text class="cover-name">{{ item.label }}</text>
            <text class="cover-count">{{ item.count }} 张</text>
          </view>
        </view>
      </view>

      <!-- 具体分组/未分组内：平铺照片 -->
      <view class="album-grid" v-else-if="activeAlbumName !== null && photos.length > 0">
        <view class="photo-item" v-for="photo in photos" :key="photo.id" @click="viewPhoto(photo)">
          <SafeImage
            class="photo-img"
            :src="photo.url"
            :fallback="photo.description || 'photo'"
            mode="aspectFill"
          />
          <view class="photo-album-badge" v-if="photo.albumName">{{ photo.albumName }}</view>
          <view class="photo-del" role="button" aria-label="删除照片" @click.stop="deletePhotoItem(photo)">
            <AppIcon name="trash" :size="13" style="color:#fff" />
          </view>
          <view class="photo-overlay">
            <view class="photo-likes" :class="{ active: photo.isLiked }" @click.stop="toggleLike(photo)">
              <AppIcon :name="photo.isLiked ? 'heart-filled' : 'heart'" :size="14" :style="{ color: photo.isLiked ? '#ef4444' : '#fff' }" /> {{ photo.likeCount }}
            </view>
          </view>
        </view>
      </view>

      <StateBlock
        v-else-if="!isLoading"
        state="empty"
        empty-icon="camera"
        empty-text="暂无照片"
        empty-hint="点击右上角添加照片"
        fill
      />

      <view class="load-more" v-if="activeAlbumName !== null && hasMore && !isLoading" @click="loadMore">
        加载更多
      </view>
    </view>

    <view class="viewer" v-if="currentPhoto" @click.self="closeViewer">
      <view class="viewer-close" @click="closeViewer"><AppIcon name="x" :size="20" /></view>
      <SafeImage
        class="viewer-img"
        :src="currentPhoto.url"
        :fallback="currentPhoto.description || 'photo'"
        mode="aspectFit"
        style="width:100%;height:70vh;"
      />
      <view class="viewer-info">
        <view class="viewer-desc" v-if="currentPhoto.description">{{ currentPhoto.description }}</view>
        <view class="viewer-time">{{ formatDate(currentPhoto.createdAt) }}</view>
      </view>
      <view class="viewer-actions">
        <button class="viewer-btn like-btn" :class="{ active: currentPhoto.isLiked }" @click="toggleLike(currentPhoto)">
          <AppIcon :name="currentPhoto.isLiked ? 'heart-filled' : 'heart'" :size="14" style="color:#fff;vertical-align:-2px" /> {{ currentPhoto.isLiked ? '取消点赞' : '点赞' }}
        </button>
        <button class="viewer-btn delete-btn" @click="deleteCurrentPhoto">删除</button>
      </view>
    </view>

    <CenterModal
      :model-value="showAdd"
      title="添加照片"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="!$event && cancelAdd()"
    >
          <view class="upload-area" role="button" @click="triggerUpload" ref="uploadArea">
            <view class="upload-icon"><AppIcon name="camera" :size="40" style="color:#999" /></view>
            <view class="upload-text">点击上传照片</view>
            <view class="upload-hint">支持 jpg、png 格式，可多选</view>
          </view>
          <view class="desc-input" v-if="previewUrls.length > 0">
            <input
              type="text"
              v-model="photoAlbumName"
              placeholder="相册名（可选，用于分组）"
              class="description-input"
              maxlength="20"
            />
          </view>
          <view class="desc-input" v-if="previewUrls.length > 0">
            <input
              type="text"
              v-model="photoDescription"
              placeholder="添加描述"
              class="description-input"
              maxlength="50"
            />
          </view>
          <view class="privacy-section" v-if="previewUrls.length > 0">
            <view class="privacy-title">隐私设置</view>
            <view class="privacy-options">
              <!-- uni-app 会把 <input type="radio"> 编译成文本输入框，这里用自定义点选 chip -->
              <view
                v-for="opt in privacyOptions"
                :key="opt.value"
                class="privacy-option"
                :class="{ active: privacySetting === opt.value }"
                role="button"
                @click="privacySetting = opt.value"
              >
                <text>{{ opt.label }}</text>
              </view>
            </view>
            <view class="privacy-password" v-if="privacySetting === 'password'">
              <!-- uni-app 没有 type="password"，用 password 布尔属性 -->
              <input type="text" password v-model="privacyPassword" placeholder="设置访问密码" class="password-input" />
            </view>
            <view class="privacy-price" v-if="privacySetting === 'paid'">
              <input type="number" v-model="privacyPrice" placeholder="设置查看价格（金币）" class="price-input" min="0" max="999" />
            </view>
          </view>
          <view class="preview-list" v-if="previewUrls.length > 0">
            <view class="preview-item" v-for="(preview, index) in previewUrls" :key="index">
              <image mode="aspectFill" class="preview-img" :src="preview.url" alt="" />
              <view class="preview-remove" role="button" @click="removePreview(index)">
                <AppIcon name="x" :size="14" />
              </view>
            </view>
          </view>

      <template #footer>
        <button class="modal-btn cancel" @click="cancelAdd">取消</button>
        <button class="modal-btn confirm" :disabled="previewUrls.length === 0 || isUploading" @click="confirmAdd">
          {{ isUploading ? '上传中…' : '确定' }}
        </button>
      </template>
    </CenterModal>

    <!-- 相册名分组删除确认：仅移出分组 或 连照片一起删 -->
    <CenterModal
      :model-value="showAlbumDelModal"
      title="删除分组"
      max-width="460px"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="!$event && cancelDeleteAlbum()"
    >
      <view class="album-del-body">
        <text class="album-del-tip">删除分组「{{ pendingDelAlbum?.name }}」（共 {{ pendingDelAlbum?.count }} 张照片）？</text>
      </view>
      <template #footer>
        <view class="modal-btns">
          <button class="modal-btn cancel" :disabled="isDeletingAlbum" @click="cancelDeleteAlbum">取消</button>
          <button class="modal-btn confirm" :disabled="isDeletingAlbum" @click="confirmDeleteAlbum(false)">仅删除分组</button>
          <button class="modal-btn danger" :disabled="isDeletingAlbum" @click="confirmDeleteAlbum(true)">删除分组及照片</button>
        </view>
      </template>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { albumService } from '@/services/albumService'
import { isLoggedIn } from '@/common/common'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import { toast } from '../composables/useToast'
import { confirm } from '../composables/useConfirm'
import { chooseImages } from '../services/mediaPicker'
import { openFilePicker } from '../utils/filePicker'
import { isApp } from '../common/platform'
import { useFullscreenOverlay } from '../composables/useFullscreenOverlay'

const router = useRouter()

const isLoading = ref(false)
// 并发守卫：与 UI loading 解耦。silent 刷新不显示 loading，但仍需阻止并发请求
const requesting = ref(false)
const isUploading = ref(false)
const photos = ref([])
const currentPage = ref(1)
const hasMore = ref(false)
const currentPhoto = ref(null)
// 查看器是全屏黑色视图：BottomNav 在 uni-app 的 transform stacking context 之外，
// z-index 压不过它，会在桌面端盖住底部操作条，打开期间改为隐藏底部导航
useFullscreenOverlay(computed(() => !!currentPhoto.value))
const showAdd = ref(false)
const previewUrls = ref([])
const photoDescription = ref('')
// 相册名分组：上传时命名；activeAlbumName null=全部、''=未分组、其余=具体相册名
const photoAlbumName = ref('')
const albumNameList = ref([])
const activeAlbumName = ref(null)
const privacySetting = ref('public')
const privacyOptions = [
  { value: 'public', label: '公开' },
  { value: 'friends', label: '仅关注' },
  { value: 'password', label: '密码查看' },
  { value: 'paid', label: '付费查看' },
  { value: 'private', label: '仅自己可见' }
]
const privacyPassword = ref('')
const privacyPrice = ref(0)
// App 端 uni.chooseImage 单次最多 9 张；相册总数上限仍由后端额度（基础 20 / VIP 扩容 50）校验
const MAX_PICK_COUNT = 9

const serverTotal = ref(0)
const totalPhotos = computed(() => serverTotal.value || photos.value.length)
const totalViews = computed(() => photos.value.reduce((sum, p) => sum + (p.views || 0), 0))
const totalLikes = computed(() => photos.value.reduce((sum, p) => sum + (Number(p.likeCount) || 0), 0))

// 「全部」视图的封面列表：命名分组在前（接口已按张数降序），未分组有照片时垫后
const coverList = computed(() => {
  const covers = albumNameList.value.map(item => ({ key: item.name, label: item.name, count: item.count, cover: item.cover || '' }))
  if (serverTotal.value > 0) {
    const namedCount = covers.reduce((sum, item) => sum + item.count, 0)
    if (serverTotal.value > namedCount) {
      const ungrouped = photos.value.find(p => !p.albumName)
      covers.push({ key: '', label: '未分组', count: serverTotal.value - namedCount, cover: ungrouped ? ungrouped.url : '' })
    }
  }
  return covers
})

const checkLogin = () => {
  if (!isLoggedIn()) {
    router.push('/login')
    return false
  }
  return true
}

const handleAddClick = () => {
  if (checkLogin()) {
    showAdd.value = true
  }
}

const loadPhotos = async (page = 1, append = false, silent = false) => {
  if (requesting.value) return
  requesting.value = true
  if (!silent) isLoading.value = true
  try {
    const result = await albumService.getPhotos(page, activeAlbumName.value === null ? undefined : activeAlbumName.value)
    // 后端成功码为 200（request 层对 2xx 归一），列表/总数在 data.list/data.total
    if (result.code === 0 || result.code === 200) {
      const payload = result.data || {}
      const list = Array.isArray(payload.list) ? payload.list : []
      photos.value = append ? [...photos.value, ...list] : list
      serverTotal.value = Number(payload.total) || photos.value.length
      hasMore.value = photos.value.length < serverTotal.value
      currentPage.value = page
    }
  } catch (error) {
    console.error('加载照片失败:', error)
  } finally {
    requesting.value = false
    if (!silent) isLoading.value = false
  }
}

const loadMore = () => {
  if (hasMore.value) {
    loadPhotos(currentPage.value + 1, true)
  }
}

// 相册名 chips：静默拉取，失败不影响主列表
const loadAlbumNames = async () => {
  try {
    const result = await albumService.getAlbumNames()
    if (result.code === 0 || result.code === 200) {
      albumNameList.value = Array.isArray(result.data) ? result.data : []
    }
  } catch (e) { /* 静默 */ }
}

const selectAlbum = (name) => {
  if (activeAlbumName.value === name) return
  activeAlbumName.value = name
  currentPage.value = 1
  loadPhotos(1)
}

// 相册名分组删除
const showAlbumDelModal = ref(false)
const pendingDelAlbum = ref(null)
const isDeletingAlbum = ref(false)

const askDeleteAlbum = (item) => {
  pendingDelAlbum.value = item
  showAlbumDelModal.value = true
}

const cancelDeleteAlbum = () => {
  showAlbumDelModal.value = false
  pendingDelAlbum.value = null
}

const confirmDeleteAlbum = async (purge) => {
  if (!pendingDelAlbum.value || isDeletingAlbum.value) return
  isDeletingAlbum.value = true
  try {
    await albumService.deleteAlbumName(pendingDelAlbum.value.name, purge)
    toast.success(purge ? '分组及照片已删除' : '已移出分组')
    // 当前正停留在被删分组时回「全部」；其余情况也刷新（移出/删除都会改变当前列表）
    if (activeAlbumName.value === pendingDelAlbum.value.name) activeAlbumName.value = null
    currentPage.value = 1
    cancelDeleteAlbum()
    loadPhotos(1)
    loadAlbumNames()
  } catch (error) {
    // 透传后端业务原因（空名/权限等）
    toast.error(error?.msg || '删除失败')
  } finally {
    isDeletingAlbum.value = false
  }
}

const viewPhoto = (photo) => {
  currentPhoto.value = { ...photo }
}

const closeViewer = () => {
  currentPhoto.value = null
}

const toggleLike = async (photo) => {
  if (!checkLogin()) return
  try {
    const result = await albumService.likePhoto(photo.id)
    if (result.code === 0 || result.code === 200) {
      const updated = result.data || {}
      const patch = { isLiked: !!updated.isLiked, likeCount: Number(updated.likeCount) || 0 }
      const index = photos.value.findIndex(p => p.id === photo.id)
      if (index !== -1) {
        photos.value[index] = { ...photos.value[index], ...patch }
      }
      if (currentPhoto.value && currentPhoto.value.id === photo.id) {
        currentPhoto.value = { ...currentPhoto.value, ...patch }
      }
    }
  } catch (error) {
    toast.error(error.message || '点赞失败，请稍后重试')
  }
}

// 网格照片与查看器共用的删除逻辑：级联清理由后端负责，前端同步列表/总数/分组封面
const doDeletePhoto = async (photo) => {
  if (!photo) return false
  if (!(await confirm({ content: '确定要删除这张照片吗？', danger: true }))) return false
  const result = await albumService.deletePhoto(photo.id)
  if (result.code === 0 || result.code === 200) {
    photos.value = photos.value.filter(p => p.id !== photo.id)
    serverTotal.value = Math.max(0, serverTotal.value - 1)
    // 分组的最后一张照片被删时封面墙需同步移除该分组
    loadAlbumNames()
    return true
  }
  toast.error(result.message || '删除失败，请稍后重试')
  return false
}

// 照片网格右上角的删除按钮
const deletePhotoItem = async (photo) => {
  await doDeletePhoto(photo)
}

const deleteCurrentPhoto = async () => {
  if (await doDeletePhoto(currentPhoto.value)) {
    currentPhoto.value = null
  }
}

// App 端没有可点击的 <input type=file>，统一走 mediaPicker（相册/相机）
const triggerUpload = async () => {
  if (!isApp) { openFilePicker({ accept: 'image/*', multiple: true }, handleFileChange); return }
  const remaining = MAX_PICK_COUNT - previewUrls.value.length
  if (remaining <= 0) {
    toast.error(`一次最多添加 ${MAX_PICK_COUNT} 张图片`)
    return
  }
  try {
    const { supported, files } = await chooseImages(remaining)
    if (supported && files.length) await appendPreviewFiles(files)
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

// H5 与 App 共用：H5 仍用 FileReader 转 dataURL 预览（file 原样保留给确认上传），
// App 直接用 mediaPicker 的临时路径预览，确认时把 { path, ... } 交给 uploadFile
const appendPreviewFile = (file) => new Promise((resolve) => {
  if (isApp) {
    previewUrls.value.push({ url: file.path, file })
    resolve()
    return
  }
  const reader = new FileReader()
  reader.onload = (event) => {
    previewUrls.value.push({
      url: event.target?.result || '',
      file: file
    })
    resolve()
  }
  reader.readAsDataURL(file)
})

const appendPreviewFiles = async (files) => {
  for (const file of files) {
    // H5 保持原有「一次选择不限张数」的行为；App 受 uni.chooseImage 单批上限约束
    if (isApp && previewUrls.value.length >= MAX_PICK_COUNT) break
    await appendPreviewFile(file)
  }
}

const handleFileChange = async (e) => {
  const files = e.target.files
  const picked = files ? Array.from(files) : []
  e.target.value = ''
  if (!picked.length) return
  previewUrls.value = []
  await appendPreviewFiles(picked)
}

const clearPreview = () => {
  previewUrls.value = []
  photoDescription.value = ''
  photoAlbumName.value = ''
  privacySetting.value = 'public'
  privacyPassword.value = ''
  privacyPrice.value = 0
}

const removePreview = (index) => {
  previewUrls.value.splice(index, 1)
}

const cancelAdd = () => {
  clearPreview()
  showAdd.value = false
}

const confirmAdd = async () => {
  if (previewUrls.value.length === 0 || isUploading.value) return

  isUploading.value = true
  // 逐张隔离：单张失败（格式/大小/网络）不再中断整批，也不丢已成功的结果
  const totalCount = previewUrls.value.length
  const uploadResults = []
  let firstError = ''
  for (let i = 0; i < previewUrls.value.length; i++) {
    const previewItem = previewUrls.value[i]
    try {
      const result = await albumService.uploadPhoto(
        previewItem.file,
        photoDescription.value,
        privacySetting.value,
        privacyPassword.value,
        privacyPrice.value,
        photoAlbumName.value
      )
      if (result?.data) {
        // 后端上传返回 { id, url }，补齐列表展示字段，避免新照片点赞/计数为 undefined
        uploadResults.push({ ...result.data, isLiked: false, likeCount: 0, albumName: photoAlbumName.value.trim() })
      } else if (!firstError) {
        firstError = '上传失败'
      }
    } catch (error) {
      if (!firstError) firstError = error?.message || '上传失败，请稍后重试'
    }
  }

  if (uploadResults.length > 0) {
    photos.value.unshift(...uploadResults)
    serverTotal.value += uploadResults.length
    loadAlbumNames()
    cancelAdd()
    if (uploadResults.length < totalCount) {
      // 失败原因（相册额度/格式/大小等）必须透出，不能只剩「部分失败」
      toast.warning(`成功 ${uploadResults.length} 张，失败 ${totalCount - uploadResults.length} 张${firstError ? `：${firstError}` : ''}`)
    }
  } else {
    toast.error(firstError || '上传失败')
  }
  isUploading.value = false
}

const formatDate = (dateStr) => {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// 返回相册页时静默刷新第一页，不闪骨架屏、不重复首载
const refreshOnShow = () => {
  if (!isLoggedIn()) return
  currentPage.value = 1
  loadPhotos(1, false, true)
}

onMounted(() => {
  if (checkLogin()) {
    loadPhotos()
    loadAlbumNames()
  }
})
// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})
</script>

<style scoped>
/* 导航结构由 NavBar 提供，这里只保留右上角「+」的样式（SVG 图标天然居中） */
.add-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--color-primary);
  cursor: pointer;
}

.content {
  padding: var(--space-sm) 0 0;
}

.album-info {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  /* 固定 50px 高：纵向留白收到 8px，避免统计数字与标签溢出卡片 */
  height: 50px;
  padding: 8px var(--space-md);
  /* 左右留白由 .content 的 20px padding 提供，避免双重留白 */
  margin: 0;
  display: flex;
  align-items: center;
  gap: 24px;
}

.album-stats {
  flex: 1;
  display: flex;
  justify-content: space-around;
}

.stat-item {
  text-align: center;
}

.stat-num {
  font-size: 24px;
  font-weight: bold;
  color: var(--text-primary);
  margin-bottom: 4px;
}

.stat-label {
  font-size: 13px;
  color: var(--text-muted);
}

.loading-state {
  text-align: center;
  padding: 60px 20px;
}

.loading-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid var(--border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto 16px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.loading-text {
  font-size: 14px;
  color: var(--text-muted);
}

/* 相册名分组筛选 chips */
.album-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  margin-bottom: 10px;
  min-height: 40px;
  font-size: var(--font-sm);
}

.filter-chip {
  padding: 5px 12px;
  background: var(--surface-sunken, #f5f5f5);
  border-radius: 999px;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  cursor: pointer;
}

.filter-chip.active {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  font-weight: 500;
}

/* chip 右上角删除入口：stopPropagation 后触发，不误切筛选 */
.chip-del {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: 4px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.08);
  color: var(--text-secondary, #999);
  vertical-align: -2px;
}

.filter-chip.active .chip-del {
  background: rgba(255, 255, 255, 0.6);
  color: var(--color-primary);
}

.album-del-body {
  padding: 4px 2px;
}

.album-del-tip {
  font-size: 14px;
  color: var(--text-primary, #333);
}

/* 照片左上角相册名角标 */
.photo-album-badge {
  position: absolute;
  top: 6px;
  left: 6px;
  max-width: calc(100% - 12px);
  padding: 2px 8px;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  border-radius: 999px;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  z-index: 2;
}

.album-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

/* 「全部」相册封面墙：与照片网格同宽同间距 */
.cover-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding-left: 10px;
  padding-right: 10px;
}

.cover-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
}

.cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-meta {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 8px;
  background: linear-gradient(transparent, rgba(0,0,0,0.55));
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cover-name {
  font-size: 13px;
  color: #fff;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cover-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.photo-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
}

.photo-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 照片右上角删除按钮：层级高于相册名角标，点击不触发查看器 */
.photo-del {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 3;
  transition: background 0.2s;
}

.photo-del:hover {
  background: #ff4d4f;
}

.photo-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 8px;
  background: linear-gradient(transparent, rgba(0,0,0,0.5));
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.photo-likes {
  font-size: 14px;
  color: white;
  cursor: pointer;
  transition: transform 0.2s;
}

.photo-likes.active {
  transform: scale(1.1);
}

.photo-likes:hover {
  transform: scale(1.1);
}

.load-more {
  text-align: center;
  padding: 16px;
  color: var(--color-primary);
  font-size: 14px;
  cursor: pointer;
}

.viewer {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: #000;
  z-index: 1000;
  display: flex;
  flex-direction: column;
}

.viewer-close {
  position: absolute;
  top: 20px;
  right: 20px;
  width: 40px;
  height: 40px;
  background: rgba(255,255,255,0.2);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  cursor: pointer;
  z-index: 10;
}

.viewer-img {
  flex: 1;
  width: 100%;
  object-fit: contain;
}

.viewer-info {
  padding: 16px 20px;
  background: rgba(0,0,0,0.7);
}

.viewer-desc {
  color: white;
  font-size: 14px;
  margin-bottom: 8px;
}

.viewer-time {
  color: rgba(255,255,255,0.6);
  font-size: 12px;
}

.viewer-actions {
  padding: 20px;
  display: flex;
  justify-content: center;
  gap: 16px;
}

.viewer-btn {
  padding: 12px 24px;
  font-size: 14px;
  border: none;
  border-radius: 25px;
  cursor: pointer;
}

.like-btn {
  background: #333;
  color: white;
}

.like-btn.active {
  background: #ff6b6b;
}

.delete-btn {
  background: #ff6b6b;
  color: white;
}

/* 弹层容器/标题/滚动区由 CenterModal 提供（overlay-class="modal" 保留旧类名） */
.upload-area {
  border: 2px dashed var(--border-strong);
  border-radius: var(--card-radius, 12px);
  padding: 32px 20px;
  text-align: center;
  cursor: pointer;
  transition: all 0.3s;
  background: var(--surface-sunken, #fafafa);
}

.upload-area:hover {
  border-color: var(--color-primary);
  background: rgba(102,126,234,0.08);
}

.upload-area.dragover {
  border-color: var(--color-primary);
  background: rgba(102,126,234,0.12);
  transform: scale(1.02);
}

.upload-icon {
  margin-bottom: 10px;
  opacity: 0.8;
}

.upload-text {
  font-size: var(--font-base);
  color: var(--text-primary);
  margin-bottom: 6px;
  font-weight: 500;
}

.upload-hint {
  font-size: 12px;
  color: var(--text-muted);
}

.desc-input {
  margin-top: 18px;
}

.desc-input + .desc-input {
  margin-top: 10px;
}

.description-input {
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  font-size: 14px;
  box-sizing: border-box;
  background: var(--surface-sunken, #fafafa);
  transition: all 0.2s;
}

.description-input:focus {
  outline: none;
  border-color: var(--color-primary);
  background: var(--surface, #fff);
  box-shadow: 0 0 0 3px rgba(102,126,234,0.1);
}

.preview-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-top: 18px;
}

.preview-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: var(--card-radius, 12px);
  overflow: hidden;
}

.preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview-remove {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 26px;
  height: 26px;
  background: rgba(0,0,0,0.7);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  cursor: pointer;
  transition: all 0.2s;
}

.preview-remove:hover {
  background: rgba(255,107,107,0.9);
  transform: scale(1.1);
}

.privacy-section {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--divider);
}

.privacy-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
  margin-bottom: 10px;
}

.privacy-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.privacy-option {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  background: var(--surface-sunken, #f8f8f8);
  border-radius: 16px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}

/* H5 把 <text> 编译成 <uni-text>，标签选择器需双写 */
.privacy-option text,
.privacy-option uni-text {
  font-size: 13px;
  color: var(--text-secondary);
}

.privacy-option.active {
  background: var(--bg-primary-soft);
}

.privacy-option.active text,
.privacy-option.active uni-text {
  color: var(--color-primary);
  font-weight: 500;
}

.privacy-password,
.privacy-price {
  margin-top: 12px;
}

.password-input,
.price-input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 14px;
  box-sizing: border-box;
}

.password-input:focus,
.price-input:focus {
  outline: none;
  border-color: var(--color-primary);
}

/* 底部操作按钮由 CenterModal 的 #footer 插槽排版，这里只定义按钮本身 */
/* 多个按钮横向等分排列（去掉这个容器时 uni-button 会按块级上下堆叠） */
.modal-btns {
  flex: 1;
  display: flex;
  gap: 12px;
}

.modal-btn {
  flex: 1;
  height: 44px;
  /* uni-button 默认 line-height 约 2.56em + 左右 padding，固定高度下文字会被顶到上沿 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  font-size: var(--font-lg);
  font-weight: 600;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: opacity var(--duration-fast) var(--ease-standard);
}

.modal-btn.cancel {
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
}

.modal-btn.danger {
  color: #fff;
  background: #ff4d4f;
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.modal-btn.danger:disabled,
.modal-btn.danger[disabled="true"] {
  opacity: 0.5;
}

.modal-btn.confirm {
  color: #fff;
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.modal-btn.confirm:active:not(:disabled):not([disabled="true"]) {
  opacity: 0.7;
}

.modal-btn.confirm:disabled,
.modal-btn.confirm[disabled="true"] {
  color: var(--text-hint);
  background: var(--surface-sunken, #f0f0f0);
  cursor: not-allowed;
  box-shadow: none;
}

/* 取消按钮本身是浅灰底，禁用时改成提示色 + 实心态，不再只靠半透明 */
.modal-btn.cancel:disabled,
.modal-btn.cancel[disabled="true"] {
  color: var(--text-hint);
  opacity: 1;
  cursor: not-allowed;
}
/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: 20px 0;
  }
}
/* #endif */
</style>