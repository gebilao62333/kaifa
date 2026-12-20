<template>
  <view class="page-layout" :class="{ 'is-fixed-height': fixedHeight, 'no-bottom-nav': hideBottomNav }">
    <header v-if="$slots.nav" class="page-nav">
      <view class="page-nav-inner">
        <slot name="nav" />
      </view>
    </header>

    <main class="page-body" ref="bodyRef" @scroll="handleBodyScroll">
      <!-- 旧版 App.vue 在路由树外层包了 ErrorBoundary；这里覆盖所有使用 PageLayout 的页面 -->
      <ErrorBoundary>
        <slot />
      </ErrorBoundary>
    </main>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute } from '@/common/route'
import ErrorBoundary from './ErrorBoundary.vue'

const props = defineProps({
  // 固定页面高度为视口高度，内容在 .page-body 内滚动（默认 false：随内容增长，页面级滚动）
  fixedHeight: {
    type: Boolean,
    default: false
  }
})
const emit = defineEmits(['scroll'])

// 全屏页面（客服 / AI 陪聊 / 通话等）不渲染底栏（见 GlobalUI.showNav），
// 这类页面不再预留底栏高度，避免底部出现一整条空白。
// 单元测试里 @/common/route 可能未提供 useRoute，取不到时按「有底栏」处理，保证页面可挂载。
const hideBottomNav = computed(() => {
  try {
    const current = useRoute()
    return !!current?.meta?.fullscreen || current?.path === '/login'
  } catch (e) {
    return false
  }
})

const bodyRef = ref(null)

// 仅固定高度模式下，把内部滚动位置透传给父组件（替代 uni onPageScroll）
const handleBodyScroll = (e) => {
  if (!props.fixedHeight) return
  emit('scroll', { scrollTop: e.target.scrollTop })
}

// 暴露给父组件：恢复内部滚动位置（替代 uni.pageScrollTo）
const scrollTo = (top) => {
  if (bodyRef.value) {
    bodyRef.value.scrollTop = Number(top) || 0
  }
}

defineExpose({ scrollTo, bodyRef })

// 主页面统一布局：
// 1. 顶部渐变导航栏（sticky 固定，高度由插槽内容自适应，无需手动算 padding-top）
// 2. 水平居中：移动端撑满可用宽度，桌面端统一铺满 800px 画布宽度，margin: 0 auto
// 3. min-height: 100dvh，短页面背景也铺满视口，不露出 body 底色
// 4. 底部为固定底栏预留安全留白（底栏总高 + 8px 呼吸区）
// 5. 左右内边距口径由全局 --page-gutter 提供（移动 12px / 桌面 24px），
//    页面根容器直接引用该变量，不要再各写一套 12/16/20
// 用法：
//   <PageLayout>
//     <template #nav> 导航栏内容（搜索框/标题/用户信息等） </template>
//     页面主体内容
//   </PageLayout>
</script>

<style scoped>
.page-layout {
  /* 短页面（空态 / 单卡片）也铺满视口，避免底部露出 body 底色形成断层。
     用 dvh 而非 vh：移动端地址栏收起时不会多出一屏空白 */
  /* vh 兜底：iOS 15.4 / 旧版安卓 WebView 不支持 dvh，先声明 vh 再被 dvh 覆盖 */
  min-height: 100vh;
  min-height: 100dvh;
  background-color: var(--bg-page);
  /* 底部预留：底栏实高（导航高度 + 安全区）+ 24px 呼吸区，
     保证滚到底时最后一行卡片整体停在底栏上方而不是被压住 */
  padding-bottom: calc(var(--bottom-nav-height) + var(--bottom-nav-safe) + 24px);
}

/* 全屏页（客服 / AI 陪聊 / 通话等）不渲染底栏，底部只留 24px 呼吸区，
   避免页面末尾出现一条为底栏预留的空白带 */
.page-layout.no-bottom-nav {
  padding-bottom: calc(var(--space-xl) + env(safe-area-inset-bottom, 0px));
}

.page-layout.no-bottom-nav.is-fixed-height .page-body {
  scroll-padding-bottom: calc(var(--space-xl) + env(safe-area-inset-bottom, 0px));
}

/* 固定高度模式：页面锁死为视口高度，内容在 .page-body 内滚动。
   用于需要「一屏展示、不随内容撑高」的页面（如消息列表页）。 */
.page-layout.is-fixed-height {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.page-layout.is-fixed-height .page-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* 保留底部留白，滚到底时内容不被固定底栏遮挡 */
  scroll-padding-bottom: calc(var(--bottom-nav-height) + var(--bottom-nav-safe) + 24px);
}

.page-nav {
  position: sticky;
  top: 0;
  z-index: var(--z-sticky, 100);
  /* 原生通栏导航：不透明白底 + 底部 1px 发丝线，滚动内容不会从导航栏透出 */
  background: var(--bg-card, #fff);
  border-bottom: 1px solid var(--border);
  pointer-events: none;
  /* 通栏贴边：左右不留白，只保留刘海安全区。
     App 端 env(safe-area-inset-top) 在 Android 上恒为 0，需叠加 uni-app 注入的
     --status-bar-height；H5 下该变量为 0，行为与原来一致 */
  padding: calc(var(--status-bar-height, 0px) + env(safe-area-inset-top, 0px)) 0 0;
}

.page-nav-inner {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  min-height: var(--nav-height, 56px);
  padding: 0 var(--page-gutter);
  box-sizing: border-box;
  pointer-events: auto;
}

/* 主体内容不再用负边距上提：负边距会让首个内容块钻到半透明 sticky 导航栏下方，
   出现「标题栏压住内容 / 按钮描边被裁」的堆叠（MyReserve 的角色切换行最明显）。
   与导航栏的留白统一由各页面首个模块自身的 margin 控制。 */

/* 移动端顶部导航栏高度收紧为 40px（桌面端保持 70px 通栏口径） */
@media (max-width: 767px) {
  .page-nav-inner {
    height: 40px;
    min-height: 40px;
  }
}

/* PC 端居中，与首页 /home 保持一致的宽度体验 */
/* 宽度与 BottomNav 使用相同的 CSS 变量，确保缩放下尺寸完全对齐 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .page-layout {
    max-width: var(--layout-max-width-pc, 650px);
    margin: 0 auto;
    /* 桌面端 uni-app 固定高度 1200px，这里用 100% 而非 100dvh，
       使页面高度撑满 800×1200 预览区域而非整个浏览器视口 */
    min-height: 100%;
    /* 桌面端底栏实心总高 = 70px，再预留 24px 呼吸区，
       滚到底时最后一行卡片停在底栏上方 */
    padding-bottom: calc(var(--bottom-nav-height-pc) + var(--space-xl));
  }

  /* 固定高度模式桌面端：高度撑满 1200px 预览区域 */
  .page-layout.is-fixed-height {
    height: 100%;
  }

  /* 桌面端内部滚动：底栏总高 70 + 24px 呼吸区，
     滚到底时内容不被底栏遮挡 */
  .page-layout.is-fixed-height .page-body {
    scroll-padding-bottom: calc(var(--bottom-nav-height-pc) + var(--space-xl));
  }

  /* 顶部导航通栏：桌面端满宽铺满 800px 画布，底部发丝线与底栏同口径 */
  .page-nav {
    padding: 0;
    background: var(--bg-card, #fff);
  }

  .page-nav-inner {
    /* 桌面端顶部导航高度 70px，与固定底栏一致 */
    height: 70px;
    min-height: 70px;
    padding: 0 var(--page-gutter);
  }
}
/* #endif */

/* #ifdef H5 */
@media (min-width: 1024px) {
  .page-layout {
    max-width: var(--layout-max-width-pc-lg, 800px);
  }
}
/* #endif */

/* 旧版 App.vue 把弹窗遮罩约束在 800px 列内；
   现由 styles/global.css 的统一「桌面端 fixed 元素收敛层」接管（含滚动条补偿），
   这里不再重复声明，避免 width:100% 让 right 补偿失效 */

/* 深色模式：--bg-page / --bg-card 令牌已在 variables.css 的 html.dark 中翻转，
   所有使用 PageLayout 的页面自动受益，这里不再重复写死颜色 */
</style>
