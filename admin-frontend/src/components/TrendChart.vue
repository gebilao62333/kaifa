<template>
  <div ref="wrapRef" class="trend-chart">
    <div v-if="!values.length" class="chart-empty">暂无数据</div>
    <svg
      v-else
      :viewBox="`0 0 ${width} ${height}`"
      :width="width"
      :height="height"
      role="img"
      :aria-label="seriesName || '趋势图'"
      @mouseleave="activeIndex = null"
    >
      <defs>
        <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="color" stop-opacity="0.26" />
          <stop offset="100%" :stop-color="color" stop-opacity="0.02" />
        </linearGradient>
      </defs>

      <!-- 横向网格与 Y 轴刻度 -->
      <g v-for="(tick, ti) in yTicks" :key="`y-${ti}`">
        <line
          :x1="padding.left"
          :x2="width - padding.right"
          :y1="yOf(tick)"
          :y2="yOf(tick)"
          stroke="#eef0f3"
          stroke-dasharray="4 4"
        />
        <text :x="padding.left - 8" :y="yOf(tick) + 4" text-anchor="end" class="axis-text">
          {{ formatCompact(tick) }}
        </text>
      </g>

      <!-- 柱状 -->
      <g v-if="type === 'bar'">
        <rect
          v-for="(value, index) in series"
          :key="`bar-${index}`"
          :x="barX(index)"
          :y="yOf(value)"
          :width="barWidth"
          :height="Math.max(0, yOf(0) - yOf(value))"
          :rx="Math.min(4, barWidth / 2)"
          :fill="color"
          :opacity="activeIndex === null || activeIndex === index ? 0.85 : 0.4"
        />
      </g>

      <!-- 折线 + 面积 -->
      <template v-else>
        <path :d="areaPath" :fill="`url(#${gradientId})`" stroke="none" />
        <path
          :d="linePath"
          fill="none"
          :stroke="color"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle
          v-for="(value, index) in series"
          :key="`dot-${index}`"
          :cx="xOf(index)"
          :cy="yOf(value)"
          r="3"
          :fill="activeIndex === index ? color : '#fff'"
          :stroke="color"
          stroke-width="2"
        />
      </template>

      <!-- 悬浮指示与提示 -->
      <g v-if="activeIndex !== null">
        <line
          :x1="xOf(activeIndex)"
          :x2="xOf(activeIndex)"
          :y1="padding.top"
          :y2="height - padding.bottom"
          :stroke="color"
          stroke-opacity="0.25"
          stroke-dasharray="4 4"
        />
        <g :transform="`translate(${tooltipX}, ${tooltipY})`">
          <rect width="132" height="46" rx="6" fill="#1f2329" opacity="0.92" />
          <text x="10" y="18" class="tooltip-label">{{ labels[activeIndex] }}</text>
          <text x="10" y="36" class="tooltip-value">
            {{ seriesName ? seriesName + '：' : '' }}{{ formatValue(series[activeIndex]) }}
          </text>
        </g>
      </g>

      <!-- X 轴标签 -->
      <text
        v-for="item in visibleLabels"
        :key="`x-${item.index}`"
        :x="labelX(item.index)"
        :y="height - 8"
        text-anchor="middle"
        class="axis-text"
      >
        {{ item.label }}
      </text>

      <!-- 悬浮热区 -->
      <rect
        v-for="(value, index) in series"
        :key="`slot-${index}`"
        :x="slotX(index)"
        :y="padding.top"
        :width="slotWidth"
        :height="height - padding.top - padding.bottom"
        fill="transparent"
        @mouseenter="activeIndex = index"
      />
    </svg>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

let chartSeed = 0

const props = defineProps({
  labels: { type: Array, default: () => [] },
  values: { type: Array, default: () => [] },
  type: { type: String, default: 'line' },
  color: { type: String, default: '#1890ff' },
  height: { type: Number, default: 220 },
  seriesName: { type: String, default: '' },
  valuePrefix: { type: String, default: '' },
  valueSuffix: { type: String, default: '' }
})

const gradientId = `trend-gradient-${++chartSeed}`
const wrapRef = ref(null)
const width = ref(600)
const activeIndex = ref(null)
const padding = { top: 18, right: 16, bottom: 28, left: 46 }
let resizeObserver = null

const series = computed(() => props.values.map((v) => Number(v) || 0))
const plotWidth = computed(() => Math.max(1, width.value - padding.left - padding.right))
const plotHeight = computed(() => Math.max(1, props.height - padding.top - padding.bottom))

const niceMax = computed(() => {
  const max = Math.max(0, ...series.value)
  if (max <= 0) return 4
  const step = Math.pow(10, Math.floor(Math.log10(max)))
  const scaled = max / step
  const factor = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10
  return factor * step
})

const yTicks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((r) => niceMax.value * r))

const xOf = (index) => {
  const count = series.value.length
  if (count <= 1) return padding.left + plotWidth.value / 2
  return padding.left + (plotWidth.value * index) / (count - 1)
}

const yOf = (value) => {
  const ratio = Math.min(1, Math.max(0, (Number(value) || 0) / niceMax.value))
  return padding.top + plotHeight.value * (1 - ratio)
}

const linePath = computed(() => {
  if (!series.value.length) return ''
  return series.value.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(2)},${yOf(v).toFixed(2)}`).join(' ')
})

const areaPath = computed(() => {
  if (!series.value.length) return ''
  const baseline = yOf(0)
  const lastX = xOf(series.value.length - 1)
  return `${linePath.value} L${lastX.toFixed(2)},${baseline.toFixed(2)} L${xOf(0).toFixed(2)},${baseline.toFixed(2)} Z`
})

const barWidth = computed(() => Math.max(4, Math.min(28, (plotWidth.value / Math.max(1, series.value.length)) * 0.55)))
const barX = (index) => padding.left + (plotWidth.value * (index + 0.5)) / Math.max(1, series.value.length) - barWidth.value / 2
const slotWidth = computed(() => plotWidth.value / Math.max(1, series.value.length))
const slotX = (index) => padding.left + slotWidth.value * index

const visibleLabels = computed(() => {
  const total = props.labels.length
  if (!total) return []
  const step = Math.max(1, Math.ceil(total / 7))
  return props.labels
    .map((label, index) => ({ label, index }))
    .filter(({ index }) => index % step === 0 || index === total - 1)
})

const labelX = (index) => (props.type === 'bar' ? barX(index) + barWidth.value / 2 : xOf(index))

const tooltipX = computed(() => {
  if (activeIndex.value === null) return 0
  const raw = (props.type === 'bar' ? barX(activeIndex.value) + barWidth.value / 2 : xOf(activeIndex.value)) - 66
  return Math.min(Math.max(4, raw), width.value - 136)
})

const tooltipY = computed(() => {
  if (activeIndex.value === null) return 0
  return Math.max(4, yOf(series.value[activeIndex.value]) - 56)
})

const formatCompact = (value) => {
  const num = Number(value) || 0
  if (num >= 10000) return `${(num / 10000).toFixed(num % 10000 === 0 ? 0 : 1)}万`
  if (num >= 1000) return `${(num / 1000).toFixed(num % 1000 === 0 ? 0 : 1)}k`
  return Number.isInteger(num) ? String(num) : num.toFixed(1)
}

const formatValue = (value) => {
  const num = Number(value) || 0
  const text = num.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  return `${props.valuePrefix}${text}${props.valueSuffix}`
}

onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !wrapRef.value) return
  resizeObserver = new ResizeObserver((entries) => {
    const next = Math.round(entries[0].contentRect.width)
    if (next > 0) width.value = Math.max(280, next)
  })
  resizeObserver.observe(wrapRef.value)
})

onBeforeUnmount(() => {
  if (resizeObserver) resizeObserver.disconnect()
})
</script>

<style scoped>
.trend-chart { width: 100%; position: relative; }
.trend-chart svg { display: block; width: 100%; overflow: visible; }
.chart-empty { height: 200px; display: flex; align-items: center; justify-content: center; color: #999; background: #fafafa; border-radius: 6px; font-size: 13px; }
.axis-text { font-size: 11px; fill: #999; }
.tooltip-label { font-size: 11px; fill: #c9cdd4; }
.tooltip-value { font-size: 12px; fill: #fff; font-weight: 600; }
</style>
