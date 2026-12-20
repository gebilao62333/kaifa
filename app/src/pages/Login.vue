<template>
  <view class="login-page">
    <!-- 右上角关闭：有上一页就返回，直接打开/冷启动时回首页（游客可浏览首页） -->
    <view class="login-close" hover-class="login-close--hover" role="button" aria-label="关闭登录页" @click="handleClose">
      <AppIcon name="x" :size="20" class="login-close-icon" />
    </view>

    <view class="login-container">
      <view class="login-header">
        <view class="logo"><AppIcon name="gamepad" :size="60" /></view>
        <view class="title">eu搭子</view>
        <view class="subtitle">连接游戏玩家与搭子</view>
      </view>

      <view class="login-tabs">
        <text :class="['login-tab', { active: loginMode === 'password' }]" @click="loginMode = 'password'">密码登录</text>
        <text :class="['login-tab', { active: loginMode === 'code' }]" @click="loginMode = 'code'">验证码登录</text>
      </view>

      <view v-show="loginMode === 'password'" class="login-form">
        <FormField label="手机号">
          <input v-model="phone" type="tel" class="form-input" placeholder="请输入手机号" />
        </FormField>

        <FormField label="密码">
          <input v-model="password" type="password" class="form-input" placeholder="请输入密码" />
        </FormField>

        <button type="button" @click="handleLogin" class="login-btn" :disabled="isLoading || retryCooldown > 0">
          {{ retryCooldown > 0 ? retryCooldown + 's 后可重试' : (isLoading ? '登录中…' : '登 录') }}
        </button>
      </view>

      <view v-show="loginMode === 'code'" class="login-form">
        <FormField label="手机号">
          <input v-model="codePhone" type="tel" class="form-input" placeholder="请输入手机号" />
        </FormField>

        <FormField label="验证码">
          <view class="code-row">
            <input v-model="codeValue" type="text" class="form-input" placeholder="请输入验证码" />
            <button type="button" class="code-btn" :disabled="loginCodeSending" @click="sendLoginCode">
              {{ loginCodeSending ? loginCountdown + 's' : '获取验证码' }}
            </button>
          </view>
        </FormField>

        <button type="button" @click="handleCodeLogin" class="login-btn" :disabled="isLoading">
          {{ isLoading ? '登录中…' : '登 录' }}
        </button>
      </view>

      <view v-if="showThirdLogin" class="third-login">
        <view class="third-divider"><text>其他登录方式</text></view>
        <view class="third-btns">
          <button v-if="wechatLoginEnabled" type="button" class="third-btn wechat" :disabled="isLoading" @click="handleThirdLogin('wechat')">微信登录</button>
          <button v-if="qqLoginEnabled" type="button" class="third-btn qq" :disabled="isLoading" @click="handleThirdLogin('qq')">QQ 登录</button>
        </view>
      </view>

      <view class="login-links">
        <text class="link" @click="showRegister = true">注册账号</text>
        <text class="link" @click="showForgot = true">忘记密码</text>
      </view>
    </view>

    <CenterModal v-model="showRegister" title="注册账号">
      <FormField label="手机号">
        <input v-model="regPhone" type="text" class="form-input" placeholder="请输入手机号" />
      </FormField>
      <FormField label="验证码">
        <view class="code-row">
          <input v-model="regCode" type="text" class="form-input" placeholder="请输入验证码" />
          <button class="code-btn" :disabled="codeSending" @click="sendCode">{{ codeCountdown > 0 ? codeCountdown + 's' : (codeSending ? '发送中…' : '获取验证码') }}</button>
        </view>
      </FormField>
      <FormField label="设置密码">
        <input v-model="regPwd" type="password" class="form-input" placeholder="请输入密码（6-16位）" />
      </FormField>
      <FormField label="邀请码" hint="邀请码必填，共8位">
        <input v-model="regInviteCode" type="text" class="form-input" placeholder="请输入邀请码" maxlength="8" />
      </FormField>
      <button class="submit-btn" @click="handleRegister">注册</button>
    </CenterModal>

    <CenterModal v-model="showForgot" title="找回密码">
      <FormField label="手机号">
        <input v-model="forgotPhone" type="text" class="form-input" placeholder="请输入注册手机号" />
      </FormField>
      <FormField label="验证码">
        <view class="code-row">
          <input v-model="forgotCode" type="text" class="form-input" placeholder="请输入验证码" />
          <button class="code-btn" :disabled="codeSending" @click="sendCode">{{ codeCountdown > 0 ? codeCountdown + 's' : (codeSending ? '发送中…' : '获取验证码') }}</button>
        </view>
      </FormField>
      <FormField label="新密码">
        <input v-model="forgotPwd" type="password" class="form-input" placeholder="请输入新密码（6-16位）" />
      </FormField>
      <button class="submit-btn" @click="handleResetPwd">重置密码</button>
    </CenterModal>
  </view>
</template>

<script setup>
import { ref, computed, nextTick, onMounted } from 'vue'
import { useRouter, canResolve } from '@/common/route'
import { isApp } from '../common/platform'
import { useUserStore } from '../store/user-info'
import { toast } from '../composables/useToast'
import { RequestError } from '../common/common'
import AppIcon from '@/components/AppIcon.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import FormField from '../components/ui/FormField.vue'
import configService from '../services/configService'

const router = useRouter()

const readLoginRedirect = () => {
  try {
    const q = router.currentRoute.value.query.redirect
    if (q) return q
  } catch (e) {}
  try {
    const saved = uni.getStorageSync('__kaifa_login_redirect__')
    if (saved) { uni.removeStorageSync('__kaifa_login_redirect__'); return saved }
  } catch (e) {}
  return '/home'
}

const userStore = useUserStore()

// 右上角「关闭」：有上一页就返回；直接打开/冷启动（无页面栈）时回首页，游客可浏览首页
const handleClose = () => {
  router.back()
}

const phone = ref('')
const password = ref('')
const isLoading = ref(false)
const showRegister = ref(false)
const showForgot = ref(false)
// 第三方登录开关（管理后台「系统设置」可关闭）：默认开启，配置读取失败时保持默认展示
const wechatLoginEnabled = ref(true)
const qqLoginEnabled = ref(true)
const showThirdLogin = computed(() => wechatLoginEnabled.value || qqLoginEnabled.value)
const regPhone = ref('')
const regCode = ref('')
const regPwd = ref('')
const regInviteCode = ref('')
const forgotPhone = ref('')
const forgotCode = ref('')
const forgotPwd = ref('')
const codeSending = ref(false)
const codeCountdown = ref(0)
// C-7：429（IP 限流/账号锁定）后的冷却倒计时，禁用登录按钮并显示剩余秒数
const retryCooldown = ref(0)
let retryTimer = null

const startRetryCooldown = (seconds) => {
  const safe = Math.max(1, Math.min(Number(seconds) || 0, 3600))
  if (!safe) return
  retryCooldown.value = safe
  if (retryTimer) clearInterval(retryTimer)
  retryTimer = setInterval(() => {
    retryCooldown.value -= 1
    if (retryCooldown.value <= 0) {
      clearInterval(retryTimer)
      retryTimer = null
      retryCooldown.value = 0
    }
  }, 1000)
}

// C-7：发送验证码被 429 限流时用服务端 retryAfterSec 锁住按钮
const startCodeCooldown = (seconds) => {
  const safe = Math.max(1, Math.min(Number(seconds) || 0, 300))
  if (!safe) return
  codeSending.value = true
  codeCountdown.value = safe
  const timer = setInterval(() => {
    codeCountdown.value -= 1
    if (codeCountdown.value <= 0) {
      clearInterval(timer)
      codeSending.value = false
    }
  }, 1000)
}

const loginMode = ref('password')
const codePhone = ref('')
const codeValue = ref('')
const loginCodeSending = ref(false)
const loginCountdown = ref(0)
let loginTimer = null

const redirectAfterLogin = async () => {
  let redirect = readLoginRedirect()
  try {
    const decoded = decodeURIComponent(redirect)
    // 用 canResolve 而不是 getRoutes 严格等值：动态路由（/post-detail/:id）也能回跳
    redirect = canResolve(decoded) ? decoded : '/home'
  } catch (e) {
    redirect = '/home'
  }
  await nextTick()
  try {
    await router.push(redirect)
  } catch (error) {
    await router.push('/home')
  }
}

const sendLoginCode = async () => {
  if (!codePhone.value.trim()) { toast.warning('请输入手机号'); return }
  if (!/^1[3-9]\d{9}$/.test(codePhone.value.trim())) { toast.warning('手机号格式不正确'); return }
  loginCodeSending.value = true
  try {
    const result = await userStore.sendSms(codePhone.value.trim(), 'login')
    if (result.success) {
      // 非生产环境后端会回传验证码，自动填入以便联调；生产恒为空
      if (result.devCode) codeValue.value = result.devCode
      toast.success('验证码已发送', 5000)
      let countdown = 60
      loginCountdown.value = countdown
      loginTimer = setInterval(() => {
        countdown--
        loginCountdown.value = countdown
        if (countdown <= 0) {
          clearInterval(loginTimer)
          loginTimer = null
          loginCodeSending.value = false
        }
      }, 1000)
    } else {
      toast.error(result.message || '发送失败，请稍后重试')
      loginCodeSending.value = false
    }
  } catch (error) {
    console.error('发送登录验证码失败:', error)
    toast.error('发送失败，请稍后重试')
    loginCodeSending.value = false
  }
}

const handleCodeLogin = async () => {
  if (!codePhone.value.trim()) { toast.warning('请输入手机号'); return }
  if (!/^1[3-9]\d{9}$/.test(codePhone.value.trim())) { toast.warning('手机号格式不正确'); return }
  if (!codeValue.value.trim()) { toast.warning('请输入验证码'); return }
  isLoading.value = true
  try {
    const result = await userStore.loginMobile(codePhone.value.trim(), codeValue.value.trim())
    if (result.success) {
      toast.success('登录成功')
      await redirectAfterLogin()
    } else {
      toast.error(result.message || '登录失败')
    }
  } catch (error) {
    if (error instanceof RequestError && error.status === 422) {
      toast.error('验证码错误或已过期')
      return
    }
    toast.error(error.message || '登录失败，请稍后重试')
  } finally {
    isLoading.value = false
  }
}

// App 端拉起对应平台的授权 SDK，只有拿到 openid/uid 才说明授权链路可用；
// 未配置平台 SDK 的基座里 uni.login 会直接 fail，这里统一回落空串交给调用方提示。
const requestAppAuth = (provider) => new Promise((resolve) => {
  // 直接调 uni.login（不要取出方法引用），保留 uni API 方法内的 this 绑定
  if (typeof uni === 'undefined' || !uni || typeof uni.login !== 'function') { resolve(''); return }
  const providerMap = { wechat: 'weixin', qq: 'qq' }
  try {
    uni.login({
      provider: providerMap[provider] || provider,
      success: (res) => {
        const authResult = (res && (res.authResult || res.auth_result)) || res || {}
        resolve(authResult.openid || authResult.openId || authResult.uid || '')
      },
      fail: () => resolve('')
    })
  } catch (e) {
    resolve('')
  }
})

// 第三方登录：H5 依赖平台授权回调带回的 openId（?provider=wechat&openId=xxx），
// App 端先尝试拉起平台授权。拿不到授权信息时只提示、不伪造登录。
const isThirdLoginEnabled = (provider) => (provider === 'qq' ? qqLoginEnabled.value : wechatLoginEnabled.value)

const handleThirdLogin = async (provider) => {
  if (isLoading.value) return
  // 管理后台关闭后即使按钮被旧缓存渲染出来也不允许发起登录（后端同样会拒绝）
  if (!isThirdLoginEnabled(provider)) {
    toast.info('该登录方式已关闭')
    return
  }
  const q = router.currentRoute.value.query || {}
  const fromProvider = q.provider
  let openId = q.openId || q.openid || ''
  const userInfo = { nickname: q.nickname || '', avatar: q.avatar || '' }

  if (!isApp) {
    // 与旧站同款提示：H5 没有授权回调参数时不能发起第三方登录
    if (!openId || (fromProvider && fromProvider !== provider)) {
      toast.info('第三方登录需经对应平台授权后回调，当前未接入')
      return
    }
  } else {
    if (!openId) openId = await requestAppAuth(provider)
    if (!openId) {
      toast.info('第三方登录需在对应平台授权后接入，当前未接入')
      return
    }
  }

  isLoading.value = true
  try {
    const result = await userStore.loginThird(provider, openId, userInfo)
    if (result.success) {
      toast.success('登录成功')
      await redirectAfterLogin()
    } else {
      toast.error(result.message || '登录失败')
    }
  } catch (error) {
    toast.error(error.message || '登录失败')
  } finally {
    isLoading.value = false
  }
}

const handleFieldErrors = (error) => {
  if (error.fieldErrors && typeof error.fieldErrors === 'object') {
    const errorMessages = []
    for (const [field, messages] of Object.entries(error.fieldErrors)) {
      const fieldNames = {
        phone: '手机号',
        password: '密码',
        code: '验证码',
        email: '邮箱'
      }
      const fieldName = fieldNames[field] || field
      if (Array.isArray(messages)) {
        messages.forEach(msg => {
          errorMessages.push(`${fieldName}${msg}`)
        })
      } else {
        errorMessages.push(`${fieldName}${messages}`)
      }
    }
    if (errorMessages.length > 0) {
      toast.error(errorMessages.join('；'))
      return true
    }
  }
  return false
}

const handleLogin = async () => {
  // 增强表单验证
  if (!phone.value.trim()) {
    toast.warning('请输入手机号')
    return
  }

  // 手机号格式验证
  if (!/^1[3-9]\d{9}$/.test(phone.value.trim())) {
    toast.warning('手机号格式不正确')
    return
  }

  if (!password.value) {
    toast.warning('请输入密码')
    return
  }

  if (password.value.length < 6) {
    toast.warning('密码至少6位')
    return
  }

  if (password.value.length > 16) {
    toast.warning('密码最多16位')
    return
  }

  isLoading.value = true

  try {
    const result = await userStore.login({
      phone: phone.value.trim(),
      password: password.value
    })

    if (result.success) {
      toast.success('登录成功')
      let redirect = readLoginRedirect()

      if (redirect) {
        try {
          const decoded = decodeURIComponent(redirect)
          if (canResolve(decoded)) {
            redirect = decoded
          } else {
            console.warn('无效的重定向路径:', decoded, '，将跳转到首页')
            redirect = '/home'
          }
        } catch (e) {
          console.warn('重定向路径解码失败:', redirect, '，将跳转到首页')
          redirect = '/home'
        }
      }

      // 使用 nextTick 替代 setTimeout，确保 DOM 更新后立即跳转
      await nextTick()
      try {
        await router.push(redirect)
        if (import.meta.env.DEV) console.log('跳转成功:', redirect)
      } catch (error) {
        console.error('跳转失败:', error)
        await router.push('/home')
      }
    } else {
      if (result.error && result.error.fieldErrors) {
        handleFieldErrors(result.error)
      } else {
        toast.error(result.message || '登录失败')
        if (result.retryAfterSec) startRetryCooldown(result.retryAfterSec)
      }
    }
  } catch (error) {
    console.error('登录失败:', error)
    if (error.retryAfterSec) startRetryCooldown(error.retryAfterSec)
    if (error instanceof RequestError) {
      if (error.status === 422 && handleFieldErrors(error)) {
        return
      }
      if (error.status === 422) {
        toast.error('登录信息验证失败，请检查手机号和密码格式')
        return
      }
    }
    toast.error(error.message || '登录失败，请稍后重试')
  } finally {
    isLoading.value = false
  }
}

const sendCode = async () => {
  const phone = showRegister.value ? regPhone.value : forgotPhone.value
  
  if (!phone) {
    toast.warning('请输入手机号')
    return
  }

  if (!/^1[3-9]\d{9}$/.test(phone)) {
    toast.warning('手机号格式不正确')
    return
  }

  codeSending.value = true
  
  try {
    const type = showRegister.value ? 'register' : 'reset'
    const result = await userStore.sendSms(phone, type)
    
    if (result.success) {
      // 非生产环境后端会回传验证码，自动填入对应输入框；生产恒为空
      if (result.devCode) {
        if (showRegister.value) regCode.value = result.devCode
        else forgotCode.value = result.devCode
      }
      toast.success('验证码已发送', 5000)
      
      let countdown = 60
      codeCountdown.value = countdown
      const timer = setInterval(() => {
        countdown--
        codeCountdown.value = countdown
        if (countdown <= 0) {
          clearInterval(timer)
          codeSending.value = false
        }
      }, 1000)
    } else {
      toast.error(result.message || '发送失败，请稍后重试')
      codeSending.value = false
      if (result.retryAfterSec) startCodeCooldown(result.retryAfterSec)
    }
  } catch (error) {
    console.error('发送验证码失败:', error)
    toast.error(error.message || '发送失败，请稍后重试')
    codeSending.value = false
    if (error.retryAfterSec) startCodeCooldown(error.retryAfterSec)
  }
}

const handleRegister = async () => {
  // 增强注册表单验证
  if (!regPhone.value.trim()) {
    toast.warning('请输入手机号')
    return
  }

  if (!/^1[3-9]\d{9}$/.test(regPhone.value.trim())) {
    toast.warning('手机号格式不正确')
    return
  }

  if (!regCode.value.trim()) {
    toast.warning('请输入验证码')
    return
  }

  if (regCode.value.length < 4 || regCode.value.length > 6) {
    toast.warning('验证码格式不正确（4-6位）')
    return
  }

  if (!regPwd.value) {
    toast.warning('请设置密码')
    return
  }

  if (regPwd.value.length < 6) {
    toast.warning('密码至少6位')
    return
  }

  if (regPwd.value.length > 16) {
    toast.warning('密码最多16位')
    return
  }

  // 仅允许邀请码注册：邀请码必填且必须是 8 位字母数字
  const inviteCode = regInviteCode.value.trim().toUpperCase()
  if (!inviteCode) {
    toast.warning('请输入邀请码')
    return
  }

  if (!/^[A-Z0-9]{8}$/.test(inviteCode)) {
    toast.warning('邀请码格式不正确（8位字母数字）')
    return
  }

  // 密码强度提示（可选）
  const hasNumber = /\d/.test(regPwd.value)
  const hasLetter = /[a-zA-Z]/.test(regPwd.value)
  if (!(hasNumber && hasLetter)) {
    toast.info('建议使用字母+数字组合的密码更安全')
  }

  try {
    const result = await userStore.register(regPhone.value, regPwd.value, regCode.value, inviteCode)
    
    if (result.success) {
      toast.success('注册成功')
      showRegister.value = false
      
      let redirect = readLoginRedirect()
      try {
        const decoded = decodeURIComponent(redirect)
        redirect = canResolve(decoded) ? decoded : '/home'
      } catch (e) {
        redirect = '/home'
      }
      router.push(redirect)
    } else {
      toast.error(result.message || '注册失败')
    }
  } catch (error) {
    console.error('注册失败:', error)
    toast.error('注册失败，请稍后重试')
  }
}

const handleResetPwd = async () => {
  // 增强重置密码表单验证
  if (!forgotPhone.value.trim()) {
    toast.warning('请输入手机号')
    return
  }

  if (!/^1[3-9]\d{9}$/.test(forgotPhone.value.trim())) {
    toast.warning('手机号格式不正确')
    return
  }

  if (!forgotCode.value.trim()) {
    toast.warning('请输入验证码')
    return
  }

  if (forgotCode.value.length < 4 || forgotCode.value.length > 6) {
    toast.warning('验证码格式不正确（4-6位）')
    return
  }

  if (!forgotPwd.value) {
    toast.warning('请设置新密码')
    return
  }

  if (forgotPwd.value.length < 6) {
    toast.warning('密码至少6位')
    return
  }

  if (forgotPwd.value.length > 16) {
    toast.warning('密码最多16位')
    return
  }

  try {
    const result = await userStore.resetPassword(forgotPhone.value, forgotPwd.value, forgotCode.value)
    
    if (result.success) {
      toast.success('密码重置成功，请登录')
      showForgot.value = false
      phone.value = forgotPhone.value
    } else {
      toast.error(result.message || '重置失败')
    }
  } catch (error) {
    console.error('重置密码失败:', error)
    toast.error('重置失败，请稍后重试')
  }
}

// 登录方式开关由管理后台控制：关闭的渠道隐藏按钮，全部关闭时整块「其他登录方式」隐藏
const loadLoginConfig = async () => {
  try {
    const res = await configService.getLoginConfig()
    if (res && res.code === 200 && res.data) {
      if (res.data.wechatLoginEnabled === false) wechatLoginEnabled.value = false
      if (res.data.qqLoginEnabled === false) qqLoginEnabled.value = false
    }
  } catch (e) {
    // 配置读取失败时保持默认展示；按钮可见也不代表能登录，后端会拒绝已关闭的渠道
  }
}

// 已登录用户不应停留在登录页（退出登录会先清 token，不会误跳）
onMounted(() => {
  loadLoginConfig()
  if (userStore.token) {
    try { router.replace('/home') } catch (e) { /* 交由路由守卫兜底 */ }
  }
})
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  min-height: 100dvh;
  height: 100vh;
  height: 100dvh;
  background: var(--gradient-primary);
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  /* 铺满可视区：去掉默认内边距；!important 覆盖 global.css PC 端对 .login-page 的 padding !important */
  padding: 0 !important;
}

.login-close {
  position: fixed;
  top: 14px;
  top: calc(var(--status-bar-height, 0px) + 14px);
  right: 16px;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background-color: rgba(255, 255, 255, 0.92);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 20;
  cursor: pointer;
  transition: transform 0.2s, background-color 0.2s;
}

.login-close--hover {
  background-color: #ffffff;
  transform: scale(0.94);
}

.login-close-icon {
  color: #555;
}

.login-container {
  width: 100%;
  max-width: none;
  min-height: 100vh;
  min-height: 100dvh;
  background-color: var(--surface, #fff);
  border-radius: 0;
  padding: 48px 24px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

/* 全屏适配：卡片铺满可视区，内部内容在宽屏下限宽居中，避免输入框被过度拉伸 */
.login-header,
.login-tabs,
.login-form,
.login-links {
  width: 100%;
  max-width: 460px;
  margin-left: auto;
  margin-right: auto;
}

.login-header {
  text-align: center;
  margin-bottom: 30px;
}

.logo {
  color: var(--text-primary);
  margin-bottom: 15px;
}

.title {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 8px;
}

.subtitle {
  font-size: 12px;
  color: var(--text-muted);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* 弹层与字段结构由 CenterModal / FormField 提供，这里只保留业务控件样式 */
.form-input {
  width: 100%;
  height: 48px;
  padding: 0 var(--space-md);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  font-size: 12px;
  transition: border-color var(--duration-base) var(--ease-standard),
    box-shadow var(--duration-base) var(--ease-standard);
  box-sizing: border-box;
}

.form-input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.form-input::placeholder {
  color: var(--text-hint);
}

.login-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 50px;
  margin-top: var(--space-xs);
  padding: 0;
  background: var(--gradient-primary);
  color: #fff;
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--font-lg);
  font-weight: 600;
  text-align: center;
  line-height: 50px;
  cursor: pointer;
  box-shadow: var(--shadow-primary-btn);
  transition: transform var(--duration-fast) var(--ease-standard);
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.login-btn:disabled,
.login-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
  box-shadow: none;
}

.login-links {
  display: flex;
  justify-content: space-between;
  margin-top: var(--space-md);
  padding-top: var(--space-md);
  border-top: 1px solid var(--divider);
}

.link {
  font-size: 12px;
  color: var(--color-primary);
  cursor: pointer;
}

/* 登录主表单：标签与输入框文字随全站统一为 10px */
.login-form :deep(.form-label),
.login-form :deep(.uni-input-input) {
  font-size: 10px !important;
}

.code-row {
  display: flex;
  gap: 10px;
}

.code-row .form-input {
  flex: 1;
}

.code-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 16px;
  background: var(--surface-sunken, #f0f0f0);
  border: 1px solid var(--border);
  border-radius: 12px;
  font-size: 13px;
  line-height: 1;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;
}

.code-btn:hover:not(:disabled):not([disabled="true"]) {
  background: #e8e8e8;
}

.code-btn:disabled,
.code-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
}





.submit-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 48px;
  padding: 0;
  background: var(--gradient-primary);
  color: #fff;
  border: none;
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  line-height: 48px;
  cursor: pointer;
  transition: all 0.3s;
  margin-top: 4px;
}

.submit-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);
}

/* PC端登录页面优化 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .login-page {
    padding: 0 !important;
    /* 两侧与全站页面底色一致，不露渐变。
       跟随 --bg-page 令牌：写死 #f5f5f7 会让深色模式下的 PC 登录页变成亮灰底 */
    background: var(--bg-page);
    /* 桌面端 uni-app 壳固定 1200px，100dvh 只等于浏览器视口高度，底部会留空 */
    min-height: 100%;
    height: 100%;
  }

  /* 白色卡片收敛到与 PageLayout 一致的内容列（800px 画布居中） */
  .login-container {
    max-width: var(--layout-max-width-pc, 650px);
    margin: 0 auto;
    padding: 64px 32px;
    border-radius: 0;
    min-height: 100%;
    height: 100%;
  }

  /* 关闭按钮收敛到内容列内：右缘对齐内容列的右缘 */
  .login-close {
    right: calc(50% - var(--layout-max-width-pc, 650px) / 2 + 16px);
  }

  .title {
    font-size: 24px;
  }
  
  .login-form {
    gap: 18px;
  }
  
  .form-input {
    height: 46px;
    font-size: 14px;
  }
  
  .login-btn {
    height: 48px;
    font-size: var(--font-base);
    border-radius: 14px;
  }
  
  .login-links {
    margin-top: 20px;
    padding-top: 16px;
  }
}
/* #endif */

/* #ifdef H5 */
@media (min-width: 1024px) {
  .login-container {
    max-width: var(--layout-max-width-pc-lg, 800px);
  }

  .login-close {
    right: calc(50% - var(--layout-max-width-pc-lg, 800px) / 2 + 16px);
  }
}
/* #endif */

.login-tabs { display: flex; gap: var(--space-md); margin-bottom: var(--space-md); justify-content: center; }
.login-tab { font-size: 12px; color: var(--text-muted); padding-bottom: 6px; cursor: pointer; border-bottom: 2px solid transparent; transition: all .2s; }
.login-tab.active { color: var(--color-primary, #667eea); border-bottom-color: var(--color-primary, #667eea); font-weight: 600; }
.third-login { margin-top: 20px; }
.third-divider { display: flex; align-items: center; color: #bbb; font-size: 12px; margin: 12px 0; }
.third-divider::before, .third-divider::after { content: ''; flex: 1; height: 1px; background: #eee; }
/* H5 把 <text> 编译成 <uni-text>，标签选择器需双写 */
.third-divider text,
.third-divider uni-text { padding: 0 12px; }
.third-btns { display: flex; gap: 12px; }
.third-btn { flex: 1; height: 44px; line-height: 44px; padding: 0; margin: 0; border-radius: 10px; border: 1px solid var(--divider); background: var(--surface, #fff); font-size: 14px; cursor: pointer; transition: all .2s; }
.third-btn::after { border: none; }
.third-btn:active { transform: scale(0.97); }
.third-btn:disabled,
.third-btn[disabled="true"] { opacity: 0.5; }
.third-btn.wechat { color: #07c160; border-color: #07c160; }
.third-btn.qq { color: #12b7f5; border-color: #12b7f5; }
</style>