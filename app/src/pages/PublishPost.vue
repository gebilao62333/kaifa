<template>
  <PageLayout>
    <template #nav>
      <NavBar title="发布动态"></NavBar>
    </template>
    
    <view class="content">
      <textarea 
        class="text-input" 
        placeholder="分享这一刻的想法" 
        v-model="content"
        maxlength="500"
      ></textarea>
      
      <view class="image-upload">
        <view class="upload-item" v-for="(item, index) in mediaItems" :key="index">
          <video 
            v-if="item.type === 'video'" 
            class="preview" 
            :src="item.url"
          ></video>
          <image mode="aspectFill" 
            v-else 
            class="preview" 
            :src="item.url" 
            alt=""
          />
          <AppIcon v-if="item.type === 'video'" name="play" :size="14" class="video-indicator" />
          <text class="remove-btn" @click="removeMedia(index)">×</text>
        </view>
        <view class="upload-btn" v-if="mediaItems.length < 9" @click="triggerFileInput">
          <text class="icon">+</text>
          <text class="text">图片/视频</text>
        </view>
      </view>
      
      <view class="location-tag" @click="showLocationModal = true">
        <AppIcon name="map-pin" :size="20" class="icon" />
        <text class="text">{{ location || '添加位置' }}</text>
        <text class="clear-btn" v-if="location" @click.stop="location = ''">×</text>
      </view>
      
      <view class="location-modal" v-if="showLocationModal" @click.self="showLocationModal = false">
        <view class="location-modal-content">
          <view class="location-modal-header">
            <text class="location-modal-title">选择位置</text>
            <text class="location-modal-close" @click="showLocationModal = false">×</text>
          </view>
          <view class="location-current" @click="getCurrentLocation">
            <AppIcon name="map-pin" :size="18" class="location-current-icon" />
            <text class="location-current-text">{{ locationLoading ? '定位中…' : '使用当前位置' }}</text>
            <AppIcon v-if="locationLoading" name="refresh" :size="16" class="location-current-loading" />
          </view>
          <view class="location-search">
            <input 
              type="text" 
              v-model="locationSearch" 
              placeholder="搜索城市或地区"
            />
          </view>
          <view class="location-list">
            <view 
              v-for="loc in filteredLocations" 
              :key="loc"
              class="location-item"
              :class="{ selected: location === loc }"
              @click="selectLocation(loc)"
            >
              <AppIcon name="map-pin" :size="14" class="location-icon" />
              <text class="location-text">{{ loc }}</text>
              <AppIcon v-if="location === loc" name="check" :size="16" class="location-check" />
            </view>
          </view>
        </view>
      </view>
      
      <view class="topic-tag" @click="showTopicModal = true">
        <text class="icon">#</text>
        <text class="text">{{ topics.length > 0 ? topics.map(t => t.name).join('、') : '添加话题' }}</text>
      </view>
      
      <Teleport to="body">
        <view class="topic-modal" v-if="showTopicModal" @click.self="showTopicModal = false">
          <view class="topic-modal-content">
            <view class="topic-modal-header">
              <text class="topic-modal-title">选择话题</text>
              <text class="topic-modal-count">{{ topics.length }}/3</text>
            </view>
            <view class="topic-modal-body">
              <view v-for="group in topicGroups" :key="group.key" class="topic-group">
                <text class="topic-group-title">{{ group.label }}</text>
                <view class="topic-group-items">
                  <view
                    v-for="t in group.items"
                    :key="t.name"
                    class="topic-item"
                    :class="{ selected: isTopicSelected(t) }"
                    @click="toggleTopic(t)"
                  >
                    {{ t.name }}
                  </view>
                </view>
              </view>
              <text v-if="topicGroups.length === 0" class="topic-empty">暂无可选话题</text>
            </view>
            <view class="topic-modal-footer">
              <view class="topic-selected" v-if="topics.length > 0">
                <text class="topic-selected-label">已选：</text>
                <text 
                  v-for="t in topics" 
                  :key="t.name"
                  class="topic-selected-item"
                  @click="toggleTopic(t)"
                >
                  #{{ t.name }} ×
                </text>
              </view>
              <button class="topic-confirm-btn" @click="showTopicModal = false">确定</button>
            </view>
          </view>
        </view>
      </Teleport>
      
      <view class="visibility-setting">
        <text class="label">谁可以看</text>
        <view class="options">
          <view 
            class="option" 
            :class="{ active: visibility === 'public' }" 
            @click="visibility = 'public'"
          >公开</view>
          <view 
            class="option" 
            :class="{ active: visibility === 'friends' }" 
            @click="visibility = 'friends'"
          >仅关注</view>
          <view 
            class="option" 
            :class="{ active: visibility === 'private' }" 
            @click="visibility = 'private'"
          >私密</view>
          <view 
            class="option" 
            :class="{ active: visibility === 'password' }" 
            @click="visibility = 'password'"
          >密码查看</view>
          <view 
            class="option" 
            :class="{ active: visibility === 'pay' }" 
            @click="visibility = 'pay'"
          >付费查看</view>
        </view>
        <view class="visibility-input" v-if="visibility === 'password'">
          <input 
            :password="true" 
            :value="viewPassword" 
            @input="onPasswordInput"
            placeholder="请输入查看密码"
            maxlength="20"
          />
        </view>
        <view class="visibility-input" v-if="visibility === 'pay'">
          <input 
            type="number" 
            :value="viewPrice" 
            @input="onPriceInput"
            placeholder="请输入查看价格（金币）"
            min="1" max="999"
          />
        </view>
      </view>
      
      <view class="publish-btn-wrapper">
        <button class="publish-btn" @click="publish">发布</button>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '@/components/AppIcon.vue'
import { toast } from '../composables/useToast'
import circleService from '../services/circleService'
import { SLOGAN_TAGS, HOBBY_TAGS, GAME_TAGS } from '../common/constants'
import { uploadFile } from '../services/uploadService'
import regionService from '../services/regionService'
import { openFilePicker } from '../utils/filePicker'
import { useFullscreenOverlay } from '../composables/useFullscreenOverlay'
import { chooseImages, chooseVideo } from '../services/mediaPicker'
import { isApp } from '../common/platform'

const router = useRouter()

const content = ref('')
const mediaItems = ref([])
const location = ref('')
const topics = ref([])
const visibility = ref('public')
const viewPassword = ref('')
const viewPrice = ref('')
// 用 detail.value 手动绑定：uni-app 的 input 在 WebView 中 v-model 可能不更新
const onPasswordInput = (e) => { viewPassword.value = e.detail?.value ?? e.target?.value ?? '' }
const onPriceInput = (e) => { viewPrice.value = e.detail?.value ?? e.target?.value ?? '' }
const showTopicModal = ref(false)
const showLocationModal = ref(false)
// 位置选择弹层贴在屏幕底边：BottomNav 在 transform stacking context 之外，
// 桌面端 z-index 压不过它，会盖住弹层底部，打开期间隐藏底部导航
useFullscreenOverlay(computed(() => showLocationModal.value))
const locationSearch = ref('')
const locationLoading = ref(false)

const topicGroups = ref([])

// 话题池分四组：全站聚合的交友口号/兴趣爱好/擅长游戏 + 平台标签库
const TOPIC_GROUP_META = [
  { key: 'slogans', label: '交友口号' },
  { key: 'hobbies', label: '兴趣爱好' },
  { key: 'games', label: '擅长游戏' },
  { key: 'tags', label: '平台标签' }
]

// 全站聚合数据可能为空（新库/用户没填资料），用资料页同一份默认候选兜底，保证三类标签始终可选
const TOPIC_DEFAULT_NAMES = {
  slogans: SLOGAN_TAGS,
  hobbies: HOBBY_TAGS,
  games: GAME_TAGS,
  tags: []
}

const normalizeTopicItem = (item, seen) => {
  const name = String((item && item.name) || '').trim()
  const id = Number(item && item.id) > 0 ? Number(item.id) : null
  if (!name || seen.has(name)) return null
  seen.add(name)
  return { id, name }
}

const mergeTopicItems = (remoteList, defaults, seen) => {
  const candidates = Array.isArray(remoteList) ? [...remoteList] : []
  ;(defaults || []).forEach((name) => candidates.push({ name }))
  return candidates.map((item) => normalizeTopicItem(item, seen)).filter(Boolean)
}

const loadTopics = async () => {
  try {
    const res = await circleService.getTopicTagPool()
    const data = (res && res.data) || {}
    const seen = new Set()
    topicGroups.value = TOPIC_GROUP_META.map(({ key, label }) => ({
      key,
      label,
      items: mergeTopicItems(data[key], TOPIC_DEFAULT_NAMES[key], seen)
    })).filter((group) => group.items.length > 0)
  } catch (e) {
    console.warn('加载话题失败:', e)
    // 接口异常时也保证三类默认候选可用，不阻断发布
    const seen = new Set()
    topicGroups.value = TOPIC_GROUP_META
      .filter(({ key }) => TOPIC_DEFAULT_NAMES[key].length > 0)
      .map(({ key, label }) => ({
        key,
        label,
        items: mergeTopicItems([], TOPIC_DEFAULT_NAMES[key], seen)
      }))
  }
}

const popularLocations = ref([])

// 从 API 加载省份列表作为初始位置显示
const loadPopularLocations = async () => {
  try {
    const res = await regionService.getProvinces()
    if (res.code === 0 || res.code === 200) {
      const cities = res.data || res.list || []
      popularLocations.value = cities.map(c => c.name || c.label || '')
    }
  } catch (e) {
    console.error('加载热门位置失败:', e)
  }
}

onMounted(() => {
  loadPopularLocations()
  loadTopics()
})

const filteredLocations = computed(() => {
  if (!locationSearch.value) return popularLocations.value
  const search = locationSearch.value.toLowerCase()
  return popularLocations.value.filter(loc => (loc || '').toLowerCase().includes(search))
})

// 预览地址：H5 用 ObjectURL（需手动释放）；App 直接用 uni 临时路径
const addMediaItem = (file, type) => {
  if (!file || mediaItems.value.length >= 9) return
  const url = isApp ? file.path : URL.createObjectURL(file)
  mediaItems.value.push({ url, type, file })
}

// 点上传：H5 打开原生 <input type=file>；App 无法可靠触发 input，改用 mediaPicker
const triggerFileInput = () => {
  if (!isApp) {
    openFilePicker({ accept: 'image/*,video/*', multiple: true, capture: 'environment' }, handleFileChange)
    return
  }
  uni.showActionSheet({
    itemList: ['选择图片', '选择视频'],
    success: (res) => {
      if (res.tapIndex === 0) selectAppImages()
      else if (res.tapIndex === 1) selectAppVideo()
    }
  })
}

const selectAppImages = async () => {
  const remainingSlots = 9 - mediaItems.value.length
  if (remainingSlots <= 0) return
  try {
    const { supported, files } = await chooseImages(remainingSlots)
    if (supported) files.forEach((file) => addMediaItem(file, 'image'))
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

const selectAppVideo = async () => {
  if (mediaItems.value.length >= 9) return
  try {
    const { supported, file } = await chooseVideo()
    if (supported && file) addMediaItem(file, 'video')
  } catch (err) {
    toast.error(err.message || '选择视频失败')
  }
}

const handleFileChange = (event) => {
  const files = event.target.files
  if (!files || files.length === 0) return
  
  const remainingSlots = 9 - mediaItems.value.length
  const filesToAdd = Array.from(files).slice(0, remainingSlots)
  
  filesToAdd.forEach((file) => {
    addMediaItem(file, file.type.startsWith('video/') ? 'video' : 'image')
  })
  
  event.target.value = ''
}

const removeMedia = (index) => {
  const item = mediaItems.value[index]
  // 只有 H5 的 blob: ObjectURL 需要释放，App 的 uni 临时路径不能 revoke
  if (!isApp && item?.url && item.url.startsWith('blob:')) URL.revokeObjectURL(item.url)
  mediaItems.value.splice(index, 1)
}

// 释放所有本地预览 Object URL（F-14，仅 H5 的 blob:）
const revokeAllMedia = () => {
  if (isApp) return
  mediaItems.value.forEach((item) => {
    if (item?.url && item.url.startsWith('blob:')) URL.revokeObjectURL(item.url)
  })
}

onBeforeUnmount(() => {
  revokeAllMedia()
})

const selectLocation = (loc) => {
  location.value = loc
  showLocationModal.value = false
  locationSearch.value = ''
}

// 逆地理编码：H5/App 共用（uni.request 两端都可用），失败时由调用方回退经纬度文本
const resolveLocationName = async (latitude, longitude) => {
  const data = await new Promise((resolve, reject) => {
    uni.request({
      url: `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=zh`,
      timeout: 8000,
      dataType: 'json',
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data || {})
        else reject(new Error(`定位服务返回 ${res.statusCode}`))
      },
      fail: (err) => reject(new Error((err && err.errMsg) || '定位服务请求失败'))
    })
  })

  const address = data.address || {}
  const city = address.city || address.town || address.village || ''
  const district = address.suburb || address.district || ''
  return city ? (district ? `${city}·${district}` : city) : ''
}

const applyCurrentLocation = async (latitude, longitude) => {
  try {
    const name = await resolveLocationName(latitude, longitude)
    location.value = name || `${latitude.toFixed(2)}°N, ${longitude.toFixed(2)}°E`
  } catch (error) {
    location.value = `${latitude.toFixed(2)}°N, ${longitude.toFixed(2)}°E`
  }
  showLocationModal.value = false
}

// uni.getLocation 是回调式 API：Promise 化并把用户拒绝授权收口成 reject，不产生未捕获异常
const getUniLocation = () => new Promise((resolve, reject) => {
  if (typeof uni === 'undefined' || typeof uni.getLocation !== 'function') {
    reject(new Error('not_supported'))
    return
  }
  try {
    uni.getLocation({
      type: 'gcj02',
      success: (res) => resolve(res || {}),
      fail: (err) => reject(new Error((err && err.errMsg) || '定位失败'))
    })
  } catch (e) {
    reject(e)
  }
})

const locateByApp = async () => {
  locationLoading.value = true
  try {
    const { latitude, longitude } = await getUniLocation()
    await applyCurrentLocation(latitude, longitude)
  } catch (error) {
    const message = String((error && error.message) || '')
    if (message === 'not_supported') {
      toast.error('当前环境不支持定位功能')
    } else if (/deny|denied|auth|拒绝/i.test(message)) {
      toast.error('定位权限被拒绝，请在系统设置中开启定位权限')
    } else if (/timeout|超时/i.test(message)) {
      toast.error('定位请求超时')
    } else {
      toast.error('定位失败')
    }
  } finally {
    locationLoading.value = false
  }
}

const getCurrentLocation = () => {
  // App 原生端没有 navigator.geolocation，走 uni 定位；H5 保持浏览器定位逻辑
  if (isApp) {
    locateByApp()
    return
  }

  if (!navigator.geolocation) {
    toast.error('当前浏览器不支持定位功能，请手动选择位置')
    return
  }
  
  locationLoading.value = true
  
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const { latitude, longitude } = position.coords
      await applyCurrentLocation(latitude, longitude)
      locationLoading.value = false
    },
    (error) => {
      locationLoading.value = false
      switch (error.code) {
        case error.PERMISSION_DENIED:
          toast.error('定位权限被拒绝，请在浏览器设置中开启定位权限')
          break
        case error.POSITION_UNAVAILABLE:
          toast.error('无法获取你的位置信息，请手动选择位置')
          break
        case error.TIMEOUT:
          toast.error('定位超时，请稍后重试')
          break
        default:
          toast.error('定位失败')
      }
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  )
}

const isTopicSelected = (t) => topics.value.some(x => x.name === t.name)

const toggleTopic = (t) => {
  const index = topics.value.findIndex(x => x.name === t.name)
  if (index > -1) {
    topics.value.splice(index, 1)
  } else if (topics.value.length < 3) {
    topics.value.push({ id: t.id, name: t.name })
  }
}

const publish = async () => {
  if (!content.value.trim() && mediaItems.value.length === 0) {
    toast.error('请输入内容或添加图片')
    return
  }
  if (visibility.value === 'password' && !viewPassword.value.trim()) {
    toast.error('请输入查看密码')
    return
  }
  if (visibility.value === 'pay' && (!viewPrice.value || viewPrice.value <= 0)) {
    toast.error('请输入有效的查看金币数')
    return
  }
  
  const visibilityMap = {
    'public': 0,
    'friends': 1,
    'private': 2,
    'password': 3,
    'pay': 4
  }

  // 媒体文件优先前端直传 COS，拿到真实访问 URL 写库（不再存 blob: 本地临时地址）
  const imageItems = mediaItems.value.filter(item => item.type === 'image')
  const videoItems = mediaItems.value.filter(item => item.type === 'video')

  try {
    const [images, videos] = await Promise.all([
      Promise.all(imageItems.map(item => uploadFile(item.file, 'image').then(r => r.data.url))),
      Promise.all(videoItems.map(item => uploadFile(item.file, 'video').then(r => r.data.url)))
    ])

    const postData = {
      content: content.value,
      images,
      videos,
      location: location.value,
      // 与 topicNames 顺序对齐：没有标签库 id 的资料词占位 0，后端按名称复用或新建标签
      tagIds: topics.value.map(t => (Number.isInteger(t.id) && t.id > 0 ? t.id : 0)),
      topicNames: topics.value.map(t => t.name),
      visibility: visibilityMap[visibility.value] || 0
    }
    if (visibility.value === 'password') {
      postData.password = viewPassword.value
    }
    if (visibility.value === 'pay') {
      postData.price = parseFloat(viewPrice.value)
    }

    await circleService.createPost(postData)
    toast.success('发布成功')
    // 发布成功后释放本地预览 URL 再离场（F-14）
    revokeAllMedia()
    router.back()
  } catch (error) {
    console.error('发布动态错误:', error)
    toast.error(error.message || '发布失败，请稍后重试')
  }
}
</script>

<style scoped>
/* 发布按钮容器 */
.publish-btn-wrapper {
  margin-top: 20px;
  padding-bottom: env(safe-area-inset-bottom);
}

.publish-btn {
  width: 100%;
  height: 34px;
  /* 胶囊按钮：高度与内边距收紧，字号仍按 80% 缩放 */
  padding-top: 5px;
  padding-bottom: 5px;
  border-radius: 8px;
  background: var(--gradient-primary);
  color: #fff;
  font-size: calc(16px * var(--ui-scale));
  /* 行高与 34px 总高、10px 上下内边距对齐，避免文字被按钮裁切 */
  line-height: 24px;
  font-weight: 600;
  cursor: pointer;
  border: none;
  box-shadow: var(--shadow-md, 0 4px 12px rgba(102, 126, 234, 0.3));
}

.publish-btn:active {
  transform: scale(0.97);
}

.content {
  padding: var(--space-sm) 0 0;
}

.text-input {
  width: 100%;
  min-height: 150px;
  border: var(--card-border, 1px solid var(--border));
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  padding: 16px;
  font-size: 16px;
  outline: none;
  resize: none;
  box-sizing: border-box;
}

.image-upload {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 10px 0;
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: 10px;
}

.upload-item {
  position: relative;
}

.preview {
  width: 100px;
  height: 100px;
  border-radius: 8px;
  object-fit: cover;
}

.remove-btn {
  position: absolute;
  top: -8px;
  right: -8px;
  width: 24px;
  height: 24px;
  background: rgba(0,0,0,0.6);
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  cursor: pointer;
}

.video-indicator {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 36px;
  height: 36px;
  background: rgba(0,0,0,0.5);
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.upload-btn {
  width: 100px;
  height: 100px;
  border: 2px dashed var(--border-strong);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
}

.upload-btn .icon {
  font-size: 32px;
  color: var(--text-muted);
}

.upload-btn .text {
  font-size: 12px;
  color: var(--text-muted);
}

.location-tag, .topic-tag {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 14px 16px;
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  cursor: pointer;
  margin: 12px 0 0;
}

.topic-tag .icon {
  font-size: var(--font-xl);
}

.location-tag .text, .topic-tag .text {
  font-size: var(--font-base);
  color: var(--text-primary);
  flex: 1;
}

.visibility-setting {
  margin-top: 12px;
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: 8px 8px 16px;
}

.visibility-setting .label {
  font-size: var(--font-base);
  color: var(--text-primary);
  font-weight: 500;
  display: block;
  margin-bottom: 12px;
}

.visibility-setting .options {
  display: flex;
  height: 36px;
  /* 5 个选项在 320 宽下各分 43px，收窄间距后每项宽度 ≥44px */
  gap: 10px;
}

.visibility-setting .option {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  /* 选项宽度 ≥44px，高度统一 36px */
  min-width: 44px;
  height: 36px;
  min-height: 36px;
  padding: 0 4px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  cursor: pointer;
  touch-action: manipulation;
}

.visibility-setting .option.active {
  border-color: var(--color-primary);
  color: var(--color-primary);
  background: rgba(102, 126, 234, 0.05);
}

.visibility-setting .visibility-input {
  margin-top: 12px;
}

/* H5 下 input 被编译成 uni-input，容器没有默认高度会让内部输入框塌陷成不可见 */
.visibility-setting .visibility-input uni-input {
  display: block;
  width: 100%;
  height: 42px;
}

.visibility-setting .visibility-input input {
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: 14px;
  box-sizing: border-box;
}

.visibility-setting .visibility-input input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.topic-modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 1000;
}

.topic-modal-content {
  width: 100%;
  max-width: var(--layout-max-width-pc, 650px);
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
}

/* 弹窗已 teleport 到 body：桌面端自行贴合 800×1200 画布并等比缩放，
   否则会落在画布外，被层级更高的固定底栏遮住底部 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .topic-modal {
    inset: auto;
    width: 800px;
    height: 1200px;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%) scale(var(--app-scale, 1));
    transform-origin: center center;
    border-radius: 10px;
    overflow: hidden;
  }

  .topic-modal-content {
    max-height: 840px;
  }
}
/* #endif */

.topic-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--divider);
}

.topic-modal-title {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
}

.topic-modal-count {
  font-size: 14px;
  color: var(--text-muted);
}

.topic-modal-body {
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  flex: 1;
}

.topic-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.topic-group-title {
  font-size: 13px;
  color: var(--text-muted);
  font-weight: 500;
}

.topic-group-items {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.topic-empty {
  font-size: 14px;
  color: var(--text-muted);
  text-align: center;
  padding: 12px 0;
}

.topic-item {
  padding: 8px 16px;
  background: var(--surface-sunken, #f2f3f7);
  border-radius: 20px;
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
}

.topic-item:hover {
  background: #eee;
}

.topic-item.selected {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  border-color: var(--color-primary);
}

.topic-modal-footer {
  padding: 12px 20px 20px;
  border-top: 1px solid var(--divider);
}

.topic-selected {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.topic-selected-label {
  font-size: 14px;
  color: var(--text-muted);
  line-height: 28px;
}

.topic-selected-item {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  padding: 4px 12px;
  border-radius: 14px;
  font-size: 13px;
  cursor: pointer;
}

.topic-confirm-btn {
  width: 100%;
  /* 胶囊统一缩小 20%：宽度保持满宽，高度（内边距）与字号按 80% */
  padding: calc(12px * var(--ui-scale));
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 24px;
  font-size: calc(16px * var(--ui-scale));
  cursor: pointer;
}

.location-tag .clear-btn {
  margin-left: auto;
  font-size: 16px;
  color: var(--text-muted);
  cursor: pointer;
}

.location-modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 1000;
}

.location-modal-content {
  width: 100%;
  max-width: var(--layout-max-width-pc, 650px);
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
}

.location-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--divider);
}

.location-modal-title {
  font-size: 16px;
  font-weight: bold;
  color: var(--text-primary);
}

.location-modal-close {
  font-size: 24px;
  color: var(--text-muted);
  cursor: pointer;
}

.location-current {
  display: flex;
  align-items: center;
  padding: 14px 20px;
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.1) 0%, rgba(118, 75, 162, 0.1) 100%);
  cursor: pointer;
  transition: background 0.2s;
}

.location-current:hover {
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.15) 0%, rgba(118, 75, 162, 0.15) 100%);
}

.location-current-icon {
  margin-right: 10px;
}

.location-current-text {
  flex: 1;
  font-size: var(--font-base);
  color: var(--color-primary);
  font-weight: 500;
}

.location-current-loading {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.location-search {
  padding: 12px 20px;
  border-bottom: 1px solid var(--divider);
}

/* H5 下 input 被编译成 uni-input，容器没有默认高度会让内部输入框塌陷成不可见 */
.location-search uni-input {
  display: block;
  width: 100%;
  height: 42px;
}

.location-search input {
  width: 100%;
  height: 42px;
  padding: 0 14px;
  border: 1px solid var(--border-strong);
  border-radius: 20px;
  font-size: 14px;
  box-sizing: border-box;
}

.location-search input:focus {
  outline: none;
  border-color: var(--color-primary);
}

.location-list {
  padding: 8px 20px;
  overflow-y: auto;
  flex: 1;
}

.location-item {
  display: flex;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid var(--divider);
  cursor: pointer;
}

.location-item:last-child {
  border-bottom: none;
}

.location-item.selected .location-text {
  color: var(--color-primary);
}

.location-icon {
  margin-right: 10px;
}

.location-text {
  flex: 1;
  font-size: 14px;
  color: var(--text-primary);
}

.location-check {
  color: var(--color-primary);
}

/* 移动端表单标签统一 13px */
@media (max-width: 767px) {
  .visibility-setting .label {
    font-size: var(--font-sm);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: 12px 0;
  }
}
/* #endif */
</style>
