<template>
  <view class="bottom-nav" role="navigation" aria-label="主导航">
    <view class="nav-items">
      <view
        v-for="item in navItems"
        :key="item.path"
        class="nav-item"
        :class="{ active: isActive(item) }"
        role="button"
        tabindex="0"
        :aria-current="isActive(item) ? 'page' : undefined"
        @click="goTo(item.path)"
        @keydown.enter.prevent="goTo(item.path)"
        @keydown.space.prevent="goTo(item.path)"
      >
        <view class="nav-pill">
          <NavIcon :name="item.icon" :active="isActive(item)" class="nav-icon" />
          <!-- 消息未读角标：key 绑定数量，变化时重新弹入 -->
          <view
            v-if="item.icon === 'message' && unreadCount > 0"
            :key="unreadCount"
            class="badge"
          >
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </view>
        </view>
        <view class="nav-text">{{ item.label }}</view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter, useRoute } from '@/common/route'
import { useChatStore } from '../store/chat'
import NavIcon from './NavIcon.vue'

const router = useRouter()
const route = useRoute()
const chatStore = useChatStore()

const currentRoute = computed(() => route.path)

// 导航项配置：增删/改顺序/改名只改这里；icon 取值见 NavIcon.vue 的 ICONS 表
const navItems = [
  { path: '/home', label: '首页', icon: 'home' },
  { path: '/square', label: '广场', icon: 'square' },
  { path: '/preferred', label: '消息', icon: 'message' },
  { path: '/mine', label: '我的', icon: 'mine' }
]

const isActive = (item) => currentRoute.value === item.path

const unreadCount = computed(() => chatStore.getTotalUnread)

const goTo = (path) => {
  router.push(path)
}
</script>

<style scoped>
.bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  /* 扣掉滚动条宽度：fixed 元素默认按整个视口居中，会比文档内容列偏右半个滚动条。
     --scrollbar-width 由 main.js 实时写入，非经典滚动条环境为 0 */
  right: var(--scrollbar-width, 0px);
  /* 原生通栏底栏：不透明白底 + 顶部 1px 发丝线，滚动内容不会从底栏缝隙透出 */
  height: calc(var(--bottom-nav-height) + var(--bottom-nav-safe));
  /* 通栏贴边：左右留白只作用于内部导航项，白底铺满整行 */
  padding: 0 var(--page-gutter) var(--bottom-nav-safe);
  background-color: var(--bg-card, #fff);
  border-top: 1px solid var(--border);
  pointer-events: auto;
  z-index: var(--z-sticky, 100);
}

.nav-items {
  display: flex;
  justify-content: space-around;
  align-items: center;
  height: 100%;
  width: 100%;
  background: transparent;
  pointer-events: auto;
}

.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  height: 100%;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.18s ease;
}

/* 仅在支持悬停的设备响应 hover，避免触屏点按后残留底色 */
@media (hover: hover) {
  .nav-item:hover {
    background-color: var(--surface-sunken, #fafafa);
  }
}

.nav-item:active {
  background-color: var(--border);
}

/* 图标外的胶囊：默认透明灰图标，选中时浮现主色浅底胶囊 */
.nav-pill {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 32px;
  border-radius: 16px;
  margin-bottom: 2px;
  color: var(--text-muted, #999);
  transition: background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard);
}

.nav-item.active .nav-pill {
  background-color: var(--bg-primary-soft);
  color: var(--color-primary);
  animation: pillPop 0.25s ease;
}

@keyframes pillPop {
  0% {
    transform: scale(0.85);
  }
  60% {
    transform: scale(1.06);
  }
  100% {
    transform: scale(1);
  }
}

.nav-icon {
  width: var(--nav-icon-size);
  height: var(--nav-icon-size);
}

.badge {
  position: absolute;
  top: -4px;
  right: 4px;
  min-width: 18px;
  height: 18px;
  background-color: var(--color-danger, #ff4d4f);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  box-shadow: 0 2px 4px rgba(255, 77, 79, 0.3);
  /* 出现/数量变化时弹入一次（key 变化触发），不无限呼吸 */
  animation: badgePop 0.2s ease-out;
}

@keyframes badgePop {
  from {
    transform: scale(0.6);
    opacity: 0.6;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

.nav-text {
  font-size: var(--nav-text-size);
  color: var(--text-muted, #999);
  transition: color var(--duration-base) var(--ease-standard);
}

.nav-item.active .nav-text {
  color: var(--color-primary);
  font-weight: 600;
}

/* 桌面端：胶囊居中，宽度由内部容器控制，外壳只负责定位 */
/* 布局宽度变量统一在 styles/global.css 的 :root 定义（scoped 样式里的 :root 不会生效） */

/* #ifdef H5 */
@media (min-width: 768px) {
  .bottom-nav {
    /* 桌面端应用固定在 800×1200 居中区域并等比缩放：
       底栏外壳 800px 宽，水平居中，与画布同比例缩放，底部对齐缩放后画布的底边。
       --app-scale 由 main.js / global.css 写入 */
    left: 50%;
    right: auto;
    transform: translateX(-50%) scale(var(--app-scale, 1));
    transform-origin: bottom center;
    width: 800px;
    /* max(0px, …) 兜底：缩放值短暂失配时旧值会把 bottom 算成负数、整条底栏跑到视口下方；
       钳到 0 后最差只是贴视口底，不会「整段消失」 */
    bottom: max(0px, calc((100dvh - 1200px * var(--app-scale, 1)) / 2));
    /* 外壳 70px，不再额外留上下内边距 */
    height: 70px;
    /* 通栏铺满画布宽度，与页面内容列边缘对齐 */
    padding: 0;
    background-color: var(--bg-card, #fff);
    /* 底栏是 fixed 定位，不会被画布自身的 10px 圆角裁切，
       这里补同值圆角，底部两角与画布圆角对齐 */
    border-radius: 0 0 10px 10px;
  }

  .nav-items {
    height: 70px;
    margin: 0 auto;
  }

  /* 四个导航项统一 70px 高度（覆盖基础规则的 height: 100%） */
  .nav-item {
    height: 70px;
  }
}
/* #endif */
</style>
