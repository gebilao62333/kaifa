<template>
  <!--
    分页尾部：加载中 / 加载更多 / 没有更多。
    只有「加载更多」可点，避免到底后重复请求。
  -->
  <view
    class="load-more"
    :class="{ 'no-more': state === 'done' }"
    role="button"
    :aria-disabled="state !== 'more' ? 'true' : 'false'"
    @click="onTap"
  >{{ text }}</view>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // loading | more | done
  state: { type: String, default: 'done' },
  loadingText: { type: String, default: '加载中…' },
  moreText: { type: String, default: '加载更多' },
  doneText: { type: String, default: '没有更多了' }
})

const emit = defineEmits(['load-more'])

const text = computed(() => {
  if (props.state === 'loading') return props.loadingText
  if (props.state === 'more') return props.moreText
  return props.doneText
})

const onTap = () => {
  if (props.state !== 'more') return
  emit('load-more')
}
</script>

<style scoped>
.load-more {
  text-align: center;
  padding: var(--space-md);
  color: var(--color-primary);
  font-size: var(--font-base);
  cursor: pointer;
  transition: opacity var(--duration-fast) var(--ease-standard);
}

.load-more:active {
  opacity: 0.7;
}

.load-more.no-more {
  color: var(--text-hint);
  cursor: default;
}
</style>
