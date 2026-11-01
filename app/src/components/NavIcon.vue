<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    :class="`nav-svg--${name}`"
  >
    <component
      v-for="(el, i) in elements"
      :key="i"
      :is="el.tag"
      v-bind="el.attrs"
    />
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // 图标名：home / square / message / mine
  name: { type: String, required: true },
  // 选中态切换填充样式
  active: { type: Boolean, default: false }
})

// 图标元素表：每个图标分 inactive / active 两套 SVG 元素，
// 颜色统一走 currentColor，由父级通过 color 控制
const ICONS = {
  home: {
    inactive: [
      { tag: 'path', attrs: { d: 'm3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' } },
      { tag: 'polyline', attrs: { points: '9 22 9 12 15 12 15 22' } }
    ],
    active: [
      { tag: 'path', attrs: { d: 'm3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', fill: 'currentColor' } },
      { tag: 'path', attrs: { d: 'M9.5 22v-9h5v9', stroke: '#fff', fill: 'none' } }
    ]
  },
  square: {
    inactive: [
      { tag: 'circle', attrs: { cx: 12, cy: 12, r: 10 } },
      { tag: 'polygon', attrs: { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' } }
    ],
    active: [
      { tag: 'circle', attrs: { cx: 12, cy: 12, r: 10, fill: 'currentColor' } },
      { tag: 'polygon', attrs: { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76', fill: '#fff', stroke: 'none' } }
    ]
  },
  message: {
    inactive: [
      { tag: 'path', attrs: { d: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z' } }
    ],
    active: [
      { tag: 'path', attrs: { d: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z', fill: 'currentColor' } }
    ]
  },
  mine: {
    inactive: [
      { tag: 'path', attrs: { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' } },
      { tag: 'circle', attrs: { cx: 12, cy: 7, r: 4 } }
    ],
    active: [
      { tag: 'path', attrs: { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', fill: 'currentColor' } },
      { tag: 'circle', attrs: { cx: 12, cy: 7, r: 4, fill: 'currentColor' } }
    ]
  }
}

const elements = computed(() => ICONS[props.name]?.[props.active ? 'active' : 'inactive'] || [])
</script>

<style scoped>
svg {
  width: 100%;
  height: 100%;
  display: block;
}

/* 首页房子图标绘制区域占满整个 24px 画布（屋顶 y2 到房底 y22），
   比其他三个图标视觉更大，缩小约 10% 保持四项视觉尺寸一致 */
.nav-svg--home {
  transform: scale(0.9);
}
</style>
