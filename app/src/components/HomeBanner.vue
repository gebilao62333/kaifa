<template>
  <view class="banner-section">
    <view class="banner-swiper" @touchstart="onTouchStart" @touchend="onTouchEnd">
      <view class="banner-track" :style="{ transform: `translateX(-${currentBannerIndex * 100}%)` }">
        <view v-for="(banner, index) in banners" :key="index" class="banner-slide">
          <image
            v-if="!imageFailed[index]"
            mode="aspectFill"
            class="banner-image"
            :src="banner.image"
            :alt="banner.title"
            @error="onImageError(index)"
            @click="onBannerClick(banner)"
          />
          <view v-else class="banner-fallback" @click="onBannerClick(banner)">
            <text class="banner-fallback-title">{{ banner.title || '活动' }}</text>
            <text class="banner-fallback-hint">点击查看</text>
          </view>
          <!-- 底部渐变遮罩 + 左对齐标题：图片偏亮时文字仍可读 -->
          <view v-if="!imageFailed[index] && banner.title" class="banner-caption" @click="onBannerClick(banner)">
            <text class="banner-caption-title">{{ banner.title }}</text>
          </view>
        </view>
      </view>
      <!-- 指示点仅展示当前页，不承担点击：6px 圆点无法满足 44px 热区，
           翻页由左右滑动与自动轮播完成 -->
      <view class="banner-dots" aria-hidden="true">
        <view
          v-for="(banner, index) in banners"
          :key="index"
          class="dot-wrap"
        >
          <text class="dot" :class="{ active: currentBannerIndex === index }"></text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'

const props = defineProps({
  banners: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['banner-click'])

const currentBannerIndex = ref(0)
// 运营位图片可能尚未上传/丢失：失败时用标题占位，避免首页出现 200px 空白
const imageFailed = ref({})
const onImageError = (index) => {
  imageFailed.value = { ...imageFailed.value, [index]: true }
}
let autoPlayTimer = null
let touchStartX = 0
let touchEndX = 0
// H5 切到后台时浏览器可能降频甚至暂停定时器，主动停掉避免不可见时仍触发渲染
let pageHidden = typeof document !== 'undefined' && document.hidden

const startAutoPlay = () => {
  stopAutoPlay()
  if (pageHidden || props.banners.length === 0) return
  autoPlayTimer = setInterval(() => {
    currentBannerIndex.value = (currentBannerIndex.value + 1) % props.banners.length
  }, 3000)
}

const stopAutoPlay = () => {
  if (autoPlayTimer) {
    clearInterval(autoPlayTimer)
    autoPlayTimer = null
  }
}

const onVisibilityChange = () => {
  pageHidden = document.hidden
  if (pageHidden) {
    stopAutoPlay()
  } else {
    startAutoPlay()
  }
}

const onBannerClick = (banner) => {
  emit('banner-click', banner)
}

const onTouchStart = (e) => {
  touchStartX = e.touches[0].clientX
  stopAutoPlay()
}

const onTouchEnd = (e) => {
  touchEndX = e.changedTouches[0].clientX
  handleSwipe()
  startAutoPlay()
}

const handleSwipe = () => {
  const total = props.banners.length
  if (!total) return
  const diff = touchStartX - touchEndX
  if (Math.abs(diff) > 50) {
    if (diff > 0) {
      currentBannerIndex.value = (currentBannerIndex.value + 1) % total
    } else {
      currentBannerIndex.value = (currentBannerIndex.value - 1 + total) % total
    }
  }
}

// 运营图刷新后（占位 -> 真实图 / 后台下架）重置失败标记与越界索引，
// 但列表内容没变时不动，避免每次返回首页轮播跳回第一张
watch(
  () => props.banners.map((banner) => (banner && banner.image) || '').join('|'),
  () => {
    imageFailed.value = {}
    if (currentBannerIndex.value >= props.banners.length) currentBannerIndex.value = 0
    if (props.banners.length > 0) {
      startAutoPlay()
    } else {
      stopAutoPlay()
    }
  }
)

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }
  if (props.banners.length > 0) {
    startAutoPlay()
  }
})

onUnmounted(() => {
  stopAutoPlay()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
})
</script>

<style scoped>
/* 模块间距由首页容器的 flex gap 统一管理，这里不再自带外边距 */
.banner-section {
  margin: 0;
}

.banner-swiper {
  height: 200px;
  border-radius: var(--card-radius, 12px);
  /* 用 clip 替代 hidden：clip 不创建滚动容器，不会产生 scrollWidth > clientWidth，
     避免潜在的水平滚动条出现在画布右侧 */
  overflow: clip;
  position: relative;
  background: var(--skeleton-base, #eceef2);
}

.banner-track {
  display: flex;
  height: 100%;
  /* 轨道保持 overflow:visible：所有 slide 并排布局，靠 translateX 切换可视区域，
     裁切由外层 .banner-swiper 的 overflow-x:clip 承担 */
  transition: transform 0.3s ease;
}

.banner-slide {
  flex: 0 0 100%;
  height: 100%;
  position: relative;
}

.banner-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  cursor: pointer;
}

/* 底部渐变遮罩：左对齐标题 + 文字可读性 */
.banner-caption {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 32px 16px 24px;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.45));
  cursor: pointer;
}

.banner-caption-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: #fff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}

/* 占位样式：从居中大字改为左对齐层级排版，弱化大色块感 */
.banner-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 6px;
  padding: 0 20px;
  box-sizing: border-box;
  margin-top: 0;
  margin-bottom: 0;
  background:
    radial-gradient(circle at 85% 20%, rgba(255, 255, 255, 0.18), transparent 45%),
    linear-gradient(135deg, #667eea, #764ba2);
  cursor: pointer;
}

.banner-fallback-title {
  font-size: var(--font-xl);
  font-weight: 700;
  color: #fff;
}

.banner-fallback-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
}

/* 指示点收进一个半透明胶囊：图片偏亮时也能看清当前项 */
.banner-dots {
  position: absolute;
  bottom: 10px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: var(--radius-pill);
  background: rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(4px);
}

.dot-wrap {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

/* 指示点改为纯展示：不再提供小尺寸点击热区，翻页统一走轮播滑动 */

.dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.5);
  transition: width var(--duration-slow) var(--ease-standard),
    background-color var(--duration-base) var(--ease-standard);
  pointer-events: none;
  display: block;
}

.dot.active {
  width: 16px;
  background: var(--surface, #fff);
}

/* 移动端 Banner 收紧：高度 200 → 160px，占位文字左右留白 20 → 10px */
@media (max-width: 767px) {
  .banner-swiper {
    height: 160px;
  }

  .banner-fallback {
    padding: 0 10px;
  }
}

/* PC 端 Banner：高度收敛，圆角与卡片体系一致 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .banner-section {
    margin: var(--space-sm) 0 0;
  }

  .banner-swiper {
    height: 180px;
    border-radius: var(--radius-md);
  }

  .banner-dots {
    bottom: 8px;
  }

  .dot {
    width: 5px;
    height: 5px;
  }

  .dot.active {
    width: 14px;
  }
}
/* #endif */
</style>