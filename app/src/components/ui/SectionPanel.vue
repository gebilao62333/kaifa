<template>
  <!--
    区块面板：首页各模块的统一外壳（白卡 + 标题行 + 可选「更多」）。
    只负责容器与排版，内容一律走默认插槽，板块之间互不影响。
  -->
  <section class="section-panel">
    <header v-if="title" class="section-header">
      <view class="section-heading">
        <text class="section-accent" aria-hidden="true"></text>
        <text class="section-title">{{ title }}</text>
        <slot name="title-extra" />
      </view>
      <view
        v-if="moreText"
        class="section-more"
        :class="{ disabled: moreDisabled }"
        role="button"
        :aria-disabled="moreDisabled ? 'true' : 'false'"
        @click="onMore"
      >{{ moreText }}</view>
      <slot v-else name="action" />
    </header>
    <view class="section-body">
      <slot />
    </view>
  </section>
</template>

<script setup>
const props = defineProps({
  title: { type: String, default: '' },
  moreText: { type: String, default: '' },
  moreDisabled: { type: Boolean, default: false }
})

const emit = defineEmits(['more'])

const onMore = () => {
  if (props.moreDisabled) return
  emit('more')
}
</script>

<style scoped>
.section-panel {
  /* 移动端四边留白统一 6px（原 14px），内容区铺满后卡片可展示更多 */
  padding: 6px;
  margin: 0;
  border-radius: var(--card-radius, 12px);
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-xs);
  min-height: 28px;
  margin-bottom: var(--space-md);
}

.section-heading {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  min-width: 0;
}

/* 标题左侧竖条：弱化纯文字标题，建立模块节奏 */
.section-accent {
  width: 3px;
  height: 15px;
  border-radius: var(--radius-pill);
  background: var(--gradient-primary);
  flex: none;
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
  letter-spacing: 0.2px;
}

.section-more {
  display: flex;
  align-items: center;
  flex: none;
  color: var(--text-muted);
  font-size: var(--font-sm);
  cursor: pointer;
  /* 视觉位置不变的前提下扩大点击热区（左侧是空白区）：
     最小 44×44，标题行同步撑到 44px 高，指标准确不依赖伪元素 */
  min-width: 44px;
  min-height: 44px;
  justify-content: flex-end;
  align-self: stretch;
  padding-left: var(--space-xs);
  margin-left: calc(var(--space-xs) * -1);
  margin-top: calc(var(--space-xs) * -1);
  margin-bottom: calc(var(--space-xs) * -1);
  box-sizing: content-box;
  transition: color var(--duration-fast) var(--ease-standard);
}

.section-more.disabled {
  opacity: 0.6;
  cursor: default;
}

@media (hover: hover) {
  .section-more:not(.disabled):hover {
    color: var(--color-primary);
  }
}

.section-more:not(.disabled):active {
  opacity: 0.7;
}

/* 移动端字号：板块标题 14px、右侧「更多」12px（桌面端维持原口径） */
@media (max-width: 767px) {
  .section-title {
    font-size: var(--font-base);
  }

  .section-more {
    font-size: 12px;
  }
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .section-panel {
    padding: var(--space-md) var(--space-lg);
  }

  .section-header {
    margin-bottom: var(--space-sm);
  }

  .section-title {
    font-size: var(--font-base);
  }
}
/* #endif */
</style>
