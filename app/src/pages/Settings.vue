<template>
  <PageLayout>
    <template #nav>
      <NavBar title="设置" />
    </template>

    <view class="content">
      <ListCard title="账号与安全">
        <ListRow class="menu-item" label="编辑资料" icon="user" arrow clickable @click="goEditProfile" />
        <ListRow
          v-if="realNameEnabled"
          class="menu-item"
          label="实名认证"
          icon="check-circle"
          arrow
          clickable
          @click="goRealName"
        >
          <template #value>
            <text class="menu-status">{{ realNameStatusText }}</text>
          </template>
        </ListRow>
        <ListRow class="menu-item" label="更换手机号" icon="smartphone" arrow clickable @click="openChangePhone">
          <template #value>
            <text class="menu-status">{{ maskedPhone || '未绑定' }}</text>
          </template>
        </ListRow>
        <ListRow class="menu-item" label="修改密码" icon="lock" arrow clickable @click="showChangePwd = true" />
        <ListRow class="menu-item" label="隐私模式" icon="eye-off" arrow clickable @click="openPrivacyModal" />
      </ListCard>

      <ListCard title="通用设置">
        <ListRow class="menu-item" label="消息通知" icon="bell" arrow clickable @click="showNotification = true" />
        <ListRow class="menu-item" label="深色模式" icon="moon">
          <template #value>
            <view class="switch" data-testid="dark-mode-switch" :class="{ active: darkMode }" role="switch" @click="toggleDarkMode"></view>
          </template>
        </ListRow>
        <ListRow class="menu-item" label="VIP设置" icon="crown" gold arrow clickable @click="goVipCenter" />
        <ListRow class="menu-item" label="语音通话" icon="mic" arrow clickable @click="showCallPrice = true; callPriceType = 'voice'">
          <template #value>
            <text v-if="callSettings.voice" class="menu-status">{{ callSettings.voicePrice }} 金币/分钟</text>
          </template>
        </ListRow>
        <ListRow class="menu-item" label="视频通话" icon="video" arrow clickable @click="showCallPrice = true; callPriceType = 'video'">
          <template #value>
            <text v-if="callSettings.video" class="menu-status">{{ callSettings.videoPrice }} 金币/分钟</text>
          </template>
        </ListRow>
        <ListRow class="menu-item" label="清理缓存" icon="trash" arrow clickable @click="clearCache">
          <template #value>
            <text class="menu-status">{{ cacheSize }}</text>
          </template>
        </ListRow>
      </ListCard>

      <ListCard title="其他">
        <ListRow class="menu-item" label="关于我们" icon="help-circle" arrow clickable @click="goAboutUs" />
        <ListRow class="menu-item" label="意见反馈" icon="message" arrow clickable @click="goFeedback" />
      </ListCard>

      <view class="logout-section">
        <button class="logout-btn" @click="handleLogout">退出登录</button>
      </view>
    </view>

    <CenterModal
      :model-value="showPhone"
      title="更换手机号"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="!$event && closePhoneModal()"
    >
      <!-- 当前脱敏号以服务端本人资料为准，避免客户端写死 -->
      <view class="modal-tip">当前手机号：{{ maskedPhone || '未绑定' }}</view>
      <input type="text" class="modal-input" v-model="phone" placeholder="请输入新手机号" maxlength="11" />
      <input type="text" class="modal-input" v-model="oldCode" placeholder="请输入原手机号验证码" maxlength="6" />
      <input type="text" class="modal-input" v-model="newCode" placeholder="请输入新手机号验证码" maxlength="6" />
      <view class="code-btn" @click="sendChangeCode" :class="{ disabled: codeCount > 0 || sendingCode }">
        {{ codeCount > 0 ? `${codeCount}s` : (sendingCode ? '发送中…' : '获取验证码') }}
      </view>
      <view class="modal-hint">验证码会同时发到当前手机号和新手机号。换号成功后需重新登录。</view>

      <template #footer>
        <button class="modal-btn cancel" @click="closePhoneModal">取消</button>
        <button class="modal-btn confirm" @click="confirmPhone">确定</button>
      </template>
    </CenterModal>

    <CenterModal
      :model-value="showChangePwd"
      title="修改密码"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="showChangePwd = $event"
    >
      <!-- H5 用原生 password 类型；App 的 uni input 没有 password 类型，改 password 属性 -->
      <input v-if="!isApp" type="password" class="modal-input" v-model="oldPwd" placeholder="请输入旧密码" />
      <input v-else :password="true" class="modal-input" v-model="oldPwd" placeholder="请输入旧密码" />
      <input v-if="!isApp" type="password" class="modal-input" v-model="newPwd" placeholder="请输入新密码（6-32位）" />
      <input v-else :password="true" class="modal-input" v-model="newPwd" placeholder="请输入新密码（6-32位）" />
      <input v-if="!isApp" type="password" class="modal-input" v-model="confirmPwd" placeholder="请再次输入新密码" />
      <input v-else :password="true" class="modal-input" v-model="confirmPwd" placeholder="请再次输入新密码" />

      <template #footer>
        <button class="modal-btn cancel" @click="showChangePwd = false">取消</button>
        <button class="modal-btn confirm" @click="changePassword">确定</button>
      </template>
    </CenterModal>

    <CenterModal
      :model-value="showPrivacyMode"
      title="隐私模式"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="showPrivacyMode = $event"
    >
      <view v-if="privacyStep === 'password'" class="privacy-password">
        <text class="privacy-password-tip">首次使用需先设置解锁密码（6-32 位），设置后才能开启隐私模式</text>
        <input
          v-if="!isApp"
          type="password"
          class="modal-input"
          v-model="privacyPwd"
          placeholder="设置密码（6-32位）"
          maxlength="32"
        />
        <input
          v-else
          :password="true"
          class="modal-input"
          v-model="privacyPwd"
          placeholder="设置密码（6-32位）"
          maxlength="32"
        />
        <input
          v-if="!isApp"
          type="password"
          class="modal-input"
          v-model="privacyPwdConfirm"
          placeholder="再次输入密码"
          maxlength="32"
        />
        <input
          v-else
          :password="true"
          class="modal-input"
          v-model="privacyPwdConfirm"
          placeholder="再次输入密码"
          maxlength="32"
        />
        <text v-if="privacyPwdError" class="privacy-password-error">{{ privacyPwdError }}</text>
      </view>

      <view v-else class="privacy-options">
        <view
          v-for="mode in privacyModes"
          :key="mode.value"
          class="privacy-option"
          :class="{ active: privacyMode === mode.value }"
          @click="privacyMode = mode.value"
        >
          <view class="privacy-option-icon">
            <AppIcon :name="mode.icon" :size="20" />
          </view>
          <text class="privacy-option-name">{{ mode.name }}</text>
          <text v-if="mode.soon" class="privacy-option-tag">待开放</text>
          <AppIcon v-if="privacyMode === mode.value" class="privacy-option-check" name="check" :size="18" />
        </view>
        <view v-if="privacyLock.enabled" class="privacy-disable" @click="closeSafeLock">关闭安全锁模式</view>
      </view>

      <template #footer>
        <button class="modal-btn cancel" @click="showPrivacyMode = false">取消</button>
        <button v-if="privacyStep === 'password'" class="modal-btn confirm" @click="savePrivacyPassword">保存</button>
        <button v-else class="modal-btn confirm" @click="confirmPrivacyMode">确定</button>
      </template>
    </CenterModal>

    <CenterModal
      :model-value="showNotification"
      title="消息通知"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="showNotification = $event"
    >
      <ToggleRow
        v-for="item in notificationItems"
        :key="item.key"
        class="setting-item"
        :name="item.label"
        :model-value="notifications[item.key]"
        @update:model-value="notifications[item.key] = $event"
      />

      <template #footer>
        <button class="modal-btn cancel" @click="showNotification = false">取消</button>
        <button class="modal-btn confirm" @click="saveNotification">保存</button>
      </template>
    </CenterModal>

    <CenterModal
      :model-value="showCallPrice"
      title="通话单价设置"
      :teleport="false"
      @update:model-value="showCallPrice = $event"
    >
      <view class="price-card">
        <view class="price-card-label">{{ callPriceType === 'voice' ? '语音' : '视频' }}通话每分钟费用</view>
        <view class="price-card-row">
          <AppIcon class="price-card-coin" name="coins" :size="22" />
          <!-- H5 保留 number input；App 用 digit 才能输入小数（通话单价可能带小数） -->
          <input v-if="!isApp" type="number" class="price-card-input" v-model.number="callPriceValue" min="0" max="999" placeholder="0" />
          <input v-else type="digit" class="price-card-input" v-model.number="callPriceValue" placeholder="0" />
          <text class="price-card-unit">金币</text>
        </view>
      </view>

      <view class="call-toggle-row">
        <view class="call-toggle-info">
          <AppIcon class="call-toggle-icon" :name="callPriceType === 'voice' ? 'mic' : 'video'" :size="20" />
          <text class="call-toggle-text">{{ callPriceType === 'voice' ? '语音' : '视频' }}收费</text>
        </view>
        <!-- H5 自定义滑块（用 .on 类驱动状态）；App 端原生 checkbox 在 webview 里可能不可交互，改 uni switch -->
        <view v-if="!isApp" class="call-toggle" :class="{ on: callPriceEnabled }" role="switch" @click="callPriceEnabled = !callPriceEnabled">
          <text class="call-toggle-slider"></text>
        </view>
        <switch v-else class="call-switch" :checked="callPriceEnabled" color="#667eea" @change="onCallPriceSwitch" />
      </view>

      <template #footer>
        <button class="modal-btn cancel" @click="showCallPrice = false">取消</button>
        <button class="modal-btn confirm" @click="saveCallPrice">保存</button>
      </template>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from '@/common/route'
import { useUserStore } from '../store/user-info'
import authService from '../services/authService'
import mobileChangeService from '../services/mobileChangeService'
import { STORAGE_KEYS } from '../common/constants'
import userPrefService from '../services/userPrefService'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import ListCard from '../components/ui/ListCard.vue'
import ListRow from '../components/ui/ListRow.vue'
import ToggleRow from '../components/ui/ToggleRow.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'
import { privacyLock, setPrivacyPassword, enableSafeLock, disableSafeLock } from '../composables/usePrivacyLock'
import { toast } from '../composables/useToast'
import { confirm } from '../composables/useConfirm'
import { isApp } from '../common/platform'
import { useTheme } from '../composables/useTheme'

// 本机存储读写：App 端 localStorage 不一定可用，统一 uni 存储优先、localStorage 兜底；
// 写失败只保留内存态，读失败返回 null，避免设置页因存储异常白屏
const readStorage = (key) => {
  try {
    if (typeof uni !== 'undefined' && typeof uni.getStorageSync === 'function') {
      const value = uni.getStorageSync(key)
      if (value !== '' && value !== null && value !== undefined) return value
    }
  } catch (e) { /* uni 存储不可用时回落到 localStorage */ }
  try {
    return localStorage.getItem(key)
  } catch (e) {
    return null
  }
}

const writeStorage = (key, value) => {
  try {
    if (typeof uni !== 'undefined' && typeof uni.setStorageSync === 'function') {
      uni.setStorageSync(key, value)
      return
    }
  } catch (e) { /* uni 存储不可用时回落到 localStorage */ }
  try {
    localStorage.setItem(key, value)
  } catch (e) { /* 存储不可用时只保留内存态 */ }
}

const removeStorage = (key) => {
  try {
    if (typeof uni !== 'undefined' && typeof uni.removeStorageSync === 'function') {
      uni.removeStorageSync(key)
      return
    }
  } catch (e) { /* uni 存储不可用时回落到 localStorage */ }
  try {
    localStorage.removeItem(key)
  } catch (e) { /* 忽略 */ }
}

// 深色模式统一交给全局 useTheme（启动时已挂载 .dark 类，全站共享同一份状态）
const { darkMode, toggleDarkMode, initTheme } = useTheme()

const router = useRouter()
const userStore = useUserStore()

// 手机号以服务端本人资料为准（脱敏），不再写死展示值。
// 优先取 maskedPhone（服务端脱敏字段），兼容历史返回的 mobile（本人资料里同样是脱敏值）。
const maskedPhone = ref('')
const loadMaskedPhone = async () => {
  try {
    const res = await authService.getUserInfo()
    const data = res && res.data
    const value = data && (data.maskedPhone || data.mobile)
    if (value) maskedPhone.value = value
  } catch (e) { /* 失败时显示未绑定 */ }
}

// 实名状态与总开关以服务端为准；关闭后隐藏「实名认证」入口
const realNameEnabled = ref(true)
const realNameStatus = ref(0)
const REAL_NAME_STATUS_TEXT = { 0: '未认证', 1: '审核中', 2: '已认证', 3: '未通过' }
const realNameStatusText = computed(() => REAL_NAME_STATUS_TEXT[realNameStatus.value] || '未认证')
const loadRealNameStatus = async () => {
  try {
    const res = await authService.getRealNameStatus()
    const data = (res && res.data) || {}
    realNameStatus.value = Number(data.status) || 0
    realNameEnabled.value = data.enabled !== false
  } catch (e) { /* 失败时保持默认展示 */ }
}

const callSettings = ref({
  voice: false,
  video: false,
  voicePrice: 30,
  videoPrice: 60
})
const showCallPrice = ref(false)
const callPriceType = ref('voice')
const callPriceValue = ref(30)
const callPriceEnabled = ref(true)
// uni switch 的 change 回传 e.detail.value，同步回原 ref；H5 仍由 checkbox 的 v-model 负责
const onCallPriceSwitch = (e) => {
  callPriceEnabled.value = !!e.detail.value
}
const showPhone = ref(false)
const showChangePwd = ref(false)
const showPrivacyMode = ref(false)
// 隐私模式三选项：目前仅「安全锁模式」可用，其余两项占位
const privacyStep = ref('password')
const privacyMode = ref('browser')
const privacyPwd = ref('')
const privacyPwdConfirm = ref('')
const privacyPwdError = ref('')
const privacyModes = [
  { value: 'browser', name: '浏览器模式', icon: 'globe', soon: true },
  { value: 'calculator', name: '计算器模式', icon: 'monitor', soon: true },
  { value: 'safelock', name: '安全锁模式', icon: 'shield' }
]

// 打开隐私模式弹窗：未设置密码先走「设置密码」，已设置则直接选模式
const openPrivacyModal = () => {
  // 目前仅安全锁可用，默认选中它；已开启时也保持选中
  privacyMode.value = 'safelock'
  privacyStep.value = privacyLock.hasPassword ? 'options' : 'password'
  privacyPwd.value = ''
  privacyPwdConfirm.value = ''
  privacyPwdError.value = ''
  showPrivacyMode.value = true
}

const savePrivacyPassword = async () => {
  privacyPwdError.value = ''
  if (privacyPwd.value.length < 6 || privacyPwd.value.length > 32) {
    privacyPwdError.value = '密码需为 6-32 位'
    return
  }
  if (privacyPwd.value !== privacyPwdConfirm.value) {
    privacyPwdError.value = '两次输入的密码不一致'
    return
  }
  try {
    await setPrivacyPassword(privacyPwd.value)
    privacyPwd.value = ''
    privacyPwdConfirm.value = ''
    privacyStep.value = 'options'
    toast.success('密码设置成功，请选择隐私模式')
  } catch (e) {
    privacyPwdError.value = e.message || '设置失败，请重试'
  }
}

const confirmPrivacyMode = () => {
  if (privacyMode.value !== 'safelock') {
    toast.info('该模式暂未开放')
    return
  }
  if (!privacyLock.hasPassword) {
    privacyStep.value = 'password'
    return
  }
  enableSafeLock()
  showPrivacyMode.value = false
  toast.success('安全锁模式已开启')
}

const closeSafeLock = () => {
  disableSafeLock()
  showPrivacyMode.value = false
  toast.success('安全锁模式已关闭')
}
const showNotification = ref(false)

const phone = ref('')
// 换号需要两个验证码：旧号一个、新号一个（后端两个独立短信场景，不能互相替代）
const oldCode = ref('')
const newCode = ref('')
const codeCount = ref(0)
const sendingCode = ref(false)
let codeTimer = null

const oldPwd = ref('')
const newPwd = ref('')
const confirmPwd = ref('')

const notifications = ref({
  message: true,
  like: true,
  comment: true,
  follow: true,
  system: true,
  order: true,
  gift: true,
  activity: true,
  reserve: true
})

// 通知开关清单改为配置驱动，弹层只渲染一份 ToggleRow
const notificationItems = [
  { key: 'message', label: '私信消息' },
  { key: 'like', label: '点赞通知' },
  { key: 'comment', label: '评论通知' },
  { key: 'follow', label: '关注通知' },
  { key: 'system', label: '系统通知' },
  { key: 'order', label: '订单通知' },
  { key: 'gift', label: '礼物通知' },
  { key: 'activity', label: '活动通知' },
  { key: 'reserve', label: '预约通知' }
]

const saveNotification = async () => {
  // 本地离线兜底 + 服务端偏好（跨设备生效）；通知开关后续由推送/通知中心消费
  writeStorage('notifications', JSON.stringify(notifications.value))
  try {
    await userPrefService.save({ notifications: { ...notifications.value } })
  } catch (error) {
    console.error('保存通知设置失败:', error)
    toast.error('保存到服务端失败，已先保存在本机')
    showNotification.value = false
    return
  }
  toast.success('消息通知设置已保存')
  showNotification.value = false
}

const changePassword = async () => {
  if (!oldPwd.value) {
    toast.error('请输入旧密码')
    return
  }
  if (!newPwd.value || newPwd.value.length < 6) {
    toast.error('新密码至少6位')
    return
  }
  if (newPwd.value !== confirmPwd.value) {
    toast.error('两次输入的密码不一致')
    return
  }

  try {
    await authService.changePassword(oldPwd.value, newPwd.value)
  } catch (e) {
    toast.error(e?.message || '密码修改失败')
    return
  }

  toast.success('密码修改成功，请重新登录')
  showChangePwd.value = false
  oldPwd.value = ''
  newPwd.value = ''
  confirmPwd.value = ''

  // 服务端已吊销该账号全部会话（含 refresh），本地清态后回登录页
  try { await userStore.logout() } catch (e) { /* 已全端下线，登出请求失败不阻塞 */ }
  router.replace('/login')
}

onMounted(() => {
  loadMaskedPhone()
  loadRealNameStatus()
  // 全局主题已在启动时初始化，这里幂等补齐（如 App 端 WebView 重挂载场景）
  initTheme()

  const savedNotifications = readStorage('notifications')
  if (savedNotifications) {
    try {
      notifications.value = JSON.parse(savedNotifications)
    } catch (e) { /* 本机值损坏时沿用默认值 */ }
  }

  // 服务端偏好优先（跨设备）：通知开关以服务端为准，本地值仅作离线兜底
  userPrefService.get().then((res) => {
    const prefs = (res && res.data && res.data.data) || {}
    if (prefs.notifications && typeof prefs.notifications === 'object') {
      Object.assign(notifications.value, prefs.notifications)
    }
  }).catch(() => { /* 离线时沿用本机值 */ })
  
  const savedCallSettings = readStorage('callSettings')
  if (savedCallSettings) {
    try {
      callSettings.value = JSON.parse(savedCallSettings)
    } catch (e) { /* 本机值损坏时沿用默认值 */ }
  }
})

watch(callSettings, (val) => {
  writeStorage('callSettings', JSON.stringify(val))
}, { deep: true })

const goEditProfile = () => {
  router.push('/edit-profile')
}

const goVipCenter = () => {
  router.push('/vip-center')
}

const goRealName = () => {
  router.push('/real-name')
}

const goAboutUs = () => {
  router.push('/about-us')
}

const cacheSize = ref('128.5 MB')

const clearCache = () => {
  try {
    ;['searchHistory', 'notification_list', 'preferred_message_state'].forEach(k => removeStorage(k))
    cacheSize.value = '0 MB'
    toast.success('缓存已清理')
  } catch (e) {
    toast.error('清理失败')
  }
}

const goFeedback = () => {  router.push('/feedback')
}

// ===== 换绑手机号（P1-8）：一次请求同时给当前号/新号发码 =====
const stopCountdown = () => {
  if (codeTimer) {
    clearInterval(codeTimer)
    codeTimer = null
  }
  codeCount.value = 0
}

const startCountdown = () => {
  stopCountdown()
  codeCount.value = 60
  codeTimer = setInterval(() => {
    codeCount.value--
    if (codeCount.value <= 0) stopCountdown()
  }, 1000)
}

const closePhoneModal = () => {
  showPhone.value = false
  phone.value = ''
  oldCode.value = ''
  newCode.value = ''
  sendingCode.value = false
  stopCountdown()
}

const openChangePhone = () => {
  phone.value = ''
  oldCode.value = ''
  newCode.value = ''
  sendingCode.value = false
  stopCountdown()
  showPhone.value = true
  loadMaskedPhone()
}

const sendChangeCode = async () => {
  if (codeCount.value > 0 || sendingCode.value) return
  const nextPhone = String(phone.value || '').trim()
  if (!/^1[3-9]\d{9}$/.test(nextPhone)) {
    toast.error('请输入正确的新手机号')
    return
  }
  // 新旧号相同 / 已被占用由后端统一判定（脱敏展示值无法与明文比较）
  sendingCode.value = true
  try {
    const res = await mobileChangeService.sendCode({ newPhone: nextPhone })
    // 测试/演示环境后端会把两个验证码一起回传，这里直接回填，省去人工输入
    const devCodes = (res && res.data && res.data.devCodes) || {}
    if (devCodes.oldCode) oldCode.value = devCodes.oldCode
    if (devCodes.newCode) newCode.value = devCodes.newCode
    toast.success('验证码已发送，请查收新旧手机号')
    startCountdown()
  } catch (e) {
    toast.error(e?.message || '验证码发送失败')
  } finally {
    sendingCode.value = false
  }
}

const confirmPhone = async () => {
  const nextPhone = String(phone.value || '').trim()
  if (!/^1[3-9]\d{9}$/.test(nextPhone)) {
    toast.error('请输入正确的新手机号')
    return
  }
  if (!oldCode.value || !newCode.value) {
    toast.error('请填写原手机号和新手机号的验证码')
    return
  }
  try {
    await mobileChangeService.changeMobile({
      newPhone: nextPhone,
      oldCode: oldCode.value,
      newCode: newCode.value
    })
  } catch (e) {
    toast.error(e?.message || '手机号更换失败')
    return
  }

  toast.success('手机号更换成功，请重新登录')
  closePhoneModal()

  // 服务端已吊销该账号全部会话（access + refresh），本地清态后回登录页
  try { await userStore.logout() } catch (e) { /* 已全端下线，登出请求失败不阻塞 */ }
  removeStorage(STORAGE_KEYS.TOKEN)
  removeStorage(STORAGE_KEYS.PINIA_STATE)
  router.replace('/login')
}

// 页面卸载时停掉倒计时，避免定时器在组件销毁后继续跑
onUnmounted(stopCountdown)


const saveCallPrice = () => {
  if (callPriceType.value === 'voice') {
    callSettings.value.voicePrice = callPriceValue.value
    callSettings.value.voice = callPriceEnabled.value
  } else {
    callSettings.value.videoPrice = callPriceValue.value
    callSettings.value.video = callPriceEnabled.value
  }
  showCallPrice.value = false
}

watch(showCallPrice, (val) => {
  if (val) {
    const settings = callSettings.value
    if (callPriceType.value === 'voice') {
      callPriceValue.value = settings.voicePrice
      callPriceEnabled.value = settings.voice
    } else {
      callPriceValue.value = settings.videoPrice
      callPriceEnabled.value = settings.video
    }
  }
})

const performLogout = () => {
  userStore.logout()
  removeStorage(STORAGE_KEYS.TOKEN)
  removeStorage(STORAGE_KEYS.PINIA_STATE)
  router.push('/login')
}

const handleLogout = async () => {
  const ok = await confirm({
    title: '退出登录',
    content: '确定要退出登录吗？',
    confirmText: '退出登录',
    danger: true
  })
  if (ok) performLogout()
}
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

/* 分组标题由 ListCard 负责，这里只保留组内行需要的补充样式 */
/* 设置页菜单行高度统一为 50px：纵向内边距按 36px 图标居中收紧 */
.menu-item {
  height: 50px;
  padding-top: 7px;
  padding-bottom: 7px;
}

.menu-status {
  font-size: var(--font-base);
  color: var(--text-muted);
}

/* 「深色模式」行内联开关：与 ToggleRow 的开关同一套尺寸 */
.switch {
  position: relative;
  width: 48px;
  height: 28px;
  flex: none;
  touch-action: manipulation;
  border-radius: var(--radius-pill);
  background-color: var(--border-strong);
  position: relative;
  cursor: pointer;
  transition: background var(--duration-base) var(--ease-standard);
}

/* 行内开关没有整行点击兜底，用透明层把热区从 48×28 扩到 48×44 */
.switch::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: -8px;
  bottom: -8px;
}

.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--surface, #fff);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
  transition: transform var(--duration-base) var(--ease-standard);
}

.switch.active {
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.switch.active::after {
  transform: translateX(20px);
}

.logout-section {
  padding: var(--space-lg) var(--space-md) 0;
}

.logout-btn {
  width: 100%;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，只缩高度与字号 */
  height: calc(46px * var(--ui-scale));
  padding-top: 6px;
  background: var(--gradient-danger);
  color: #fff;
  font-size: calc(var(--font-lg) * var(--ui-scale));
  font-weight: 600;
  border: none;
  border-radius: var(--radius-pill);
  cursor: pointer;
  box-shadow: var(--shadow-danger-btn, var(--shadow-sm));
  transition: transform var(--duration-fast) var(--ease-standard);
}

.logout-btn:active {
  transform: scale(0.97);
}

/* 弹层容器/标题/底部由 CenterModal 提供（overlay-class="modal" 保留旧类名），
   这里只留业务控件样式 */

/* 通话单价弹层容器同样交给 CenterModal，这里只留内容样式 */
.price-card {
  background: var(--bg-primary-soft, #f8f9ff);
  border: 2px solid var(--color-primary-soft-border, #e8eaff);
  border-radius: 14px;
  padding: 16px 20px;
  margin-bottom: 12px;
  text-align: center;
  height: 80px;
}

.price-card-label {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.price-card-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding-top: 0;
  margin-top: 10px;
  margin-bottom: 10px;
}

.price-card-coin {
  display: inline-flex;
}

.price-card-input {
  width: 80px;
  padding: 2px 0;
  font-size: 22px;
  font-weight: bold;
  border: none;
  background: transparent;
  outline: none;
  text-align: center;
  color: var(--text-primary);
}

.price-card-input:focus {
  color: var(--color-primary);
}

.price-card-unit {
  font-size: 14px;
  color: var(--text-muted);
  font-weight: 500;
}

.call-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  background: var(--surface-sunken, #f8f9fa);
  border-radius: 14px;
  height: 44px;
}

.call-toggle-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.call-toggle-icon {
  display: inline-flex;
}

.call-toggle-text {
  font-size: var(--font-base);
  color: var(--text-primary);
  font-weight: 500;
}

.call-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  width: 48px;
  height: 28px;
  cursor: pointer;
  touch-action: manipulation;
}

/* 收费开关热区扩到 48×44（视觉滑块保持 28px 高） */
.call-toggle::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: -8px;
  bottom: -8px;
}

/* App 端 switch 与右侧自定义开关占位一致，去掉默认外边距 */
.call-switch {
  margin: 0;
}

.call-toggle-slider {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: #ddd;
  border-radius: 28px;
  transition: all 0.3s;
}

.call-toggle-slider::before {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 22px;
  height: 22px;
  background: var(--surface, #fff);
  border-radius: 50%;
  transition: all 0.3s;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
}

.call-toggle.on .call-toggle-slider {
  background: var(--gradient-primary);
}

.call-toggle.on .call-toggle-slider::before {
  transform: translateX(20px);
}

/* 底部按钮复用 .modal-btn 系列，与其它两个弹层视觉一致 */

/* P1-8：换号弹窗里的当前脱敏号 / 双验证码说明 */
.modal-tip {
  padding: 0 0 var(--space-xs);
  font-size: var(--font-sm);
  color: var(--text-secondary);
}

.modal-hint {
  margin-top: var(--space-xs);
  font-size: var(--font-xs);
  line-height: 1.5;
  color: var(--text-muted);
}

.modal-input {
  width: 100%;
  height: 44px;
  padding: 0 var(--space-md);
  font-size: var(--font-lg);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-xs);
  box-sizing: border-box;
}

.code-btn {
  width: 100%;
  height: 42px;
  line-height: 42px;
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  font-size: var(--font-base);
  font-weight: 600;
  text-align: center;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.code-btn.disabled {
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-hint);
  cursor: not-allowed;
}

.modal-btn {
  flex: 1;
  height: 44px;
  /* uni-button 默认 line-height 约 2.56em + 左右 padding，固定高度下文字会被顶到上沿 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  font-size: var(--font-lg);
  border: none;
  border-radius: var(--radius-md);
  background: none;
  cursor: pointer;
}

.modal-btn.cancel {
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
}

.modal-btn.confirm {
  color: #fff;
  font-weight: 600;
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

/* 通知弹层里的开关行由 ToggleRow 渲染，这里不再重复定义行样式 */

.dark .switch {
  background-color: #444;
}

.dark .logout-btn {
  background: linear-gradient(135deg, #ff6b6b, #c0392b);
}

.dark .modal-content {
  background-color: #1e1e1e;
}

.dark .modal-title {
  color: #e0e0e0;
  border-bottom-color: #2a2a2a;
}

.dark .modal-body {
  background-color: #1e1e1e;
}

.dark .setting-item {
  border-bottom-color: #2a2a2a;
}

.dark .setting-text {
  color: #e0e0e0;
}

.dark .modal-input {
  background-color: #2a2a2a;
  border-color: #3a3a3a;
  color: #e0e0e0;
}

.dark .modal-tip,
.dark .modal-hint {
  color: var(--text-muted, #888888);
}

.dark .modal-input::placeholder {
  color: var(--text-secondary);
}

.dark .modal-footer {
  border-top-color: #2a2a2a;
}

.dark .modal-btn {
  color: #e0e0e0;
}

.dark .modal-btn.cancel {
  color: var(--text-muted, #888888);
  border-right-color: #2a2a2a;
}

.dark .modal-btn.confirm {
  color: var(--color-primary);
}

.dark .code-btn {
  background: linear-gradient(135deg, #4a4a8a, #5a3a8a);
}

.dark .call-modal-content {
  background-color: #1e1e1e;
}

.dark .price-card {
  background: linear-gradient(135deg, #2a2a3e, #252535);
  border-color: #3a3a5a;
}

.dark .price-card-label {
  color: #aaa;
}

.dark .price-card-input {
  color: #e0e0e0;
}

.dark .price-card-input:focus {
  color: var(--color-primary);
}

.dark .price-card-unit {
  color: var(--text-muted, #888888);
}

.dark .call-toggle-row {
  background: #2a2a2a;
}

.dark .call-toggle-text {
  color: #e0e0e0;
}

.dark .call-btn-cancel {
  background: #333;
  color: #aaa;
}

.dark .call-btn-cancel:active {
  background: #444;
}

/* 隐私模式选项 */
.privacy-options {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.privacy-password {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.privacy-password-tip {
  font-size: var(--font-sm);
  color: var(--text-secondary);
  line-height: 1.5;
}

.privacy-password-error {
  font-size: var(--font-sm);
  color: var(--color-danger);
}

.privacy-option {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm) var(--space-md);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface, #fff);
  cursor: pointer;
}

.privacy-option.active {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
}

.privacy-option-icon {
  display: flex;
  flex: none;
  color: var(--color-primary);
}

.privacy-option-name {
  flex: 1;
  min-width: 0;
  font-size: var(--font-base);
  color: var(--text-primary);
}

.privacy-option-check {
  flex: none;
  color: var(--color-primary);
}

.privacy-option-tag {
  flex: none;
  padding: 2px 6px;
  border-radius: var(--radius-pill);
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
  font-size: var(--font-xs);
}

.privacy-disable {
  margin-top: var(--space-xs);
  padding: var(--space-xs);
  text-align: center;
  font-size: var(--font-sm);
  color: var(--color-danger);
  cursor: pointer;
}

.dark .privacy-option {
  background: #2a2a2a;
  border-color: #3a3a3a;
}

.dark .privacy-option.active {
  border-color: var(--color-primary);
  background: rgba(102, 126, 234, 0.16);
}

.dark .privacy-option-name {
  color: #e0e0e0;
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>
