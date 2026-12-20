<template>
  <PageLayout>
    <template #nav>
      <NavBar title="邀请有礼" />
    </template>

    <view class="content">
      <!-- 邀请奖励主卡片 -->
      <view class="hero-card">
        <view class="hero-title">
          <AppIcon name="gift" :size="22" class="hero-icon" />
          <text>邀请好友 赢取奖励</text>
        </view>
        <view class="hero-desc">每成功邀请一位好友注册并完成首次充值，双方均可获得金币奖励，多邀多得。</view>

        <view class="invite-code-row">
          <view class="code-label">
            <text>我的邀请码</text>
            <text class="countdown" v-if="countdown">剩余 {{ countdown }}</text>
          </view>
          <view class="code-box">
            <text class="code-text">{{ inviteCode }}</text>
            <view class="refresh-btn" :class="{ disabled: refreshing }" @click="refreshCode()">
              <AppIcon name="refresh" :size="14" />
              <text>{{ refreshing ? '刷新中' : '刷新' }}</text>
            </view>
          </view>
        </view>

        <view class="invite-link-row">
          <view class="code-label">邀请链接</view>
          <view class="link-box">
            <text class="link-text">{{ inviteLink }}</text>
            <view class="copy-btn" @click="copyInviteLink">
              <AppIcon name="clipboard" :size="14" />
              <text>复制</text>
            </view>
          </view>
        </view>

        <!-- 邀请二维码（直接展示，由 qrEnabled 开关控制） -->
        <view class="qr-section" v-if="qrEnabled">
          <view class="qr-box">
            <image v-if="qrImage" mode="aspectFit" :src="qrImage" class="qr-img" />
            <text v-else class="qr-fail">二维码生成失败</text>
          </view>
          <view class="qr-caption">扫码下载 eu搭子，输入邀请码 {{ inviteCode }}</view>
          <view class="qr-save" @click="saveQrImage">
            <AppIcon name="download" :size="14" />
            <text>保存二维码</text>
          </view>
        </view>
      </view>

      <!-- 奖励统计 -->
      <SummaryCard :items="statItems" />

      <!-- 奖励规则 -->
      <SectionPanel title="奖励规则">
        <view class="rule-list">
          <view class="rule-item" v-for="(rule, index) in rules" :key="index">
            <text class="rule-index">{{ index + 1 }}</text>
            <text class="rule-text">{{ rule }}</text>
          </view>
        </view>
        <view class="rules-tip">奖励金币可在「我的钱包」中查看，达到提现门槛后可申请提现。</view>
      </SectionPanel>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import SummaryCard from '../components/ui/SummaryCard.vue'
import AppIcon from '@/components/AppIcon.vue'
import { useUserStore } from '../store/user-info'
import { toast } from '../composables/useToast'
import { isApp } from '../common/platform'
import qrcode from 'qrcode-generator'
import configService from '../services/configService'
import inviteService from '../services/inviteService'

const userStore = useUserStore()

// 邀请有礼功能开关：由管理后台控制「二维码」入口是否展示；
// 读取失败或缺省时默认开启，保证入口可见（后端会在接口侧二次校验）
const qrEnabled = ref(true)

const loadInviteConfig = async () => {
  try {
    const res = await configService.getInviteConfig()
    const data = res?.data || {}
    qrEnabled.value = data.qrEnabled !== false
  } catch (e) {
    // 开关读取失败按开启处理，不阻塞邀请页主流程
    qrEnabled.value = true
  }
}

// === 时效邀请码 ===
// 邀请码由后端 Redis 生成并带 7 天 TTL；前端展示剩余时间倒计时，
// 到期自动刷新，也可手动点击刷新按钮换码。
const inviteCode = ref('')
const expiresAt = ref(0)
const countdown = ref('')
const refreshing = ref(false)
let countdownTimer = null

// 兜底邀请码：接口失败时用 userId，避免页面空白
const fallbackCode = computed(() => {
  const profile = userStore.profile || {}
  return String(profile.inviteCode || profile.invite_code || profile.userId || '')
})

const formatCountdown = (ms) => {
  if (ms <= 0) return '已过期'
  const totalSec = Math.floor(ms / 1000)
  const days = Math.floor(totalSec / 86400)
  const h = Math.floor((totalSec % 86400) / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const pad = (n) => String(n).padStart(2, '0')
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`
  return days > 0 ? `${days}天 ${hms}` : hms
}

const stopCountdown = () => {
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
}

const startCountdown = () => {
  stopCountdown()
  const tick = () => {
    const remain = expiresAt.value - Date.now()
    countdown.value = formatCountdown(remain)
    if (remain <= 0) {
      stopCountdown()
      // 到期自动刷新
      refreshCode(true)
    }
  }
  tick()
  countdownTimer = setInterval(tick, 1000)
}

const applyCodeResult = (data) => {
  inviteCode.value = String(data?.code || '')
  expiresAt.value = Number(data?.expiresAt) || 0
  if (expiresAt.value > Date.now()) {
    startCountdown()
  } else {
    countdown.value = '已过期'
    refreshCode(true)
  }
}

const loadCode = async () => {
  try {
    const res = await inviteService.getInviteCode()
    if (res?.data?.code) {
      applyCodeResult(res.data)
      return
    }
  } catch (e) {
    // 接口失败走兜底
  }
  inviteCode.value = fallbackCode.value
  expiresAt.value = 0
  countdown.value = ''
}

const refreshCode = async (silent = false) => {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const res = await inviteService.refreshInviteCode()
    if (res?.data?.code) {
      applyCodeResult(res.data)
      if (!silent) toast.success('邀请码已刷新')
    } else if (!silent) {
      toast.error('刷新失败，请稍后重试')
    }
  } catch (e) {
    if (!silent) toast.error('刷新失败，请稍后重试')
  } finally {
    refreshing.value = false
  }
}

onMounted(() => {
  loadInviteConfig()
  loadCode()
})

onUnmounted(stopCountdown)

// 本地生成邀请链接二维码 data URL，避免依赖第三方二维码服务
const qrImage = computed(() => {
  if (!inviteLink.value) return ''
  try {
    const qr = qrcode(0, 'M')
    qr.addData(inviteLink.value)
    qr.make()
    return qr.createDataURL(8, 2)
  } catch (e) {
    console.error('生成邀请二维码失败:', e)
    return ''
  }
})

// 邀请链接：H5 取当前域名拼 invite 参数；App 端用约定的落地页占位
const inviteLink = computed(() => {
  const code = inviteCode.value
  let base = ''
  if (!isApp && typeof window !== 'undefined' && window.location) {
    base = window.location.origin + window.location.pathname
  } else {
    base = 'https://m.eudazi.com'
  }
  const sep = base.indexOf('?') >= 0 ? '&' : '?'
  return `${base}${sep}invite=${encodeURIComponent(code)}`
})

const stats = ref({
  invitedCount: 0,
  rewardCoins: 0,
  availableCoins: 0
})

// 统计口径交给共享汇总卡，与收入/支出/提现明细保持一致
const statItems = computed(() => [
  { label: '已邀请好友', value: `${stats.value.invitedCount} 人`, tone: '' },
  { label: '累计奖励金币', value: Number(stats.value.rewardCoins || 0).toFixed(2), tone: 'primary' },
  { label: '可提现金币', value: Number(stats.value.availableCoins || 0).toFixed(2), tone: 'income' }
])

const rules = [
  '好友通过您的邀请码或邀请链接注册账号，即视为邀请成功。',
  '好友完成首次充值后，您将获得金币奖励，好友也将获得新人金币礼包。',
  '每位好友仅可被邀请一次，重复邀请不计入奖励。',
  '奖励金币实时发放至您的钱包，可在「我的钱包」中查看明细。',
  '恶意刷邀请、虚假注册等违规行为将被取消奖励并封禁账号。'
]

// 复制文本：H5 优先 navigator.clipboard，降级 execCommand；App 走 uni.setClipboardData
const copyText = async (text, successMsg = '已复制') => {
  if (!text) {
    toast.error('暂无可复制内容')
    return
  }
  if (!isApp && typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(successMsg)
      return
    } catch (e) { /* 降级 */ }
  }
  if (!isApp) {
    try {
      const el = document.createElement('textarea')
      el.value = text
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(el)
      if (!ok) throw new Error('execCommand copy failed')
      toast.success(successMsg)
      return
    } catch (e) { /* 继续走 uni 兜底 */ }
  }
  if (typeof uni !== 'undefined' && typeof uni.setClipboardData === 'function') {
    try {
      await new Promise((resolve, reject) => {
        uni.setClipboardData({
          data: text,
          showToast: false,
          success: resolve,
          fail: (err) => reject(new Error((err && err.errMsg) || '复制失败'))
        })
      })
      toast.success(successMsg)
    } catch (e) {
      toast.error(e.message || '复制失败，请手动复制')
    }
  } else {
    toast.error('当前环境不支持复制，请手动复制')
  }
}

const copyInviteLink = () => copyText(inviteLink.value, '邀请链接已复制')

// 保存二维码图片：App 端走 uni.saveImageToPhotosAlbum，H5 端用 <a download> 触发下载
const saveQrImage = () => {
  if (!qrImage.value) {
    toast.error('二维码未生成，请稍后重试')
    return
  }
  if (isApp && typeof uni !== 'undefined' && typeof uni.saveImageToPhotosAlbum === 'function') {
    uni.saveImageToPhotosAlbum({
      filePath: qrImage.value,
      success: () => toast.success('二维码已保存到相册'),
      fail: (err) => {
        const msg = (err && err.errMsg) || ''
        if (msg.includes('auth deny') || msg.includes('authorize')) {
          toast.error('请在系统设置中开启相册权限')
        } else {
          toast.error('保存失败，请截图保存')
        }
      }
    })
    return
  }
  // H5：data URL 直接走下载
  try {
    const a = document.createElement('a')
    a.href = qrImage.value
    a.download = `邀请二维码-${inviteCode.value}.png`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    toast.success('二维码已下载')
  } catch (e) {
    toast.error('保存失败，请长按图片保存')
  }
}
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.hero-card {
  background: var(--gradient-primary);
  border-radius: var(--card-radius, 12px);
  padding: var(--space-md);
  box-shadow: var(--shadow-primary-btn);
  color: #fff;
}

.hero-title {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-xl);
  font-weight: 700;
  margin-bottom: var(--space-xs);
}

.hero-icon {
  color: var(--color-gold-start);
}

.hero-desc {
  font-size: var(--font-sm);
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.88);
  margin-bottom: var(--space-md);
}

.invite-code-row,
.invite-link-row {
  margin-bottom: var(--space-sm);
}

.code-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  font-size: var(--font-sm);
  color: rgba(255, 255, 255, 0.8);
  margin-bottom: var(--space-xs);
}

.countdown {
  font-size: var(--font-xs);
  color: rgba(255, 255, 255, 0.7);
  font-variant-numeric: tabular-nums;
}

.code-box {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 刷新按钮是 44px 热区的绝对定位胶囊，框高必须自己兜住它 + 上下留白，
     否则 44px 胶囊会顶出虚线边框（桌面实测按钮 44px > 框 35px） */
  min-height: 60px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px dashed rgba(255, 255, 255, 0.38);
  border-radius: var(--radius-md);
  padding: var(--space-xs) 72px;
}

.code-text {
  font-size: var(--font-2xl);
  font-weight: 700;
  letter-spacing: 2px;
  /* 字距会在末尾字符后多留 2px，补同宽缩进让字形在框内视觉居中 */
  text-indent: 2px;
  line-height: 1.2;
  color: #fff;
}

.refresh-btn {
  position: absolute;
  right: var(--space-xs);
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  /* 刷新邀请码热区 44px */
  min-width: 44px;
  min-height: 44px;
  padding: 0 var(--space-sm);
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.36);
  border-radius: var(--radius-pill);
  font-size: var(--font-sm);
  line-height: 1;
  color: #fff;
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color 0.18s ease, opacity 0.18s ease, transform 0.18s ease;
}

.refresh-btn:hover {
  background: rgba(255, 255, 255, 0.3);
}

.refresh-btn:active {
  background: rgba(255, 255, 255, 0.36);
  transform: translateY(-50%) scale(0.96);
}

.refresh-btn.disabled {
  opacity: 0.65;
  pointer-events: none;
}

/* 刷新中让图标持续旋转：原来只有文字变灰，用户看不出「正在请求」还是「卡住了」 */
.refresh-btn.disabled .app-icon {
  animation: invite-code-spin 1s linear infinite;
}

@keyframes invite-code-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.copy-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  background: var(--surface, #fff);
  color: var(--color-primary);
  font-size: var(--font-sm);
  /* 复制操作热区 44px */
  min-width: 44px;
  min-height: 44px;
  padding: 0 var(--space-sm);
  border-radius: var(--radius-pill);
  cursor: pointer;
  flex: none;
  touch-action: manipulation;
}

.copy-btn:active {
  opacity: 0.7;
}

.link-box {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  background: rgba(255, 255, 255, 0.12);
  border-radius: var(--radius-md);
  padding: var(--space-xs) var(--space-sm);
}

.link-text {
  flex: 1;
  min-width: 0;
  font-size: var(--font-xs);
  color: rgba(255, 255, 255, 0.8);
  word-break: break-all;
  line-height: 1.5;
}

.rule-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.rule-item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-xs);
}

.rule-index {
  flex: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--gradient-primary);
  color: #fff;
  font-size: var(--font-xs);
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  margin-top: 1px;
}

.rule-text {
  flex: 1;
  min-width: 0;
  font-size: var(--font-base);
  color: var(--text-secondary);
  line-height: 1.6;
}

.rules-tip {
  margin-top: var(--space-sm);
  padding-top: var(--space-sm);
  border-top: 1px solid var(--divider);
  font-size: var(--font-xs);
  color: var(--text-muted);
  line-height: 1.6;
}

/* 邀请二维码（内联展示） */
.qr-section {
  margin-top: var(--space-md);
  display: flex;
  flex-direction: column;
  align-items: center;
}

.qr-box {
  width: 180px;
  height: 180px;
  padding: var(--space-sm);
  background: var(--surface, #fff);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.qr-img {
  width: 100%;
  height: 100%;
}

.qr-fail {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.qr-caption {
  margin-top: var(--space-sm);
  font-size: var(--font-sm);
  color: rgba(255, 255, 255, 0.9);
}

.qr-save {
  margin-top: var(--space-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  /* 保存二维码热区 44px */
  min-height: 44px;
  padding: 0 var(--space-md);
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: var(--radius-pill);
  font-size: var(--font-sm);
  color: #fff;
  cursor: pointer;
  touch-action: manipulation;
}

.qr-save:active {
  opacity: 0.7;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>
