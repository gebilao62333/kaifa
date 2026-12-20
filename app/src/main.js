import { createSSRApp, createApp as createVueApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/variables.css'
import './styles/global.css'
import { useUserStore } from './store/user-info'
import { createPersistedState } from './plugins/persistedState'
import storage from './common/storage'
import { setupP2PFetchResponder } from './services/p2pFetchService'
import GlobalUI from './components/GlobalUI.vue'
import { captureGlobalError } from './composables/useGlobalError'
import { initTheme } from './composables/useTheme'

export function createApp() {
  const app = createSSRApp(App)
  const pinia = createPinia()

  pinia.use(createPersistedState({
    key: 'app-state',
    // 统一存储适配器：uni.storage 与 localStorage 双写，App 端持久化状态不再丢
    storage,
    paths: {
      user: ['token', 'profile.userId', 'profile.nickName', 'profile.avatar', 'profile.vip', 'profile.gender', 'profile.region', 'profile.signature'],
      chat: ['currentRoomId', 'unreadMap', 'totalUnread', 'noticeUnread']
    }
  }))

  app.use(pinia)

  // 全局颜色模式：启动时统一读存储并挂载 .dark 类，保证任意页面首屏即一致
  initTheme()

  // 全局错误兜底（旧版 main.js 同款）：
  // 页面内错误优先被 PageLayout 的 ErrorBoundary 捕获；漏到应用层的错误
  // 交给 GlobalUI 的兜底层展示「重新加载」，避免整页白屏
  app.config.errorHandler = (err, vm, info) => {
    console.error('Vue Error:', err)
    console.error('Component:', vm)
    console.error('Info:', info)
    captureGlobalError(err, info)
  }

  const userStore = useUserStore()
  userStore.initFromStorage()

  setupP2PFetchResponder()

  // 全局 UI（底部导航/Toast/来电弹窗/网络状态/开屏弹窗）挂在 #app 之外，避免每个页面重复引入
  if (typeof document !== 'undefined') {
    setTimeout(() => {
      try {
        const host = document.createElement('div')
        host.id = '__global_ui__'
        document.body.appendChild(host)
        const ui = createVueApp(GlobalUI)
        ui.use(pinia)
        ui.mount(host)
      } catch (e) { console.error('[global-ui] mount failed', e) }
    }, 0)
  }

  // H5 / App WebView 全局错误拦截（旧版 main.js 同款）：
  // 只静默浏览器扩展/WebView 注入脚本产生的噪音错误，其余照常打印。
  if (typeof window !== 'undefined') {
    const SUPPRESS_PATTERNS = ['Script error.', 'getBoundingClientRect', 'Cannot read properties of null']
    const shouldSuppress = (msg) => {
      const text = (msg || '').toString()
      return SUPPRESS_PATTERNS.some((p) => text.indexOf(p) !== -1)
    }
    const suppressExternalErrors = (event) => {
      // 资源加载失败（img/video/audio 等没有后端资源时很常见）不是 JS 崩溃：
      // 这类 error 事件 target 是元素、没有 error 对象，不记全局异常、不刷控制台
      if (event.target && event.target !== window && event.target !== document) return false
      const errorMsg = (event.message || (event.error && event.error.message) || '').toString()
      const isCrossOriginScriptError = errorMsg === 'Script error.' || errorMsg === 'Script error'
      const isExternalDomError =
        (errorMsg.includes('getBoundingClientRect') || errorMsg.includes('Cannot read properties of null')) &&
        (event.filename === '' || event.filename == null || !String(event.filename).includes('/src/'))
      if (isCrossOriginScriptError || isExternalDomError) {
        event.preventDefault?.()
        event.stopPropagation?.()
        event.stopImmediatePropagation?.()
        return true
      }
      console.error('Global Error:', event.error)
      return false
    }
    window.addEventListener('error', suppressExternalErrors, true)
    window.addEventListener('error', suppressExternalErrors, false)

    // #ifdef H5
    // 以下两段仅在浏览器端有意义：滚动条宽度补偿（桌面经典滚动条）与
    // 800×1200 桌面预览画布缩放。App 端页面宽度即屏幕宽度，若沿用缩放会
    // 破坏安全区、输入法顶起与手势区域，故整体按平台编译裁掉。
    //
    // 固定底部导航与内容列对齐：内容列按实际滚动容器的可视宽居中，
    // 而 fixed 元素按整个视口居中，两侧会差半个滚动条宽度。
    // 实际滚动容器是 uni-app 壳（内部纵向滚动条占 15px，window 无滚动条），
    // 故优先测 uni-app 的滚动条宽，无内部滚动条时回退到 window 口径。
    const syncScrollbarWidth = () => {
      const app = document.querySelector('uni-app')
      const inner = app ? app.offsetWidth - app.clientWidth : 0
      const width = Math.max(0, inner > 0 ? inner : window.innerWidth - document.documentElement.clientWidth)
      document.documentElement.style.setProperty('--scrollbar-width', `${width}px`)
    }
    syncScrollbarWidth()
    window.addEventListener('resize', syncScrollbarWidth)
    // uni-app 壳高度恒等于视口，其盒尺寸从不变化，ResizeObserver 观察不到
    // 「内部滚动条出现/消失」（路由切换、异步内容加载都会触发）；
    // 用轻量定时重测兜底——几次属性读取，开销可忽略
    setInterval(syncScrollbarWidth, 800)

    // 桌面端固定画布（800×1200）等比缩放到视口内，四周留 20px 边距：
    // scale = min((视口宽-40)/800, (视口高-40)/1200)，由 global.css 的 transform: scale(var(--app-scale)) 消费。
    // CSS 侧也用 min() 声明了同值，JS 在此兜底写入，避免个别浏览器不支持 CSS min() 时 scale 失效
    // 导致底栏 bottom 计算为负、跑到视口外。
    const DESIGN_W = 800
    const DESIGN_H = 1200
    const VIEWPORT_PADDING = 40
    // ?canvas=flat：坐标恒等模式（元素选取/坐标对齐调试用）；?canvas=fit：恢复缩放预览。
    // 默认模式的 transform: scale 只改变视觉投影，画布内元素的 offset/offsetTop
    // 仍是未缩放的 800×1200 坐标系；按 offset 换算高亮框/命中点位的选择层会因此偏移
    // local × (1 - scale)（右下方向最大，移动端 scale=1 时为 0），表现为「选不中目标元素」。
    // 该模式去掉缩放，改由 global.css 用真实 800 宽 + 文档流滚动，坐标与视觉一一对应。
    // 选择会落到 localStorage：IDE 内置预览这类不便每次改地址的场景，开一次即可长期生效。
    const CANVAS_MODE_KEY = 'kaifa-canvas-mode'
    const canvasMode = (() => {
      const raw = `${window.location.search || ''}${window.location.hash || ''}`
      const hit = raw.match(/(?:^|[?&#])canvas=(flat|fit)(?![\w-])/)
      try {
        if (hit) {
          if (hit[1] === 'flat') window.localStorage.setItem(CANVAS_MODE_KEY, 'flat')
          else window.localStorage.removeItem(CANVAS_MODE_KEY)
          return hit[1]
        }
        return window.localStorage.getItem(CANVAS_MODE_KEY) === 'flat' ? 'flat' : 'fit'
      } catch (e) {
        return hit ? hit[1] : 'fit'
      }
    })()
    const isCanvasFlat = canvasMode === 'flat'
    const updateAppScale = () => {
      if (isCanvasFlat) {
        document.documentElement.classList.add('canvas-flat')
        document.documentElement.style.setProperty('--app-scale', '1')
        return
      }
      const vw = window.innerWidth
      const vh = window.innerHeight
      // 与 global.css 的桌面画布断点同口径：触屏设备（含手机开「请求桌面版」）不进缩放模式。
      // 只看宽度会把手机桌面标识误判为 PC，整页被压成 800×1200 的小画布。
      const finePointer = typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
        : true
      const scale = vw >= 768 && finePointer
        ? Math.min((vw - VIEWPORT_PADDING) / DESIGN_W, (vh - VIEWPORT_PADDING) / DESIGN_H)
        : 1
      document.documentElement.style.setProperty('--app-scale', String(scale))
    }
    updateAppScale()
    window.addEventListener('resize', updateAppScale)
    // 预览面板/内置浏览器里布局视口可能在不派发 window resize 的情况下变化
    // （面板展开/收起、设备模拟切换）。缩放值一旦滞后，底栏 bottom 会算成负数被顶到
    // 视口外，表现为「导航栏整段消失、只有刷新才恢复」。这里补齐重算触发源。
    if (typeof ResizeObserver !== 'undefined') {
      try { new ResizeObserver(updateAppScale).observe(document.documentElement) } catch (e) {}
    }
    if (window.visualViewport) {
      try { window.visualViewport.addEventListener('resize', updateAppScale) } catch (e) {}
    }
    window.addEventListener('pageshow', updateAppScale)
    // #endif

    const originalOnerror = window.onerror
    window.onerror = (message, source, lineno, colno, error) => {
      if (shouldSuppress(message || (error && error.message))) return true
      if (typeof originalOnerror === 'function') return originalOnerror.apply(window, arguments)
    }
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason
      const reasonMsg = (reason && (reason.message || String(reason))) || ''
      if (shouldSuppress(reasonMsg)) {
        event.preventDefault?.()
        event.stopImmediatePropagation?.()
        return
      }
      console.error('Unhandled Promise Rejection:', reason)
    }, true)
  }

  return { app }
}
