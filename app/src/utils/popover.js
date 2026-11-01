/**
 * 浮层（右键菜单/坐标菜单）定位钳制。
 *
 * 菜单按鼠标/触摸坐标渲染时，靠近视口右缘或底部会让菜单被裁掉一截
 * （例如聊天消息在某条右侧气泡上右键）。这里把坐标夹在 [gap, 视口 - 菜单尺寸 - gap]
 * 之间，保证整块菜单始终完整可见。
 *
 * @param {object} options
 * @param {number} options.x 期望左边的视口坐标
 * @param {number} options.y 期望顶部的视口坐标
 * @param {number} options.width 菜单实际宽度
 * @param {number} options.height 菜单实际高度
 * @param {number} options.viewportWidth 视口宽度
 * @param {number} options.viewportHeight 视口高度
 * @param {number} [options.gap=8] 与视口边缘的最小距离
 * @returns {{left: number, top: number}}
 */
export function clampPopoverPosition({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  viewportWidth = 0,
  viewportHeight = 0,
  gap = 8
} = {}) {
  // 视口比菜单还小时（极端窄屏/深度放大），退化为贴住 gap，至少保证左上角可见
  const maxLeft = Math.max(gap, viewportWidth - width - gap)
  const maxTop = Math.max(gap, viewportHeight - height - gap)
  return {
    left: Math.min(Math.max(gap, x), maxLeft),
    top: Math.min(Math.max(gap, y), maxTop)
  }
}

export default clampPopoverPosition
