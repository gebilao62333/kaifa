<template>
  <!--
    详情页导航栏：返回胶囊 + 居中标题 + 右侧插槽。
    全站几十个二级页都是这个结构，统一后新增页面不必再抄一遍 .nav-bar/.nav-title。
  -->
  <view class="nav-bar">
    <view v-if="back" class="back-btn" aria-label="返回" role="button" @click="onBack">
      <AppIcon name="chevron-left" :size="18" />
      <text>返回</text>
    </view>
    <text class="nav-title">{{ title }}</text>
    <view class="nav-right">
      <slot name="right">
        <text class="nav-placeholder"></text>
      </slot>
    </view>
  </view>
</template>

<script setup>
import { useRouter } from '@/common/route'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  title: { type: String, default: '' },
  back: { type: Boolean, default: true }
})

const emit = defineEmits(['back'])
const router = useRouter()

const onBack = () => {
  emit('back')
  router.back()
}
</script>

<style scoped>
.nav-bar {
  position: relative;
  width: 100%;
  min-height: 32px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-sm);
}

.nav-title {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  margin: 0;
  font-size: var(--font-xl);
  font-weight: 600;
  letter-spacing: 0.5px;
  color: var(--text-primary);
  white-space: nowrap;
  pointer-events: none;
}

/* 右侧插槽容器：把「发布」等动作推到导航栏最右 */
.nav-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

/* 无右侧内容时占位，保证标题视觉居中：
   宽度与返回热区（44px）对齐，避免标题左右的视觉配重失衡 */
.nav-placeholder {
  width: 44px;
  flex: none;
}

/* 移动端导航栏字号统一 14px（桌面端维持原口径） */
@media (max-width: 767px) {
  .nav-bar {
    font-size: 14px;
  }
}
</style>
