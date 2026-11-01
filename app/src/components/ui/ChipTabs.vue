<template>
  <!--
    横滑标签筛选：广场/列表页通用。
    溢出检测内置：只有内容真的可横滑时才显示右侧渐隐提示，避免未溢出时的错误渐隐。
  -->
  <view
    v-if="normalizedItems.length > 0"
    ref="scrollerRef"
    class="chip-tabs"
    :class="{ 'has-overflow': overflow }"
    role="tablist"
  >
    <view
      v-for="item in normalizedItems"
      :key="item.value"
      class="chip"
      :class="{ active: item.value === modelValue }"
      role="tab"
      :aria-selected="item.value === modelValue ? 'true' : 'false'"
      @click="onSelect(item.value)"
    >{{ item.label }}</view>
  </view>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({
  // 支持 ['全部'] 或 [{ value: '', label: '全部' }]
  items: { type: Array, default: () => [] },
  modelValue: { type: [String, Number], default: '' }
})

const emit = defineEmits(['update:modelValue', 'change'])

const normalizedItems = computed(() =>
  props.items.map((item, index) =>
    typeof item === 'object' && item !== null
      ? { value: item.value ?? index, label: item.label ?? String(item.value ?? '') }
      : { value: item, label: String(item) }
  )
)

const scrollerRef = ref(null)
const overflow = ref(false)

const measure = () => {
  const el = scrollerRef.value?.$el || scrollerRef.value
  if (!el) return
  overflow.value = el.scrollWidth > el.clientWidth + 1
}

const onSelect = (value) => {
  if (value === props.modelValue) return
  emit('update:modelValue', value)
  emit('change', value)
}

watch(() => props.items, () => nextTick(measure), { deep: false })

onMounted(() => {
  nextTick(measure)
  if (typeof window !== 'undefined') window.addEventListener('resize', measure)
})

onUnmounted(() => {
  if (typeof window !== 'undefined') window.removeEventListener('resize', measure)
})

defineExpose({ measure })
</script>

<style scoped>
.chip-tabs {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-sm) var(--space-md);
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  -ms-overflow-style: none;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}

.chip-tabs::-webkit-scrollbar {
  display: none;
}

/* 仅在可横滑时提示右侧还有内容 */
.chip-tabs.has-overflow {
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent);
}

.chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 视觉高度 36px，手机端用 ::before 把实际热区扩到 44px（上下各 4px），
     保持胶囊轻巧的同时满足触屏最小热区 */
  height: 36px;
  padding: 0 var(--space-md);
  border-radius: var(--radius-sm);
  font-size: var(--font-sm);
  line-height: 1;
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
  cursor: pointer;
  flex: none;
  border: 1px solid transparent;
  transition: background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

/* 触屏扩展层：不改变视觉尺寸，只扩大可点区域 */
@media (max-width: 767px) {
  .chip::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: -4px;
    bottom: -4px;
  }
}

.chip.active {
  background: var(--gradient-primary);
  color: #fff;
  font-weight: 500;
  box-shadow: 0 2px 6px rgba(102, 126, 234, 0.25);
}

@media (hover: hover) {
  .chip:not(.active):hover {
    background: var(--border-strong);
    color: var(--text-primary);
  }
}

.chip:active {
  transform: scale(0.97);
}
</style>
