<template>
  <!-- 热门推荐：数据由首页传入，本组件只负责渲染与三态 -->
  <SectionPanel title="热门推荐" :more-text="moreText" :more-disabled="loadingMore" @more="$emit('load-more')">
    <SkeletonBlock v-if="loadingCompanions" :count="3" :columns="3" :height="196" />

    <template v-else>
      <view v-if="companions.length > 0" class="companion-grid">
        <CompanionCard
          v-for="(item, index) in companions"
          :key="item.userId || index"
          :item="item"
          @click="(userId) => $emit('user-click', userId)"
        />
      </view>

      <StateBlock
        v-else-if="error"
        state="error"
        error-text="推荐加载失败"
        @retry="$emit('retry')"
      />
      <StateBlock v-else state="empty" empty-text="暂无热门推荐" empty-icon="users" />
    </template>
  </SectionPanel>
</template>

<script setup>
import { computed } from 'vue'
import SectionPanel from './ui/SectionPanel.vue'
import SkeletonBlock from './ui/SkeletonBlock.vue'
import StateBlock from './ui/StateBlock.vue'
import CompanionCard from './ui/CompanionCard.vue'

const props = defineProps({
  companions: {
    type: Array,
    default: () => []
  },
  loadingMore: {
    type: Boolean,
    default: false
  },
  loadingCompanions: {
    type: Boolean,
    default: true
  },
  error: {
    type: Boolean,
    default: false
  }
})

defineEmits(['load-more', 'user-click', 'retry'])

const moreText = computed(() => (props.loadingMore ? '加载中...' : '更多'))
</script>

<style scoped>
.companion-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .companion-grid {
    gap: 14px;
  }
}
/* #endif */
</style>
