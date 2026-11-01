// 全屏弹窗计数：BottomNav 位于 uni-app 的 transform stacking context 之外，
// 任何弹窗内 z-index 都无法盖住它，故弹窗打开期间直接隐藏底部导航。
import { ref, watch, onUnmounted } from 'vue'

const overlayCount = ref(0)

export const overlayVisible = () => overlayCount.value > 0

/**
 * 绑定一个全屏弹窗的显示状态：
 * @param {import('vue').Ref<boolean>} isVisible 弹窗是否可见
 */
export function useFullscreenOverlay(isVisible) {
  let registered = false

  const sync = (open) => {
    if (open && !registered) {
      overlayCount.value += 1
      registered = true
    } else if (!open && registered) {
      overlayCount.value = Math.max(0, overlayCount.value - 1)
      registered = false
    }
  }

  watch(isVisible, sync, { immediate: true })
  onUnmounted(() => sync(false))

  return { sync }
}

export { overlayCount }
