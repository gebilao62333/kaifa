<template>
  <teleport to="body">
    <view class="share-overlay" v-if="visible" @click.self="close">
      <view class="share-panel">
        <view class="share-header">
          <text class="share-title">分享动态</text>
          <button class="share-close" aria-label="关闭" @click="close">
            <AppIcon name="x" :size="18" />
          </button>
        </view>

        <view class="share-preview" v-if="postNickname || postContent">
          <text class="preview-nickname">{{ postNickname || '匿名用户' }}</text>
          <text class="preview-content">{{ postContent || '这条动态暂无文字内容' }}</text>
        </view>

        <view class="share-options">
          <view class="share-option" :class="{ 'is-selected': selectedOption === 'external' }" @click="shareExternal">
            <view class="option-icon">
              <AppIcon name="share" :size="20" />
            </view>
            <view class="option-body">
              <text class="share-label">分享给好友</text>
              <text class="share-desc">微信、QQ、复制链接</text>
            </view>
            <AppIcon name="chevron-right" :size="16" class="option-arrow" />
          </view>

          <view class="share-option" :class="{ 'is-selected': selectedOption === 'repost' }" @click="startRepost">
            <view class="option-icon option-icon--repost">
              <AppIcon name="refresh" :size="20" />
            </view>
            <view class="option-body">
              <text class="share-label">转发到动态</text>
              <text class="share-desc">附上想法，转发到自己的主页</text>
            </view>
            <AppIcon name="chevron-right" :size="16" class="option-arrow" />
          </view>
        </view>

        <!-- 转发输入区 -->
        <view class="repost-input" v-if="showRepostInput">
          <textarea
            v-model="repostComment"
            placeholder="说说你的想法"
            maxlength="200"
            rows="3"
            :focus="repostFocus"
          ></textarea>
          <view class="repost-footer">
            <text class="repost-count">{{ repostComment.length }}/200</text>
            <view class="repost-actions">
              <button class="btn-cancel" @click="cancelRepost">取消</button>
              <button class="btn-confirm" @click="confirmRepost" :disabled="submitting">
                {{ submitting ? '转发中…' : '转发' }}
              </button>
            </view>
          </view>
        </view>

        <button v-if="!showRepostInput" class="btn-close" @click="close">取消</button>
      </view>
    </view>
  </teleport>
</template>

<script setup>
import { ref, nextTick } from 'vue'
import circleService from '../services/circleService'
import { isApp } from '../common/platform'
import { toast } from '../composables/useToast'
import AppIcon from '@/components/AppIcon.vue'

const props = defineProps({
  visible: Boolean,
  postId: [Number, String],
  postNickname: { type: String, default: '' },
  postContent: { type: String, default: '' },
  postShareUrl: { type: String, default: '' }
})

const emit = defineEmits(['close', 'shared', 'reposted'])

const showRepostInput = ref(false)
// 当前选中的分享方式，用于给选项行加选中态配色
const selectedOption = ref('')
const repostComment = ref('')
// 转发输入框自动聚焦：走 textarea 的 focus 属性（H5 下 ref 是组件实例，没有 focus 方法）
const repostFocus = ref(false)
const submitting = ref(false)

// 内嵌浏览器/未授权剪贴板时 navigator.clipboard 会直接抛错，
// 这里用 textarea + execCommand 兜底（不需要权限）
const legacyCopy = (text) => {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') {
    throw new Error('当前环境不支持复制链接')
  }
  const el = document.createElement('textarea')
  el.value = text
  el.setAttribute('readonly', '')
  el.style.position = 'fixed'
  el.style.top = '-1000px'
  el.style.opacity = '0'
  document.body.appendChild(el)
  el.select()
  el.setSelectionRange(0, text.length)
  const ok = document.execCommand('copy')
  document.body.removeChild(el)
  if (!ok) throw new Error('复制失败，请长按或手动复制链接')
}

// App 端没有 navigator.clipboard（部分非安全上下文也没有），复制链接交给 uni.setClipboardData
const copyText = async (text) => {
  if (!text) throw new Error('没有可复制的分享链接')
  if (!isApp && typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch (e) {
      // 权限被拒（如内嵌浏览器）时继续走 execCommand 兜底
    }
  }
  if (!isApp) {
    legacyCopy(text)
    return
  }
  if (typeof uni !== 'undefined' && typeof uni.setClipboardData === 'function') {
    await new Promise((resolve, reject) => {
      uni.setClipboardData({
        data: text,
        showToast: false,
        success: () => resolve(),
        fail: (err) => reject(new Error((err && err.errMsg) || '复制链接失败'))
      })
    })
    return
  }
  throw new Error('当前环境不支持复制链接')
}

// 只有移动端浏览器才走系统分享面板；桌面端 navigator.share 弹的是系统分享窗口，
// 用户取消后什么都没发生，看起来像「点了没反应」，所以桌面端一律走复制链接 + 提示
const canUseNativeShare = !isApp &&
  typeof navigator !== 'undefined' &&
  typeof navigator.share === 'function' &&
  /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(navigator.userAgent || '')

// App 端调起系统分享面板（微信/QQ/短信等由系统选择，无需配置 appkey）；
// H5 / 非 App 平台固定返回 false，交回复制链接的原逻辑
const shareWithSystem = (shareData) => new Promise((resolve) => {
  // #ifdef APP-PLUS
  try {
    plus.share.sendWithSystem(
      {
        type: 'text',
        title: shareData.title,
        content: shareData.text,
        href: shareData.url,
        // 系统分享失败（用户取消/无可用目标）时返回 false，由调用方回落复制
        pics: []
      },
      () => resolve(true),
      () => resolve(false)
    )
  } catch (e) {
    resolve(false)
  }
  // #endif
  // #ifndef APP-PLUS
  resolve(false)
  // #endif
})

const close = () => {
  showRepostInput.value = false
  repostFocus.value = false
  repostComment.value = ''
  selectedOption.value = ''
  emit('close')
}

const shareExternal = async () => {
  selectedOption.value = 'external'
  const shareData = {
    title: props.postNickname ? `${props.postNickname} 的动态` : 'eu搭子动态',
    text: props.postContent ? props.postContent.substring(0, 100) : '快来看看这篇精彩动态！',
    // App 端没有 window.location：分享链接由页面通过 postShareUrl 传入
    url: props.postShareUrl || (typeof window !== 'undefined' && window.location ? window.location.href : '')
  }

  // 先完成客户端分享/复制，再异步补记次数：
  // 先把后端计数 await 完会拖慢反馈（网络慢时点击后长时间无任何提示），
  // 而且等待过久会丢失浏览器用户手势，导致 share/clipboard 调用失败
  try {
    if (isApp) {
      // App 端优先系统分享面板；不可用时回落复制链接，保证「点了有反馈」
      const shared = await shareWithSystem(shareData)
      if (shared) {
        toast.success('已调起系统分享')
      } else {
        await copyText(shareData.url)
        toast.success('链接已复制')
      }
    } else if (canUseNativeShare) {
      try {
        await navigator.share(shareData)
        toast.success('分享成功')
      } catch (e) {
        if (e && e.name === 'AbortError') return
        // 系统分享不可用（非安全上下文/未授予）时回落到复制链接
        await copyText(shareData.url)
        toast.success('链接已复制')
      }
    } else {
      // App 与桌面浏览器：复制链接，并给出明确反馈
      await copyText(shareData.url)
      toast.success('链接已复制')
    }
    emit('shared', 'external')
    close()
  } catch (e) {
    // P2-11：复制/分享都失败时不能再当成功关闭弹窗，避免传播数据虚高
    console.error('分享失败:', e)
    // 浏览器原始报错（如 Write permission denied）不直接抛给用户
    const msg = e && typeof e.message === 'string' && /[\u4e00-\u9fa5]/.test(e.message)
      ? e.message
      : '分享失败，请手动复制链接'
    toast.error(msg)
    return
  }

  // 记录分享次数失败不阻断分享（后端计数失败仅记日志）
  circleService.sharePost(props.postId).catch((e) => console.error('记录分享失败:', e))
}

const startRepost = () => {
  selectedOption.value = 'repost'
  showRepostInput.value = true
  // H5 下 ref 指向 uni-textarea 组件，直接调 focus() 会抛 TypeError；
  // 改用组件支持的 focus 属性，由 uni-app 运行时完成聚焦
  repostFocus.value = false
  nextTick(() => { repostFocus.value = true })
}

const cancelRepost = () => {
  showRepostInput.value = false
  repostFocus.value = false
  repostComment.value = ''
  selectedOption.value = ''
}

const confirmRepost = async () => {
  if (submitting.value) return
  submitting.value = true
  try {
    await circleService.repostPost(props.postId, repostComment.value.trim())
    emit('reposted')
    close()
  } catch (e) {
    console.error('转发失败:', e)
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.share-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.45);
  animation: fadeIn 0.2s;
}

/* 桌面端：分享遮罩约束到 800×1200 画布内并等比缩放 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .share-overlay {
    inset: auto;
    width: 800px;
    height: 1200px;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%) scale(var(--app-scale, 1));
    transform-origin: center center;
  }
}
/* #endif */

.share-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 420px;
  max-height: calc(100dvh - 48px);
  padding: 18px 20px 20px;
  background: var(--surface, #fff);
  border-radius: 16px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
  box-sizing: border-box;
  overflow-y: auto;
  animation: modalIn 0.22s ease;
}

.share-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  padding: 0 0 12px;
}

.share-title {
  font-size: var(--font-xl);
  font-weight: 600;
  color: var(--text-primary, #1f2329);
}

.share-close {
  display: flex;
  align-items: center;
  justify-content: center;
  /* 关闭按钮热区 44×44 */
  width: 44px;
  height: 44px;
  margin: -7px -7px -7px 0;
  padding: 0;
  background: var(--surface-sunken, #f2f3f7);
  border: none;
  border-radius: 50%;
  touch-action: manipulation;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}
.share-close::after {
  border: none;
}
.share-close:active {
  background: var(--border-strong);
  color: var(--text-primary);
}

/* 被分享内容预览 */
.share-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  margin-bottom: 14px;
  background: var(--surface-sunken, #f7f8fa);
  border-radius: 8px;
}

.preview-nickname {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary, #667eea);
}

.preview-content {
  font-size: 13px;
  line-height: 1.5;
  color: var(--text-secondary, #4e5969);
  word-break: break-all;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.share-options {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 16px;
}

.share-option {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--surface-sunken, #f7f8fa);
  border-radius: 12px;
  cursor: pointer;
  transition: background-color 0.15s, box-shadow 0.15s, transform 0.15s;
}

.share-option:active {
  background: var(--surface-sunken, #eef0f3);
  transform: scale(0.97);
}

/* 选中态：浅绿色填充 */
.share-option.is-selected {
  background: var(--color-success-soft, #d3f3c6);
}

.share-option.is-selected .share-label,
.share-option.is-selected .option-arrow {
  color: var(--color-online);
}

.option-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(102, 126, 234, 0.12);
  color: var(--color-primary, #667eea);
}

.option-icon--repost {
  background: rgba(118, 75, 162, 0.12);
  color: #764ba2;
}

.option-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.share-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-primary, #1f2329);
}

.share-desc {
  font-size: 12px;
  color: var(--text-muted, #86909c);
}

.option-arrow {
  flex-shrink: 0;
  color: var(--text-hint, #c0c4cc);
}

.repost-input {
  margin-bottom: 14px;
}

.repost-input textarea {
  width: 100%;
  padding: 12px;
  background: var(--surface-sunken, #f7f8fa);
  border: 1px solid transparent;
  border-radius: 10px;
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-primary, #1f2329);
  box-sizing: border-box;
  resize: none;
  outline: none;
  font-family: inherit;
}

.repost-input textarea:focus {
  background: var(--surface, #fff);
  border-color: rgba(102, 126, 234, 0.5);
}

.repost-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}

.repost-count {
  font-size: 12px;
  color: var(--text-muted, #86909c);
}

.repost-actions {
  display: flex;
  gap: 8px;
}

.btn-cancel {
  margin: 0;
  padding: 7px 18px;
  background: var(--surface-sunken, #f2f3f7);
  border: none;
  border-radius: 8px;
  font-size: 13px;
  color: var(--text-secondary, #4e5969);
  cursor: pointer;
}

.btn-confirm {
  margin: 0;
  padding: 7px 20px;
  background: var(--gradient-primary);
  border: none;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  color: #fff;
  cursor: pointer;
  box-shadow: 0 4px 10px rgba(102, 126, 234, 0.28);
}

.btn-cancel::after,
.btn-confirm::after,
.btn-close::after {
  border: none;
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.btn-confirm:disabled,
.btn-confirm[disabled="true"] {
  opacity: 0.5;
}

.btn-close {
  width: 100%;
  margin: 0;
  padding: 5px 10px;
  background: var(--surface-sunken, #f2f3f7);
  border: none;
  border-radius: 12px;
  font-size: var(--font-base);
  color: var(--text-secondary, #4e5969);
  cursor: pointer;
}

.btn-close:active,
.btn-cancel:active {
  background: var(--border-strong);
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes modalIn {
  from { opacity: 0; transform: scale(0.94); }
  to { opacity: 1; transform: scale(1); }
}
</style>
