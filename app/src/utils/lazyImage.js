/**
 * 图片懒加载共享观察器
 *
 * 长列表里每张图各建一个 IntersectionObserver 会有明显的内存与回调开销，
 * 这里在模块级复用一个观察器：元素进入视口附近时触发回调并立即解除观察，
 * 组件销毁时通过 unobserveImage 清理引用。
 */
const OBSERVER_MARGIN = '200px 0px'

export const supportsLazyImage = typeof IntersectionObserver !== 'undefined'

let sharedObserver = null
const revealHandlers = new WeakMap()

const getSharedObserver = () => {
  if (sharedObserver) return sharedObserver
  sharedObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const handler = revealHandlers.get(entry.target)
        if (!handler) continue
        revealHandlers.delete(entry.target)
        sharedObserver.unobserve(entry.target)
        handler()
      }
    },
    { rootMargin: OBSERVER_MARGIN }
  )
  return sharedObserver
}

/**
 * 开始观察元素；不支持 IntersectionObserver 时立即执行回调。
 * @returns {boolean} 是否已注册到共享观察器
 */
export function observeImage(el, onReveal) {
  if (!supportsLazyImage || !el) {
    onReveal()
    return false
  }
  try {
    getSharedObserver().observe(el)
    revealHandlers.set(el, onReveal)
    return true
  } catch (e) {
    onReveal()
    return false
  }
}

export function unobserveImage(el) {
  if (!el) return
  if (sharedObserver) sharedObserver.unobserve(el)
  revealHandlers.delete(el)
}
