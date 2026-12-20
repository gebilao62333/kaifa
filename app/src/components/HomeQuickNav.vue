<template>
  <view class="quick-nav">
    <view class="nav-grid">
      <view
        v-for="entry in entries"
        :key="entry.target"
        class="nav-item"
        role="button"
        @click="$emit('navigate', entry.target)"
      >
        <view class="nav-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path v-for="(d, i) in entry.paths" :key="`p${i}`" :d="d" />
            <circle v-for="(c, i) in entry.circles" :key="`c${i}`" :cx="c.cx" :cy="c.cy" :r="c.r" />
            <rect
              v-for="(r, i) in entry.rects"
              :key="`r${i}`"
              :x="r.x" :y="r.y" :width="r.width" :height="r.height" :rx="r.rx" :ry="r.ry"
            />
            <line
              v-for="(l, i) in entry.lines"
              :key="`l${i}`"
              :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2"
            />
          </svg>
        </view>
        <view class="nav-text">{{ entry.label }}</view>
      </view>
    </view>
  </view>
</template>

<script setup>
// 快捷入口配置：增删/改顺序/改名只改这里，模板与事件签名保持不变
const entries = [
  {
    label: '线下搭子',
    target: 'companion-list?type=offline',
    paths: ['M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2', 'M23 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
    circles: [{ cx: 9, cy: 7, r: 4 }]
  },
  {
    label: '线上搭子',
    target: 'companion-list?type=online',
    rects: [{ x: 2, y: 3, width: 20, height: 14, rx: 2, ry: 2 }],
    lines: [
      { x1: 8, y1: 21, x2: 16, y2: 21 },
      { x1: 12, y1: 17, x2: 12, y2: 21 }
    ]
  },
  {
    label: '派单大厅',
    target: 'paidan',
    paths: ['M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'],
    rects: [{ x: 8, y: 2, width: 8, height: 4, rx: 1, ry: 1 }],
    lines: [
      { x1: 8, y1: 11, x2: 16, y2: 11 },
      { x1: 8, y1: 15, x2: 16, y2: 15 }
    ]
  },
  {
    label: '需求发布',
    target: 'publish-demand',
    paths: ['M12 20h9', 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z']
  }
]

defineEmits(['navigate'])
</script>

<style scoped>
.quick-nav {
  padding: var(--space-md) var(--space-sm) var(--space-sm);
  background: var(--card-bg, #fff);
  margin: 0;
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
}

.nav-grid {
  display: flex;
  flex-wrap: wrap;
}

.nav-item {
  width: 25%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-xs) 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--duration-fast) var(--ease-standard);
}

.nav-item:active {
  transform: scale(0.97);
}

/* 图标底座统一收敛为主色浅底 + 主色图标，取代原先 4 套彩色渐变 */
.nav-icon {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-primary, #667eea);
  background: var(--gradient-primary-soft);
  transition: transform var(--duration-base) var(--ease-standard);
}

.nav-item:active .nav-icon {
  transform: scale(0.97);
}

.nav-icon svg {
  /* 与全站图标一致：移动端按 --ui-scale 缩放，桌面（画布预览）保持 24px */
  width: calc(24px * var(--ui-scale));
  height: calc(24px * var(--ui-scale));
  display: block;
}

.nav-text {
  font-size: var(--font-xs);
  color: var(--text-primary);
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .quick-nav {
    padding: var(--space-md) var(--space-sm);
  }

  .nav-item {
    padding: var(--space-2xs) 0;
  }
}
/* #endif */
</style>
