<template>
  <image ref="imageRef" v-bind="$attrs" :src="renderSrc" :mode="mode" @error="onImageError" />
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted, computed } from 'vue'
import { genAvatar } from '../utils/placeholder'
import { observeImage, unobserveImage, supportsLazyImage } from '../utils/lazyImage'

// U-23：替代旧的 img + v-img-fallback 指令。uni <image> 是组件，不能依赖 DOM img.src，
// 因此把「加载失败回退头像」下沉到组件内部，同时按 CSS 尺寸选择 mode。
// lazy：H5 下 uni <image> 的 lazy-load 只有 prop 声明没有实现，这里用 IntersectionObserver 自实现，
// 只在图片进入视口附近时才真正赋值 src，避免长列表一次性请求全部离屏图片。
const props = defineProps({
  src: { type: String, default: '' },
  fallback: { type: String, default: '' },
  mode: { type: String, default: 'aspectFill' },
  lazy: { type: Boolean, default: false }
})

// 占位透明图：未进入视口或清空 src 时使用，避免空 src 被浏览器当成当前页面地址加载
const BLANK_IMAGE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
const imageRef = ref(null)
const fallbackSrc = computed(() => genAvatar(props.fallback || 'user'))

const renderSrc = ref(props.lazy && supportsLazyImage ? BLANK_IMAGE : props.src || fallbackSrc.value)
let isVisible = !props.lazy || !supportsLazyImage
let fallbackApplied = false
let observedEl = null

const setSrc = (value) => {
  const next = value || fallbackSrc.value
  if (renderSrc.value !== next) renderSrc.value = next
}

const reveal = () => {
  if (isVisible) return
  isVisible = true
  setSrc(props.src)
  disconnectObserver()
}

const disconnectObserver = () => {
  if (!observedEl) return
  unobserveImage(observedEl)
  observedEl = null
}

function onImageError() {
  if (fallbackApplied) return
  fallbackApplied = true
  setSrc(fallbackSrc.value)
}

watch(
  () => props.src,
  (value) => {
    fallbackApplied = false
    if (isVisible) setSrc(value)
  }
)

onMounted(() => {
  if (isVisible) {
    setSrc(props.src)
    return
  }
  const el = imageRef.value && (imageRef.value.$el || imageRef.value)
  if (!el) {
    reveal()
    return
  }
  const registered = observeImage(el, reveal)
  observedEl = registered ? el : null
})

onUnmounted(disconnectObserver)
</script>
