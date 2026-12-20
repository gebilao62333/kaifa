<template>
  <PageLayout>
    <template #nav>
      <NavBar title="编辑资料">
        <template #right>
          <text class="save-btn" role="button" data-testid="profile-save" @click="saveProfile">保存</text>
        </template>
      </NavBar>
    </template>

    <view class="content">
      <view class="profile-completeness">
        <view class="completeness-header">
          <text class="completeness-title">资料完善度</text>
          <text class="completeness-percent">{{ completeness }}%</text>
        </view>
        <view class="completeness-bar">
          <view class="completeness-fill" :style="{ width: completeness + '%' }"></view>
        </view>
        <view class="completeness-tip">完善资料让更多人认识你</view>
      </view>

      <view class="section-title">基本信息</view>
      <view class="form-section">
        <view class="basic-header">
          <view class="form-item nickname-item">
            <text class="label">昵称</text>
            <input type="text" class="input" v-model="form.nickname" placeholder="请输入昵称" maxlength="20" @input="form.nickname = form.nickname.slice(0, 20)" />
            <text class="char-count">{{ form.nickname.length }}/20</text>
          </view>
          <view class="avatar-section">
            <view class="avatar-mask" role="button" @click="selectAvatar">
              <AppIcon class="upload-icon" name="camera" :size="24" />
              <text class="upload-text">更换头像</text>
            </view>
            <view class="avatar-vip" v-if="form.isVip">VIP</view>
          </view>
        </view>

        <view class="form-item gender-item">
          <text class="label">性别</text>
          <view class="gender-options">
            <view class="gender-option" :class="{ active: form.gender === 'male' }" @click="form.gender = 'male'">
              <AppIcon name="mars" :size="24" style="color:#3b82f6" />
              <text class="gender-text">男</text>
            </view>
            <view class="gender-option" :class="{ active: form.gender === 'female' }" @click="form.gender = 'female'">
              <AppIcon name="venus" :size="24" style="color:#ec4899" />
              <text class="gender-text">女</text>
            </view>
            <view class="gender-option" :class="{ active: form.gender === 'secret' }" @click="form.gender = 'secret'">
              <AppIcon name="eye-off" :size="24" style="color:#999" />
              <text class="gender-text">保密</text>
            </view>
          </view>
        </view>

        <view class="form-row">
          <view class="form-item row-item">
            <text class="label">生日</text>
            <!-- H5/App 统一用自绘居中选择器：空值显示占位提示，选中后按 YYYY-MM-DD 展示 -->
            <view class="input date-value" :class="{ placeholder: !form.birthday }" @click="openDatePicker">{{ form.birthday || '请选择生日' }}</view>
          </view>

          <view class="form-item row-item">
            <text class="label">身高</text>
            <view class="input-with-unit">
              <input type="number" class="input" v-model="form.height" placeholder="170" min="30" max="280" />
              <text class="unit">cm</text>
            </view>
          </view>

          <view class="form-item row-item">
            <text class="label">体重</text>
            <view class="input-with-unit">
              <input type="number" class="input" v-model="form.weight" placeholder="60" min="20" max="300" />
              <text class="unit">kg</text>
            </view>
          </view>

          <view class="form-item row-item">
            <text class="label">年龄</text>
            <view class="input-with-unit">
              <input type="number" class="input" v-model="form.age" placeholder="25" min="1" max="120" />
              <text class="unit">岁</text>
            </view>
          </view>

          <view class="form-item row-item">
            <text class="label">职业</text>
            <input type="text" class="input" v-model="form.profession" placeholder="请输入职业" maxlength="30" />
          </view>
        </view>

        <view class="form-item">
          <text class="label">所在地区</text>
          <view class="region-display" @click="openRegionPicker">
            {{ form.region || '请选择地区' }}
            <text class="arrow">›</text>
          </view>
        </view>
      </view>

      <view class="section-title">个人介绍</view>
      <view class="form-section">
        <view class="form-item">
          <text class="label">个性签名</text>
          <textarea class="textarea" v-model="form.signature" placeholder="介绍一下自己" maxlength="200"></textarea>
          <text class="char-count">{{ form.signature.length }}/200</text>
        </view>

        <view class="form-item">
          <text class="label">兴趣爱好</text>
          <view class="hobby-tags">
            <text class="hobby-tag" v-for="hobby in hobbyOptions" :key="hobby" :class="{ active: form.hobbies.includes(hobby) }" @click="toggleHobby(hobby)">
              {{ hobby }}
            </text>
            <text class="hobby-tag add" @click="openAddTag('hobby')">+ 添加</text>
          </view>
        </view>

        <view class="form-item">
          <text class="label">交友口号</text>
          <view class="slogan-tags">
            <text class="slogan-tag" v-for="slogan in sloganOptions" :key="slogan" :class="{ active: form.slogans.includes(slogan) }" @click="toggleSlogan(slogan)">
              {{ slogan }}
            </text>
            <text class="slogan-tag add" @click="openAddTag('slogan')">+ 添加</text>
          </view>
        </view>

        <view class="form-item">
          <text class="label">擅长游戏</text>
          <view class="game-tags">
            <text class="game-tag" v-for="game in gameOptions" :key="game.name" :class="{ active: form.games.includes(game.name) }" @click="toggleGame(game.name)">
              {{ game.name }}
            </text>
            <text class="game-tag add" @click="openAddTag('game')">+ 添加</text>
          </view>
        </view>
      </view>

      <view class="section-title">社交信息</view>
      <view class="form-section">
        <view class="form-item">
          <text class="label">微信号</text>
          <input type="text" class="input" v-model="form.wechat" placeholder="请输入微信号" maxlength="20" />
        </view>

        <view class="form-item">
          <text class="label">手机号</text>
          <view class="phone-display">
            <text class="phone-value">{{ form.phone || '未绑定' }}</text>
            <!-- 换绑统一在设置页完成（真实双验证码 + 全端会话吊销），这里不再保留本地假绑定弹窗 -->
            <text class="phone-btn" @click="goSettingsPhone">{{ form.phone ? '更换' : '绑定' }}</text>
          </view>
        </view>

        <view class="form-item">
          <text class="label">邮箱</text>
          <!-- H5 用原生 email 类型 + 失焦正则兜底（原生校验对部分边缘格式不拦）；App 无 email 类型，退化为文本输入 + 失焦正则校验 -->
          <input v-if="!isApp" type="email" class="input" v-model="form.email" placeholder="请输入邮箱" @blur="validateEmailFormat" />
          <input v-else type="text" class="input" v-model="form.email" placeholder="请输入邮箱，如 name@example.com" @blur="validateEmailFormat" />
        </view>
      </view>

      <view class="section-title">主页装扮</view>
      <view class="form-section">
        <view class="form-item">
          <text class="label">主页背景</text>
          <view class="bg-preview" :style="{ backgroundImage: `url(${form.bgImage})` }" @click="selectBg">
            <view class="bg-overlay">
              <AppIcon class="bg-icon" name="camera" :size="24" style="color:#fff" />
              <text class="bg-text">更换背景</text>
            </view>
          </view>
        </view>

        <view class="form-item">
          <text class="label">个人标签</text>
          <view class="tags-selector">
            <view class="tag-item" v-for="tag in tagOptions" :key="tag.id" :class="{ selected: form.tags.includes(tag.id) }" @click="toggleTag(tag.id)">
              {{ tag.name }}
            </view>
            <view class="tag-item add" @click="openAddTag('tag')">+ 添加</view>
          </view>
          <view class="tag-tip">选择标签展示你的特点</view>
        </view>
      </view>

      <view class="section-title" v-if="activeServices.length > 0">我的服务</view>
      <view class="form-section" v-if="activeServices.length > 0">
        <view class="services-list">
          <view class="service-item" v-for="service in activeServices" :key="service.id">
            <SafeImage mode="aspectFill" class="service-icon" :src="service.icon" :fallback="service.name || '服务'" lazy />
            <view class="service-info">
              <view class="service-name">{{ service.name }}</view>
              <view class="service-meta">
                <text class="service-game" v-if="service.game">{{ service.game }}</text>
                <text class="service-price" v-if="service.price">{{ service.price }} 金币/小时</text>
              </view>
              <view class="service-expire">有效期至 {{ service.expiredAt }}</view>
            </view>
            <text class="service-status active">已开通</text>
          </view>
        </view>
      </view>

      <view class="section-title">认证信息</view>
      <view class="form-section">
        <view class="form-item" v-if="form.realNameEnabled">
          <text class="label">实名认证</text>
          <view class="verify-status" :class="{ verified: form.realNameStatus === 2 }">
            <AppIcon class="verify-icon" :name="realNameIcon" :size="18" :style="{ color: realNameColor }" />
            <text class="verify-text">{{ realNameText }}</text>
            <text class="verify-btn" v-if="form.realNameStatus === 0 || form.realNameStatus === 3" @click="goRealName">{{ form.realNameStatus === 3 ? '重新认证' : '去认证' }}</text>
          </view>
        </view>

        <view class="form-item">
          <text class="label">VIP会员</text>
          <view class="vip-status" :class="{ active: form.isVip }">
            <AppIcon class="vip-icon" :name="form.isVip ? 'crown' : 'star'" :size="18" :style="{ color: form.isVip ? '#f59e0b' : '#999' }" />
            <text class="vip-text">{{ form.isVip ? 'VIP会员' : '开通VIP' }}</text>
            <text class="vip-btn" v-if="!form.isVip" @click="goVip">立即开通</text>
          </view>
        </view>
      </view>

      <view class="preview-section">
        <button class="preview-btn" @click="openPreview">
          <AppIcon name="eye" :size="16" />
          预览我的主页
        </button>
      </view>
    </view>

    <view class="region-picker" v-if="showRegionPicker">
      <view class="picker-mask" :class="{ 'picker-mask--visible': regionVisible }" @click="closeRegionPicker"></view>
      <view class="picker-content" :class="{ 'picker-content--visible': regionVisible }">
        <!-- iOS 安全区占位 -->
        <view class="picker-safe-top"></view>
        <view class="picker-header">
          <text class="picker-cancel" @click="closeRegionPicker">取消</text>
          <text class="picker-title">选择地区</text>
          <text class="picker-confirm" @click="confirmRegion">确定</text>
        </view>
        <view class="picker-body">
          <scroll-view class="picker-column" scroll-y :show-scrollbar="false">
            <view class="picker-item" :class="{ active: regionStep === 'province' && tempRegion.province === province.name }" v-for="province in regionData" :key="province.code" @click="selectProvince(province)">
              {{ province.name }}
            </view>
          </scroll-view>
          <scroll-view class="picker-column" scroll-y :show-scrollbar="false" v-if="regionStep === 'city' || regionStep === 'district'">
            <view class="picker-item" :class="{ active: tempRegion.city === city.name }" v-for="city in regionCities" :key="city.code" @click="selectCity(city)">
              {{ city.name }}
            </view>
          </scroll-view>
          <scroll-view class="picker-column" scroll-y :show-scrollbar="false" v-if="regionStep === 'district' || regionStep === 'detail'">
            <view class="picker-item" :class="{ active: tempRegion.district === district.name }" v-for="district in regionDistricts" :key="district.code" @click="selectDistrict(district)">
              {{ district.name }}
            </view>
          </scroll-view>
        </view>
        <!-- 第 4 级：选完区/县后手动补充详细地址（选填） -->
        <view class="picker-detail" v-if="regionStep === 'detail'">
          <input class="picker-detail-input" v-model="tempRegion.detail" maxlength="50" placeholder="请输入详细地址（选填），如街道、小区、门牌号" />
        </view>
        <!-- iOS 底部安全区 -->
        <view class="picker-safe-bottom"></view>
      </view>
    </view>

    <CenterModal
      :model-value="showDatePicker"
      :teleport="false"
      overlay-class="center-modal"
      box-class="center-modal-card"
      @update:model-value="!$event && closeDatePicker()"
    >
      <template #header>
        <view class="center-modal-header">
          <text class="center-modal-action" role="button" @click="closeDatePicker">取消</text>
          <text class="center-modal-title">选择生日</text>
          <text class="center-modal-action primary" role="button" @click="confirmDatePicker">确定</text>
        </view>
      </template>

      <picker-view class="date-picker-view" :value="datePickerIndexes" indicator-style="height: 44px;" @change="onDatePickerChange">
        <picker-view-column>
          <view class="date-picker-item" v-for="year in yearOptions" :key="year">{{ year }}年</view>
        </picker-view-column>
        <picker-view-column>
          <view class="date-picker-item" v-for="month in monthOptions" :key="month">{{ month }}月</view>
        </picker-view-column>
        <picker-view-column>
          <view class="date-picker-item" v-for="day in dayOptions" :key="day">{{ day }}日</view>
        </picker-view-column>
      </picker-view>
    </CenterModal>

    <!-- 爱好/游戏「+ 添加」共用的居中输入弹窗：确定后追加到候选列表并选中 -->
    <CenterModal
      :model-value="addTag.visible"
      :teleport="false"
      overlay-class="center-modal"
      box-class="center-modal-card"
      @update:model-value="!$event && closeAddTag()"
    >
      <template #header>
        <view class="center-modal-header">
          <text class="center-modal-action" role="button" @click="closeAddTag">取消</text>
          <text class="center-modal-title">{{ addTagTitle }}</text>
          <text class="center-modal-action primary" role="button" @click="confirmAddTag">确定</text>
        </view>
      </template>

      <view class="add-tag-body">
        <input class="add-tag-input" v-model="addTag.value" :placeholder="addTagPlaceholder" :maxlength="addTagMaxlength" @confirm="confirmAddTag" />
      </view>
    </CenterModal>

    <view class="modal preview-overlay" :class="{ closing: previewClosing }" v-if="showPreview" @click.self="closePreview">
      <view class="preview-modal" :class="{ closing: previewClosing }" role="dialog" aria-label="主页预览">
        <view class="preview-close" @click="closePreview" aria-label="关闭预览">
          <AppIcon name="x" :size="18" />
        </view>

        <view class="preview-scroll">
          <view class="preview-cover" :style="previewCoverStyle">
            <view class="preview-cover-shade"></view>
            <view class="preview-cover-badge">主页预览</view>
            <view class="preview-avatar-wrap">
              <!-- 渐变首字母兜底：头像加载中/失败时不会出现空白圆圈 -->
              <view class="preview-avatar-fallback">{{ previewInitial }}</view>
              <SafeImage mode="aspectFill" class="preview-avatar" :src="form.avatar" :fallback="form.nickname || '用户'" />
              <view class="preview-vip" v-if="form.isVip">VIP</view>
            </view>
          </view>

          <view class="preview-profile">
            <view class="preview-name-row">
              <text class="preview-name">{{ form.nickname || '未设置昵称' }}</text>
              <AppIcon v-if="form.isVerified" class="preview-verified" name="check-circle" :size="16" />
            </view>

            <view class="preview-stats">
              <view class="preview-stat" :class="{ divider: index > 0 }" v-for="(item, index) in previewStatItems" :key="item.key">
                <view class="stat-skeleton" v-if="statsLoading"></view>
                <text class="stat-num" v-else>{{ item.value }}</text>
                <text class="stat-label">{{ item.label }}</text>
              </view>
            </view>

            <view class="preview-tags" v-if="previewTags.length">
              <text class="preview-tag" v-for="tag in previewTags" :key="tag">#{{ tag }}</text>
            </view>

            <view class="preview-slogans" v-if="form.slogans.length">
              <text class="preview-slogan" v-for="slogan in form.slogans" :key="slogan">「{{ slogan }}」</text>
            </view>

            <text class="preview-signature"><text class="signature-tag">签名：</text>{{ form.signature || '这个人很神秘，什么都没留下' }}</text>
          </view>

          <view class="preview-meta" v-if="previewMeta.length">
            <view class="preview-meta-item" v-for="item in previewMeta" :key="item.key">
              <AppIcon :name="item.icon" :size="13" />
              <text>{{ item.text }}</text>
            </view>
          </view>

          <view class="preview-services" v-if="previewServices.length">
            <view class="preview-section-title">已开通服务</view>
            <view class="preview-service" v-for="service in previewServices" :key="service.id || service.name">
              <text class="preview-service-name">{{ service.name }}</text>
              <text class="preview-service-price">{{ service.price ? `${service.price} 金币/小时` : '已开通' }}</text>
            </view>
          </view>

          <view class="preview-footer">
            <text class="preview-tip">保存资料后，其他用户看到的即为此样式</text>
            <button class="preview-done" @click="closePreview">返回编辑</button>
          </view>
        </view>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'
import { toast } from '../composables/useToast'
import { uploadFile } from '../services/uploadService'
import { chooseImages } from '../services/mediaPicker'
import { isApp } from '../common/platform'
import { SLOGAN_TAGS, HOBBY_TAGS, GAME_TAGS } from '../common/constants'
import authService from '../services/authService'
import regionService from '../services/regionService'
import { openFilePicker } from '../utils/filePicker'
import storage from '../common/storage'

const router = useRouter()
const avatarUploading = ref(false)
const bgUploading = ref(false)
const saving = ref(false)
const profileLoaded = ref(false)

const form = reactive({
  avatar: '',
  nickname: '',
  gender: '',
  birthday: '',
  region: '',
  height: null,
  weight: null,
  age: null,
  profession: '',
  signature: '',
  hobbies: [],
  games: [],
  slogans: [],
  wechat: '',
  phone: '',
  email: '',
  bgImage: '',
  tags: [],
  realNameStatus: 0,
  realNameEnabled: true,
  isVip: false,
  services: []
})

// 实名状态与服务端 real_name_status 对齐：0 未认证 / 1 审核中 / 2 已认证 / 3 已驳回
const REAL_NAME_META = {
  0: { text: '未认证', icon: 'x-circle', color: '#ef4444' },
  1: { text: '审核中', icon: 'clock', color: '#f59e0b' },
  2: { text: '已认证', icon: 'check-circle', color: '#22c55e' },
  3: { text: '未通过', icon: 'x-circle', color: '#ef4444' }
}
const realNameMeta = computed(() => REAL_NAME_META[form.realNameStatus] || REAL_NAME_META[0])
const realNameText = computed(() => realNameMeta.value.text)
const realNameIcon = computed(() => realNameMeta.value.icon)
const realNameColor = computed(() => realNameMeta.value.color)

// 生日居中选择器：年/月/日三列滚轮，年份上限为今年（不能选未来）
const DATE_YEAR_START = 1900
const showDatePicker = ref(false)
const datePickerIndexes = ref([0, 0, 0])
const yearOptions = computed(() => {
  const currentYear = new Date().getFullYear()
  return Array.from({ length: currentYear - DATE_YEAR_START + 1 }, (_, i) => currentYear - i)
})
const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1)
const daysInMonth = (year, month) => new Date(year, month, 0).getDate()
const pickerYear = computed(() => yearOptions.value[datePickerIndexes.value[0]] || yearOptions.value[0])
const pickerMonth = computed(() => datePickerIndexes.value[1] + 1)
const dayOptions = computed(() =>
  Array.from({ length: daysInMonth(pickerYear.value, pickerMonth.value) }, (_, i) => i + 1)
)

const openDatePicker = () => {
  const now = new Date()
  let year = now.getFullYear()
  let month = now.getMonth() + 1
  let day = now.getDate()
  if (form.birthday) {
    const [y, m, d] = form.birthday.split('-').map(Number)
    if (y && m && d) {
      year = y
      month = m
      day = d
    }
  }
  const yearIndex = Math.max(0, yearOptions.value.indexOf(year))
  const dayIndex = Math.min(Math.max(day, 1) - 1, daysInMonth(year, month) - 1)
  datePickerIndexes.value = [yearIndex, month - 1, Math.max(0, dayIndex)]
  showDatePicker.value = true
}

const onDatePickerChange = (e) => {
  const [yearIndex, monthIndex, dayIndex] = e.detail.value
  const year = yearOptions.value[yearIndex] || yearOptions.value[0]
  const month = monthIndex + 1
  const maxDay = daysInMonth(year, month)
  // 月份/年份切换后日期可能超出当月天数，夹取到当月最后一天
  datePickerIndexes.value = [yearIndex, monthIndex, Math.min(dayIndex, maxDay - 1)]
}

const closeDatePicker = () => {
  showDatePicker.value = false
}

const confirmDatePicker = () => {
  const year = pickerYear.value
  const month = pickerMonth.value
  const day = Math.min(datePickerIndexes.value[2] + 1, daysInMonth(year, month))
  form.birthday = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  showDatePicker.value = false
}

// App 端 uni input 没有 email 类型（只会退化成普通文本键盘，没有邮箱键盘/原生校验），
// 邮箱格式只能靠这个正则兜住；空值视为未填写（邮箱非必填），H5 仍由原生 type="email" 负责
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const validateEmailFormat = () => {
  const value = String(form.email || '').trim()
  if (!value) return true
  if (EMAIL_RE.test(value)) return true
  toast.error('请输入正确的邮箱格式')
  return false
}

// P2-7：扩展资料字段（生日/身高/体重/职业/爱好/擅长游戏/价格/微信号/邮箱/背景图/标签）
// 存于服务端 xn_user_pref.data.profileExtra（无新表/迁移），随 /api/user/get 回填。
const toSafeString = (value) => (typeof value === 'string' ? value : (value === undefined || value === null ? '' : String(value)))

const toSafeNumber = (value) => {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

// 生日只接受合法的 YYYY-MM-DD（旧数据可能是数字或非法字符串，丢弃后展示占位提示）
const toSafeBirthday = (value) => {
  const str = toSafeString(value).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return ''
  const [year, month, day] = str.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  return valid ? str : ''
}

const toSafeStringArray = (value) => {
  if (!Array.isArray(value)) return []
  return value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
}

const toSafeTagIds = (value) => {
  if (!Array.isArray(value)) return []
  return value.map((item) => Number(item)).filter((id) => Number.isInteger(id) && id > 0)
}

// 回填扩展资料：数组/数字/空值统一兜底，服务端字段缺失或类型异常时不让页面崩
const applyProfileExtra = (raw) => {
  const extra = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  form.birthday = toSafeBirthday(extra.birthday)
  form.height = toSafeNumber(extra.height)
  form.weight = toSafeNumber(extra.weight)
  form.age = toSafeNumber(extra.age)
  form.profession = toSafeString(extra.profession)
  form.hobbies = toSafeStringArray(extra.hobbies)
  form.games = toSafeStringArray(extra.games)
  form.slogans = toSafeStringArray(extra.slogans)
  // 自定义爱好/游戏/口号回填后补进候选列表，刷新后仍能正常展示与取消选中
  form.hobbies.forEach((hobby) => {
    if (!hobbyOptions.value.includes(hobby)) hobbyOptions.value.push(hobby)
  })
  form.games.forEach((game) => {
    if (!gameOptions.value.some((item) => item.name === game)) gameOptions.value.push({ name: game })
  })
  form.slogans.forEach((slogan) => {
    if (!sloganOptions.value.includes(slogan)) sloganOptions.value.push(slogan)
  })
  form.wechat = toSafeString(extra.wechat)
  form.email = toSafeString(extra.email)
  form.bgImage = toSafeString(extra.bgImage)
  form.tags = toSafeTagIds(extra.tags)
}

// 提交时只回传 12 个白名单字段；空值用 '' / null / [] 表达，便于用户清空已有内容
const buildProfileExtra = () => ({
  birthday: form.birthday || '',
  height: form.height === '' ? null : toSafeNumber(form.height),
  weight: form.weight === '' ? null : toSafeNumber(form.weight),
  age: form.age === '' ? null : toSafeNumber(form.age),
  profession: form.profession || '',
  hobbies: toSafeStringArray(form.hobbies),
  games: toSafeStringArray(form.games),
  slogans: toSafeStringArray(form.slogans),
  wechat: form.wechat || '',
  email: form.email || '',
  bgImage: form.bgImage || '',
  tags: toSafeTagIds(form.tags)
})

// 进入页面先回填服务端已有资料：避免「只改昵称保存」时把头像/城市/签名以空串覆盖。
// 基础字段（nickname/avatar/sex/city/dec）在 xn_user，扩展字段在 profileExtra。
const loadProfile = async () => {
  try {
    // 实名状态与资料并行拉取：状态接口失败不影响资料回填
    const [res, realNameRes] = await Promise.all([
      authService.getUserInfo(),
      authService.getRealNameStatus().catch(() => null)
    ])
    const data = (res && (res.data?.user || res.data)) || {}
    if (!data || typeof data !== 'object') return
    form.nickname = data.nickname || data.nickName || form.nickname
    form.avatar = data.avatar || form.avatar
    if (data.gender) form.gender = data.gender
    else if (data.sex === 1) form.gender = 'male'
    else if (data.sex === 2) form.gender = 'female'
    form.region = data.city || data.region || form.region
    form.signature = data.signature || data.description || data.dec || form.signature
    // 本人资料返回脱敏 mobile，用于展示；换绑入口跳设置页（真实接口）
    if (data.mobile) form.phone = data.mobile
    // 扩展字段：服务端按查看者身份裁剪，本人可拿到 wechat/email
    applyProfileExtra(data.profileExtra)
    // 实名状态/总开关：管理后台关闭实名认证时隐藏该行，避免展示提交必失败的入口
    const realNameData = (realNameRes && realNameRes.data) || {}
    form.realNameStatus = Number(realNameData.status) || 0
    form.realNameEnabled = realNameData.enabled !== false
    profileLoaded.value = true
  } catch (error) {
    console.error('加载个人资料失败:', error)
  }
}

onMounted(loadProfile)

// 候选列表用 ref 维护：支持「+ 添加」自定义爱好/游戏/口号后即时出现在列表中
const hobbyOptions = ref([...HOBBY_TAGS])
// 候选池源自 constants.SLOGAN_TAGS（交友页分类标签同引此真源）；用户自定义口号回填时会 push 进来，故保持 ref 副本
const sloganOptions = ref([...SLOGAN_TAGS])
const gameOptions = ref(GAME_TAGS.map(name => ({ name })))

// 爱好/游戏/口号/标签共用的「+ 添加」弹窗状态
const addTag = reactive({ visible: false, type: 'hobby', value: '' })
const ADD_TAG_META = {
  hobby: { title: '添加爱好', placeholder: '请输入爱好，最多 8 个字' },
  game: { title: '添加游戏', placeholder: '请输入游戏名称，最多 8 个字' },
  slogan: { title: '添加口号', placeholder: '请输入口号，最多 12 个字' },
  tag: { title: '添加标签', placeholder: '请输入标签，最多 8 个字' }
}
const addTagTitle = computed(() => (ADD_TAG_META[addTag.type] || ADD_TAG_META.hobby).title)
const addTagPlaceholder = computed(() => (ADD_TAG_META[addTag.type] || ADD_TAG_META.hobby).placeholder)
const addTagMaxlength = computed(() => (addTag.type === 'slogan' ? 12 : 8))

const openAddTag = (type) => {
  addTag.type = type
  addTag.value = ''
  addTag.visible = true
}

const closeAddTag = () => {
  addTag.visible = false
}

const confirmAddTag = () => {
  const name = addTag.value.trim()
  if (!name) {
    toast.info('请输入内容')
    return
  }
  if (addTag.type === 'hobby') {
    if (!hobbyOptions.value.includes(name)) hobbyOptions.value.push(name)
    if (!form.hobbies.includes(name)) form.hobbies.push(name)
  } else if (addTag.type === 'game') {
    if (!gameOptions.value.some((item) => item.name === name)) gameOptions.value.push({ name })
    if (!form.games.includes(name)) form.games.push(name)
  } else if (addTag.type === 'slogan') {
    if (!sloganOptions.value.includes(name)) sloganOptions.value.push(name)
    if (!form.slogans.includes(name)) form.slogans.push(name)
  } else {
    // 标签按 id 存储：已有同名标签直接选中，新标签用预留区间 id 生成并本地持久化名称
    const existed = tagOptions.value.find((item) => item.name === name)
    if (existed) {
      selectTag(existed.id)
    } else {
      const tag = { id: nextCustomTagId(), name }
      customTags.value.push(tag)
      tagOptions.value.push(tag)
      persistCustomTags()
      form.tags.push(tag.id)
    }
  }
  addTag.visible = false
}

const tagOptions = ref([
  { id: 1, name: '游戏达人' },
  { id: 2, name: '技术流' },
  { id: 3, name: '声音好听' },
  { id: 4, name: '脾气好' },
  { id: 5, name: '新手友好' },
  { id: 6, name: '专业指导' },
  { id: 7, name: '段位高' },
  { id: 8, name: '全能型' },
  { id: 9, name: '风趣幽默' },
  { id: 10, name: '认真负责' },
  { id: 11, name: '高颜值' },
  { id: 12, name: '萝莉音' }
])

// 自定义标签名称没有服务端来源（标签库仅管理员可增删），id 用 1000+ 预留区间，
// 名称在本地持久化：同一设备刷新后仍能正常展示与取消
const CUSTOM_TAG_ID_BASE = 1000
const CUSTOM_TAGS_STORAGE_KEY = 'kaifa_custom_tags'
const customTags = ref([])

const persistCustomTags = () => {
  try {
    storage.setItem(CUSTOM_TAGS_STORAGE_KEY, JSON.stringify(customTags.value))
  } catch (e) {}
}

const nextCustomTagId = () => {
  return customTags.value.reduce((max, item) => Math.max(max, Number(item.id) || 0), CUSTOM_TAG_ID_BASE) + 1
}

const loadCustomTags = () => {
  let raw = null
  try {
    raw = storage.getItem(CUSTOM_TAGS_STORAGE_KEY)
  } catch (e) {}
  if (!raw) return
  let parsed = null
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (e) {}
  if (!Array.isArray(parsed)) return
  parsed.forEach((item) => {
    const id = Number(item && item.id)
    const name = typeof (item && item.name) === 'string' ? item.name.trim() : ''
    if (!Number.isInteger(id) || id <= 0 || !name) return
    if (tagOptions.value.some((tag) => tag.id === id)) return
    customTags.value.push({ id, name })
    tagOptions.value.push({ id, name })
  })
}

loadCustomTags()

const showRegionPicker = ref(false)
/** 动画可见态：元素 DOM 就绪后再切 true 触发 CSS transition；关闭时先切 false，等过渡结束再卸载 DOM */
const regionVisible = ref(false)
const showPreview = ref(false)
const regionStep = ref('province')
const tempRegion = reactive({
  province: '',
  city: '',
  district: '',
  detail: ''
})
const regionData = ref([]) // 从 API 动态加载省份数据
const regionCities = ref([])
const regionDistricts = ref([])
const regionLoading = ref(false)

// 初始化加载省份
const loadProvinces = async () => {
  regionLoading.value = true
  try {
    const res = await regionService.getProvinces()
    if (res.code === 0 || res.code === 200) {
      regionData.value = res.data || res.list || []
    }
  } catch (e) {
    console.error('加载省份失败:', e)
  } finally {
    regionLoading.value = false
  }
}

loadProvinces()

const currentProvince = ref(null)
const currentCity = ref(null)

const activeServices = computed(() => {
  return form.services?.filter(s => s.status === 'active') || []
})

// ===== 主页预览：真实资料组装 + 打开/关闭动效 =====
const previewClosing = ref(false)
const statsLoading = ref(false)
// null 表示尚未拿到统计（展示骨架/占位符），加载失败时不会误显示为 0
const previewStats = ref({ followCount: null, fansCount: null, likeCount: null })
let previewCloseTimer = null

const previewCoverStyle = computed(() => (
  form.bgImage
    // 两张背景图层：背景图加载失败时自动露出品牌渐变，不会出现白色空块
    ? { backgroundImage: `url(${form.bgImage}), var(--gradient-primary)` }
    : {}
))

const previewInitial = computed(() => (form.nickname || '用').trim().slice(0, 1))

const previewAge = computed(() => {
  // 优先使用用户显式填写的年龄；未填时再由生日推算
  const explicit = Number(form.age)
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit)
  if (!form.birthday) return null
  const birth = new Date(form.birthday)
  if (Number.isNaN(birth.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - birth.getFullYear()
  const monthDiff = now.getMonth() - birth.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) age -= 1
  return age > 0 && age < 120 ? age : null
})

// 信息层级：性别/身高/年龄/地区/职业按「基础画像」聚合为一行 chips，次要信息不抢视觉重心
const previewMeta = computed(() => {
  const items = []
  const genderMap = {
    male: { icon: 'mars', text: '男' },
    female: { icon: 'venus', text: '女' },
    secret: { icon: 'lock', text: '保密' }
  }
  const gender = genderMap[form.gender]
  if (gender) items.push({ key: 'gender', ...gender })
  if (form.height) items.push({ key: 'height', icon: 'user', text: `${form.height}cm` })
  if (previewAge.value) items.push({ key: 'age', icon: 'calendar', text: `${previewAge.value}岁` })
  if (form.weight) items.push({ key: 'weight', icon: 'trending-up', text: `${form.weight}kg` })
  if (form.profession) items.push({ key: 'profession', icon: 'id-card', text: form.profession })
  if (form.region) items.push({ key: 'region', icon: 'map-pin', text: form.region })
  return items
})

const previewTags = computed(() => {
  return form.tags
    .map(id => tagOptions.value.find(t => t.id === id)?.name)
    .filter(Boolean)
    .slice(0, 6)
})

const previewServices = computed(() => activeServices.value.slice(0, 3))

// 统计口径与「我的」页一致：千/万缩写，未拿到数据时显示占位符而不是假的固定值
const formatPreviewCount = (value) => {
  if (value === null || value === undefined) return '—'
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) return '—'
  if (num >= 10000) return `${(num / 10000).toFixed(1).replace(/\.0$/, '')}w`
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(num)
}

const previewStatItems = computed(() => [
  { key: 'follow', label: '关注', value: formatPreviewCount(previewStats.value.followCount) },
  { key: 'fans', label: '粉丝', value: formatPreviewCount(previewStats.value.fansCount) },
  { key: 'like', label: '获赞', value: formatPreviewCount(previewStats.value.likeCount) }
])

const openPreview = async () => {
  if (previewCloseTimer) {
    clearTimeout(previewCloseTimer)
    previewCloseTimer = null
  }
  previewClosing.value = false
  showPreview.value = true
  statsLoading.value = previewStats.value.likeCount === null
  try {
    const res = await authService.getUserStats()
    // getUserStats 走 silentAbort：中止时返回 null，保留占位符，不用 0 覆盖
    const data = res && (res.data || res)
    if (data) {
      previewStats.value = {
        followCount: Number(data.followCount) || 0,
        fansCount: Number(data.fansCount) || 0,
        likeCount: Number(data.likeCount) || 0
      }
    }
  } catch (error) {
    console.error('加载预览统计失败:', error)
  } finally {
    statsLoading.value = false
  }
}

// 先播放退出动画再卸载，避免弹窗瞬间消失的生硬感
const closePreview = () => {
  if (!showPreview.value || previewClosing.value) return
  previewClosing.value = true
  previewCloseTimer = setTimeout(() => {
    showPreview.value = false
    previewClosing.value = false
    previewCloseTimer = null
  }, 160)
}

const completeness = computed(() => {
  let score = 0
  if (form.nickname) score += 10
  if (form.signature) score += 10
  if (form.region) score += 10
  if (form.birthday) score += 10
  if (form.height) score += 5
  if (form.weight) score += 5
  if (form.age) score += 5
  if (form.profession) score += 5
  if (form.hobbies.length > 0) score += 10
  if (form.games.length > 0) score += 10
  if (form.slogans.length > 0) score += 5
  if (form.tags.length >= 3) score += 10
  if (form.wechat) score += 10
  if (form.email) score += 5
  if (form.bgImage) score += 5
  return Math.min(score, 100)
})

const goBack = () => { router.back() }

const selectAvatar = async () => {
  // App 端没有可点击的 <input type=file>，统一走 mediaPicker（相册/相机）
  if (!isApp) { openFilePicker({ accept: 'image/*' }, handleAvatarChange); return }
  try {
    const { supported, files } = await chooseImages(1)
    if (supported && files.length) await applyAvatarFile(files[0])
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

const MAX_IMAGE_SIZE = 10 * 1024 * 1024

// 选图后立即上传（直传COS，失败自动回退后端中转），表单只保存返回的URL
const uploadImageAndGetUrl = async (file) => {
  if (!file.type?.startsWith('image/')) {
    toast.error('请选择图片文件')
    return null
  }
  if (file.size > MAX_IMAGE_SIZE) {
    toast.error('图片不能超过10MB')
    return null
  }
  const res = await uploadFile(file, 'image')
  if (res?.code === 200 && res.data?.url) return res.data.url
  throw new Error(res?.message || '上传失败')
}

// H5 与 App 共用：H5 传 File，App 传 mediaPicker 的 { path, name, type, size }
const applyAvatarFile = async (file) => {
  if (!file || avatarUploading.value) return

  const preview = isApp ? file.path : URL.createObjectURL(file)
  const prev = form.avatar
  form.avatar = preview
  avatarUploading.value = true
  try {
    const url = await uploadImageAndGetUrl(file)
    if (url) {
      form.avatar = url
      toast.success('头像上传成功')
    } else {
      form.avatar = prev
    }
  } catch (err) {
    form.avatar = prev
    toast.error(err.message || '头像上传失败')
  } finally {
    avatarUploading.value = false
    if (!isApp) URL.revokeObjectURL(preview)
  }
}

const handleAvatarChange = async (e) => {
  const file = e.target.files?.[0]
  e.target.value = ''
  await applyAvatarFile(file)
}

const selectBg = async () => {
  if (!isApp) { openFilePicker({ accept: 'image/*' }, handleBgChange); return }
  try {
    const { supported, files } = await chooseImages(1)
    if (supported && files.length) await applyBgFile(files[0])
  } catch (err) {
    toast.error(err.message || '选择图片失败')
  }
}

const applyBgFile = async (file) => {
  if (!file || bgUploading.value) return

  const preview = isApp ? file.path : URL.createObjectURL(file)
  const prev = form.bgImage
  form.bgImage = preview
  bgUploading.value = true
  try {
    const url = await uploadImageAndGetUrl(file)
    if (url) {
      form.bgImage = url
      toast.success('背景图上传成功')
    } else {
      form.bgImage = prev
    }
  } catch (err) {
    form.bgImage = prev
    toast.error(err.message || '背景图上传失败')
  } finally {
    bgUploading.value = false
    if (!isApp) URL.revokeObjectURL(preview)
  }
}

const handleBgChange = async (e) => {
  const file = e.target.files?.[0]
  e.target.value = ''
  await applyBgFile(file)
}

const selectTag = (tagId) => {
  if (form.tags.includes(tagId)) return
  form.tags.push(tagId)
}

const toggleTag = (tagId) => {
  const index = form.tags.indexOf(tagId)
  if (index > -1) {
    form.tags.splice(index, 1)
  } else {
    selectTag(tagId)
  }
}

const toggleHobby = (hobby) => {
  const index = form.hobbies.indexOf(hobby)
  if (index > -1) form.hobbies.splice(index, 1)
  else form.hobbies.push(hobby)
}

const toggleSlogan = (slogan) => {
  const index = form.slogans.indexOf(slogan)
  if (index > -1) form.slogans.splice(index, 1)
  else form.slogans.push(slogan)
}

const toggleGame = (game) => {
  const index = form.games.indexOf(game)
  if (index > -1) form.games.splice(index, 1)
  else form.games.push(game)
}

// 打开选择器时重置回第 1 级，避免上次未完成的 4 级选择（含详细地址）残留
const openRegionPicker = () => {
  tempRegion.province = ''
  tempRegion.city = ''
  tempRegion.district = ''
  tempRegion.detail = ''
  regionStep.value = 'province'
  regionVisible.value = false
  showRegionPicker.value = true
  // DOM 插入后下一帧再切 visible，触发 slide-up 过渡
  nextTick(() => {
    requestAnimationFrame(() => { regionVisible.value = true })
  })
}

/** 关闭选择器：先撤 visible 触发 slide-down，等过渡结束再卸载 DOM */
const closeRegionPicker = () => {
  regionVisible.value = false
  setTimeout(() => { showRegionPicker.value = false }, 300)
}

const selectProvince = async (province) => {
  tempRegion.province = province.name
  tempRegion.city = ''
  tempRegion.district = ''
  tempRegion.detail = ''
  currentProvince.value = province
  regionStep.value = 'city'
  regionLoading.value = true
  try {
    const res = await regionService.getCities(province.code)
    if (res.code === 0 || res.code === 200) {
      regionCities.value = res.data || res.list || []
      // 直辖市/特别行政区：province 和 city 同名（如"北京市"的 cities 只有一项"北京市"），
      // 用户不需要再手动点一次"北京市"，直接自动选中并加载区县，跳过多余的一步
      if (regionCities.value.length === 1) {
        const onlyCity = regionCities.value[0]
        if (onlyCity.name === province.name || /市|特别行政区|自治区/.test(province.name)) {
          tempRegion.city = onlyCity.name
          currentCity.value = onlyCity
          regionStep.value = 'district'
          const districtsRes = await regionService.getDistricts(onlyCity.code)
          regionDistricts.value = (districtsRes.code === 0 || districtsRes.code === 200)
            ? (districtsRes.data || districtsRes.list || []) : []
        }
      }
    }
  } finally {
    regionLoading.value = false
  }
}

const selectCity = async (city) => {
  tempRegion.city = city.name
  tempRegion.district = ''
  tempRegion.detail = ''
  currentCity.value = city
  regionStep.value = 'district'
  regionLoading.value = true
  try {
    const res = await regionService.getDistricts(city.code)
    if (res.code === 0 || res.code === 200) {
      regionDistricts.value = res.data || res.list || []
    }
  } finally {
    regionLoading.value = false
  }
}

// 选完区/县进入第 4 级：手动补充详细地址（选填）
const selectDistrict = (district) => {
  tempRegion.district = district.name
  regionStep.value = 'detail'
}

const confirmRegion = () => {
  const parts = []
  // 直辖市/特别行政区：city 与 province 同名（如"北京市"+"北京市"），只保留一个
  if (tempRegion.province) parts.push(tempRegion.province)
  if (tempRegion.city && tempRegion.city !== tempRegion.province) parts.push(tempRegion.city)
  if (tempRegion.district) parts.push(tempRegion.district)
  const base = parts.join(' ')
  const detail = tempRegion.detail.trim()
  form.region = detail ? `${base} ${detail}` : base
  closeRegionPicker()
}

const goRealName = () => { router.push('/real-name') }
// 换绑手机号统一走设置页：双验证码、盲索引查重、全端会话吊销都在服务端完成。
const goSettingsPhone = () => { router.push('/settings') }
const goVip = () => { router.push('/vip-center') }

const saveProfile = async () => {
  if (saving.value) return

  // ===== 校验顺序：先简单必填，再范围/格式，最后上传状态 =====
  if (!form.nickname.trim()) {
    toast.error('请输入昵称')
    return
  }
  if (!validateEmailFormat()) return

  // 微信号：有值时校验长度（6-20），允许字母/数字/下划线
  if (form.wechat) {
    const wx = form.wechat.trim()
    if (wx.length < 6 || wx.length > 20 || !/^[A-Za-z0-9_]+$/.test(wx)) {
      toast.error('微信号需为6-20位字母/数字/下划线')
      return
    }
  }

  // 身高范围兜底：浏览器 min/max 对 v-model 赋值不拦截
  if (form.height !== '' && form.height !== null && form.height !== undefined) {
    const h = Number(form.height)
    if (!Number.isFinite(h) || h < 30 || h > 280) {
      toast.error('身高请输入 30-280 之间的数值')
      return
    }
  }

  // 体重范围兜底：浏览器 min/max 对 v-model 赋值不拦截
  if (form.weight !== '' && form.weight !== null && form.weight !== undefined) {
    const w = Number(form.weight)
    if (!Number.isFinite(w) || w < 20 || w > 300) {
      toast.error('体重请输入 20-300 之间的数值')
      return
    }
  }

  // 年龄范围兜底
  if (form.age !== '' && form.age !== null && form.age !== undefined) {
    const a = Number(form.age)
    if (!Number.isFinite(a) || a < 1 || a > 120) {
      toast.error('年龄请输入 1-120 之间的数值')
      return
    }
  }

  if (avatarUploading.value || bgUploading.value) {
    toast.error('图片上传中，请稍候')
    return
  }
  // blob: 为本地预览地址，未成功上传不可提交
  if (form.avatar?.startsWith('blob:') || form.bgImage?.startsWith('blob:')) {
    toast.error('图片尚未上传完成，请稍后重试')
    return
  }

  saving.value = true
  try {
    // 基础字段（nickname/avatar/sex/city/dec）只提交「有值/已加载」项，避免未回填时用空串覆盖；
    // 扩展字段整体走 profileExtra，由后端存 xn_user_pref.data.profileExtra（P2-7）。
    const payload = { nickname: form.nickname.trim() }
    if (form.avatar && !form.avatar.startsWith('blob:')) payload.avatar = form.avatar
    if (form.gender === 'male' || form.gender === 'female') {
      payload.sex = form.gender === 'male' ? 1 : 2
    }
    if (profileLoaded.value || form.region) payload.city = form.region
    if (profileLoaded.value || form.signature) payload.dec = form.signature
    payload.profileExtra = buildProfileExtra()
    const res = await authService.updateUserInfo(payload)

    if (res?.code === 200) {
      toast.success('保存成功')
      router.back()
    } else {
      toast.error(res?.message || '保存失败')
    }
  } catch (err) {
    toast.error(err.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
/* 导航结构由 NavBar 提供，这里只保留右上角「保存」的样式 */
.save-btn {
  flex: none;
  margin-left: auto;
  font-size: 18px;
  font-weight: 600;
  color: var(--color-primary);
  cursor: pointer;
}

.content {
  display: flex;
  flex-direction: column;
  padding: var(--space-sm) 0 0;
}

.profile-completeness {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin: 12px 0 0;
}

.completeness-header {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
}

.completeness-title { font-size: 14px; color: var(--text-primary); }
.completeness-percent { font-size: 16px; font-weight: bold; color: var(--color-primary); }

.completeness-bar {
  height: 8px;
  background: var(--surface-sunken, #f0f0f0);
  border-radius: 4px;
  overflow: hidden;
  margin-bottom: 8px;
}

.completeness-fill {
  height: 100%;
  background: var(--gradient-primary-90);
  border-radius: 4px;
  transition: width 0.3s;
}

.completeness-tip { font-size: 12px; color: var(--text-muted); }

.basic-header {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  height: 110px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--divider);
}

.basic-header .nickname-item {
  flex: 1;
  padding: 0;
  border-bottom: none;
}

.basic-header .nickname-item .char-count {
  position: static;
  display: block;
  text-align: right;
  margin-top: 4px;
}

.avatar-section {
  position: relative;
  width: 88px;
  height: 88px;
  margin: 0;
  flex-shrink: 0;
}

.avatar-mask {
  width: 76px;
  height: 76px;
  border-radius: 8px;
  background: var(--gradient-primary);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 4px solid white;
  box-shadow: 0 8px 20px rgba(102, 126, 234, 0.35);
  transition: transform 0.2s, box-shadow 0.2s;
}

.avatar-mask:active { transform: scale(0.97); }

.avatar-vip {
  position: absolute;
  top: -4px;
  right: -4px;
  z-index: 2;
  background: linear-gradient(135deg, #ffd700, #ff8c00);
  color: white;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: bold;
  box-shadow: 0 2px 6px rgba(255, 165, 0, 0.4);
}

.upload-icon {
  margin-bottom: var(--space-2xs);
  color: #fff;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.15));
}

.upload-text {
  font-size: var(--font-xs);
  color: #fff;
  font-weight: 500;
  letter-spacing: 1px;
}

.section-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-secondary);
  margin: 20px 0 10px;
  padding-left: 4px;
}

.form-section {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  overflow: hidden;
  margin: 12px 0 0;
}

.form-item {
  padding: 14px 16px;
  border-bottom: 1px solid var(--divider);
  position: relative;
}

/* 性别行单独收紧内边距并固定高度，不影响其他表单项 */
.gender-item {
  height: 110px;
  padding: 10px;
}

.form-item:last-child { border-bottom: none; }

.label {
  font-size: 14px;
  color: var(--text-secondary);
  margin-bottom: 8px;
  display: block;
}

.input, .textarea {
  width: 100%;
  /* 多行文本域保留 44px；单行输入框由下方 .input 统一收敛到 30px */
  height: 44px;
  padding: 0 12px;
  font-size: var(--font-base);
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.3s;
  background: var(--surface-sunken, #fafafa);
}

/* 昵称、职业、微信、邮箱等单行输入框统一 30px 高 */
.input {
  height: 30px;
}

.input:focus, .textarea:focus { border-color: var(--color-primary); background: var(--surface, #fff); }

/* 身高输入框：比标准 .input 略窄，视觉上配 cm 单位更紧凑 */
.input.small { width: 120px; flex: 0 0 120px; }

/* 生日 / 身高 / 体重 / 职业 四列同一行：桌面端等分，窄屏走下方 2×2 兜底 */
.form-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--divider);
}

.form-row .row-item {
  flex: 1 1 0;
  min-width: 0;
  padding: 0;
  border-bottom: none;
}

/* 手机端四列只剩约 70px/列，生日与输入框会被截断，降为 2×2 保证可读可点
   （手机阶梯上沿 430，覆盖到主流大屏机型；≥768 桌面端维持四列） */
@media (max-width: 430px) {
  .form-row {
    gap: 10px 8px;
  }

  .form-row .row-item {
    flex: 1 1 calc(50% - 4px);
  }
}

.form-row .input {
  /* 四列里的数字输入同样保持 44px 热区 */
  height: 44px;
  padding: 0 8px;
  font-size: var(--font-sm);
}

/* 四列输入框统一收窄：外层 90px，内部原生输入 80px；文字排版与生日展示框对齐 */
.form-row .row-item .input {
  width: 90px;
  height: 30px;
  flex: 0 0 90px;
}

.form-row .row-item .input :deep(.uni-input-input) {
  width: 100%;
  font-size: 16px;
  line-height: 30px;
  color: var(--text-primary);
}

.form-row .row-item .input :deep(.uni-input-placeholder) {
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}

.form-row .input-with-unit { gap: 4px; }

/* 单位并入输入框内右侧：容器定位，单位绝对定位到输入框右内侧垂直居中 */
.form-row .row-item .input-with-unit {
  position: relative;
  width: 90px;
  height: 30px;
}

.form-row .row-item .input-with-unit .unit {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
  pointer-events: none;
}

.form-row .unit { font-size: 12px; }

/* 生日展示区沿用 .input 外观，点击唤起居中选择器 */
.date-value {
  display: flex;
  align-items: center;
  cursor: pointer;
}

/* 生日展示框高度与同行其他输入框保持一致 */
.form-row .row-item .date-value {
  /* 生日入口与数字输入框同高 */
  height: 30px;
  padding: 0 10px;
  font-size: var(--font-sm);
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  background: var(--surface-sunken, #fafafa);
}

.date-value.placeholder {
  color: var(--text-muted);
}

/* 居中选择器/输入弹窗共用：遮罩 + 卡片在视口水平垂直居中 */
/* 弹层容器/动画由 CenterModal 提供，这里只留「取消 / 标题 / 确定」三段式表头 */
.center-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
  width: 100%;
}

.center-modal-title {
  flex: 1;
  text-align: center;
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
}

.center-modal-action {
  flex: none;
  padding: var(--space-2xs);
  font-size: var(--font-base);
  color: var(--text-muted);
  cursor: pointer;
}

.center-modal-action.primary {
  color: var(--color-primary);
  font-weight: 600;
}

.add-tag-body {
  padding: var(--space-md);
}

.add-tag-input {
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--divider);
  border-radius: 10px;
  background: var(--surface-sunken, #f7f7f9);
  font-size: 14px;
  color: var(--text-primary);
}

.date-picker-view {
  width: 100%;
  height: 220px;
}

.date-picker-item {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 44px;
  font-size: var(--font-base);
  color: var(--text-primary);
}
.textarea { resize: none; height: 80px; }

.char-count {
  position: absolute;
  right: 20px;
  bottom: 18px;
  font-size: 12px;
  color: var(--text-hint);
}

/* 签名 textarea 的 char-count 绝对定位会盖住底部文字，改成右下角 static 流内 */
.form-item:has(.textarea) .char-count {
  position: static;
  text-align: right;
  margin-top: 4px;
}

.gender-options { display: flex; gap: 10px; }

.gender-option {
  /* 固定 60×60，保持三个选项尺寸一致 */
  flex: 0 0 60px;
  width: 60px;
  height: 60px;
  /* 左右各让出 10px，保持选项之间的分布间距 */
  margin: 0 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border: 2px solid var(--border);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.3s;
}

.gender-option.active {
  border-color: var(--color-primary);
  background: rgba(102,126,234,0.05);
}

.gender-text { font-size: 13px; color: var(--text-secondary); }

.region-display {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  background: var(--surface-sunken, #fafafa);
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  color: var(--text-secondary);
  cursor: pointer;
}

.arrow { color: var(--text-hint); font-size: 18px; }

.input-with-unit { display: flex; align-items: center; gap: 8px; }
.input-with-unit .input { flex: 1; }
.unit { font-size: 14px; color: var(--text-secondary); }

.hobby-tags, .game-tags, .slogan-tags { display: flex; flex-wrap: wrap; gap: 8px; }

.hobby-tag, .game-tag, .slogan-tag {
  padding: 6px 14px;
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
  font-size: 13px;
  border-radius: 16px;
  cursor: pointer;
  transition: all 0.2s;
}

.hobby-tag.active, .game-tag.active, .slogan-tag.active {
  background: var(--gradient-primary);
  color: white;
}

.hobby-tag.add,
.game-tag.add,
.slogan-tag.add {
  border: 1px dashed var(--border-strong);
  background: transparent;
}

.verify-status, .vip-status {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: var(--surface-sunken, #f2f3f7);
  border-radius: 8px;
}

.verify-text, .vip-text { flex: 1; font-size: 14px; color: var(--text-secondary); }
.verify-btn, .vip-btn {
  font-size: 13px;
  color: var(--color-primary);
  cursor: pointer;
}

.vip-status.active { background: rgba(255,215,0,0.1); }
.vip-status.active .vip-text { color: #ff8c00; font-weight: 500; }

.phone-display { display: flex; align-items: center; justify-content: space-between; }
.phone-value { font-size: 14px; color: var(--text-secondary); }
.phone-btn { font-size: 14px; color: var(--color-primary); cursor: pointer; }

.bg-preview {
  width: 100%;
  height: 120px;
  border-radius: 10px;
  background-size: cover;
  background-position: center;
  cursor: pointer;
  position: relative;
  overflow: hidden;
}

.bg-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0,0,0,0.35);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  opacity: 1;
  transition: background 0.3s;
}

.bg-preview:hover .bg-overlay { background: rgba(0,0,0,0.55); }
.bg-icon { margin-bottom: 4px; }
.bg-text { font-size: 13px; color: white; }

.tags-selector { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }

.tag-item {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 14px;
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-secondary);
  font-size: 13px;
  border-radius: 22px;
  cursor: pointer;
  touch-action: manipulation;
  transition: all 0.2s;
}

.tag-item.selected {
  background: var(--gradient-primary);
  color: white;
}

.tag-item.add {
  border: 1px dashed var(--border-strong);
  background: transparent;
}

.tag-tip { font-size: 12px; color: var(--text-muted); }

.services-list { display: flex; flex-direction: column; gap: 10px; }

.service-item {
  display: flex;
  align-items: center;
  padding: 12px;
  background: var(--surface-sunken, #fafafa);
  border-radius: 10px;
  gap: 12px;
}

.service-icon {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.service-info { flex: 1; min-width: 0; }

.service-name { font-size: var(--font-base); color: var(--text-primary); font-weight: 500; }

.service-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.service-game {
  font-size: 12px;
  color: var(--color-primary);
  background: var(--bg-primary-soft);
  padding: 2px 6px;
  border-radius: 4px;
}

.service-price {
  font-size: 12px;
  color: var(--color-price);
  font-weight: 500;
}

.service-expire { font-size: 12px; color: var(--text-muted); margin-top: 3px; }

.service-status {
  font-size: 12px;
  padding: 4px 12px;
  border-radius: 12px;
}

.service-status.active {
  background: var(--gradient-primary);
  color: white;
}

.service-status.expired {
  background: var(--surface-sunken, #f0f0f0);
  color: var(--text-muted);
}

.preview-section { padding: 20px 0; }
.preview-btn {
  width: 100%;
  padding: 14px;
  background: var(--gradient-primary);
  color: white;
  font-size: var(--font-base);
  border: none;
  border-radius: 25px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

/* ========== 地区选择器：底部弹出 (Bottom Sheet) ========== */

/* 容器：铺满视口，作为遮罩 + 面板的定位基准 */
.region-picker {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
}

/* 遮罩：初始透明不可见，fade-in 动画 */
.picker-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0);
  transition: background 0.25s ease-out;
}
.picker-mask--visible {
  background: rgba(0, 0, 0, 0.5);
}

/* 面板：初始在屏幕下方 (translateY 100%)，slide-up 动画 */
.picker-content {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  background: var(--surface, #fff);
  border-radius: 16px 16px 0 0;
  max-height: 80vh;
  transform: translateY(100%);
  transition: transform 0.3s cubic-bezier(0.32, 0.72, 0, 1);
}
.picker-content--visible {
  transform: translateY(0);
}

/* 居中弹窗 (.modal) 保持原有 flex 居中方式，不受上面底弹改动影响 */
.modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  background: rgba(0,0,0,0.5);
}

/* 顶部安全区（刘海屏适配，无需则 0 高度） */
.picker-safe-top { height: 0; }
/* 底部安全区（iPhone 底部横条适配） */
.picker-safe-bottom { height: env(safe-area-inset-bottom, 0); }

/* 头部：三栏布局（取消 | 标题 | 确定），增大可点击区域 */
.picker-header, .modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--divider);
  flex-shrink: 0;
}

.picker-cancel {
  color: var(--text-muted);
  font-size: 15px;
  padding: 6px 8px;
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.15s;
}
.picker-cancel:active { background: var(--surface-sunken, #f2f2f2); opacity: 0.7; }

.picker-confirm {
  color: var(--color-primary);
  font-weight: 500;
  font-size: 15px;
  padding: 6px 8px;
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.15s;
}
.picker-confirm:active { background: rgba(102,126,234,0.1); opacity: 0.8; }

.picker-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

/* 面板主体：flex:1 + min-height:0 让内部 scroll-view 稳定滚动 */
.picker-body {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}

/* 每一列独立滚动：scroll-view 跨端稳定 */
.picker-column {
  flex: 1;
  height: 100%;
  /* scroll-view 必须有显式高度才能滚动 */
  min-height: 0;
  border-right: 1px solid var(--divider);
}

/* 最后一列不要右边框 */
.picker-column:last-child { border-right: none; }

.picker-item {
  padding: 13px 16px;
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.4;
  transition: background 0.12s, color 0.12s;
}

/* 移动端 :active 轻量反馈（opacity + 微缩放） */
.picker-item:active {
  background: var(--surface-sunken, #f2f2f2);
  opacity: 0.85;
}
.picker-item.active {
  color: var(--color-primary);
  font-weight: 500;
  background: rgba(102,126,234,0.06);
}

/* 第 4 级详细地址输入 */
.picker-detail {
  padding: 12px 16px;
  border-top: 1px solid var(--divider);
  flex-shrink: 0;
}
.picker-detail-input {
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: 14px;
  box-sizing: border-box;
  background: var(--surface, #fff);
}

.code { flex: 1; margin-bottom: 0; }

/* ===== 主页预览弹窗 =====
   层级：封面 → 头像/昵称（主身份）→ 签名/画像 chips → 标签 → 统计 → 服务 → 操作
   居中由外层 .modal 的 flex 负责；这里只负责卡片内部排版与动效 */
.preview-overlay {
  /* 仅本弹窗的遮罩观感：更深一点的底色 + 背景模糊，增强层次（不影响其他弹窗） */
  background: rgba(15, 23, 42, 0.55);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  animation: preview-fade-in 180ms ease-out;
}
.preview-overlay.closing { animation: preview-fade-out 160ms ease-in forwards; }

.preview-modal {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 92%;
  /* 主流屏幕适配：桌面端放宽到 480px，内容更舒展；手机端仍按 92% 收缩 */
  max-width: 480px;
  /* 上下各留 16px 呼吸位：矮视口下卡片不贴边，阴影不会被视口裁掉 */
  max-height: calc(100% - 32px);
  overflow: hidden;
  background: var(--bg-card);
  border-radius: 20px;
  box-shadow: 0 24px 64px rgba(15, 23, 42, 0.32), 0 0 0 1px rgba(15, 23, 42, 0.04);
  animation: preview-pop-in 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.preview-modal.closing { animation: preview-pop-out 160ms ease-in forwards; }

/* 关闭按钮固定在卡片右上角，内容滚动时不跟随移动 */
.preview-close {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 3;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  background: rgba(15, 23, 42, 0.42);
  color: #fff;
  cursor: pointer;
  transition: transform 150ms ease, background 150ms ease;
}

.preview-close:active { transform: scale(0.97); background: rgba(15, 23, 42, 0.62); }

/* 内容区独立滚动：矮视口下不裁切，封面与头像仍作为一个整体随内容滚动；底部留白避免内容贴住卡片圆角 */
.preview-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 16px;
}

.preview-cover {
  position: relative;
  height: clamp(120px, 26vh, 168px);
  /* 未设置背景图时用品牌渐变兜底，避免出现一块空白 */
  background: var(--gradient-primary) center / cover no-repeat;
}

.preview-cover-shade {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.12) 0%, rgba(15, 23, 42, 0) 45%, rgba(15, 23, 42, 0.18) 100%);
}

.preview-cover-badge {
  position: absolute;
  top: 14px;
  left: 16px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.32);
  color: #fff;
  font-size: var(--font-xs);
  letter-spacing: 0.5px;
}

/* 头像压在封面下沿，负值用绝对定位实现，避免负 margin 被滚动容器裁掉 */
.preview-avatar-wrap {
  position: absolute;
  left: 50%;
  bottom: -42px;
  margin-top: 100px;
  margin-bottom: 100px;
  width: 84px;
  height: 84px;
  transform: translateX(-50%);
}

/* 首字母兜底层：头像未加载/请求失败时展示品牌渐变圆，避免出现白色空洞 */
.preview-avatar-fallback {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--gradient-primary);
  color: #fff;
  font-size: 28px;
  font-weight: 600;
}

.preview-avatar {
  position: relative;
  z-index: 1;
  display: block;
  width: 84px;
  height: 84px;
  border-radius: 50%;
  border: 3px solid #fff;
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.18);
}

.preview-vip {
  position: absolute;
  right: -2px;
  bottom: 2px;
  padding: 2px 6px;
  border-radius: var(--radius-pill);
  background: var(--gradient-gold);
  color: #7a4b00;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
  border: 1px solid #fff;
}

.preview-profile {
  /* 名称/签名上移进入封面区域后，需抬高绘制层级，避免被封面渐变遮罩盖住 */
  position: relative;
  z-index: 1;
  padding: 52px 20px 0;
  text-align: center;
}

.preview-name-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: -100px;
}

.preview-name {
  font-size: var(--font-xl);
  font-weight: 600;
  line-height: 1.3;
  color: var(--text-primary);
}

.preview-verified { color: var(--color-primary); flex: 0 0 auto; }

/* 签名：极简纯文字，「签名：」前缀 + 灰色正文，无任何装饰 */
.preview-signature {
  display: block;
  margin-top: 14px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-secondary, #666666);
  word-break: break-word;
  text-align: center;
}

.signature-tag {
  margin-right: 4px;
  color: var(--text-secondary, #666666);
  font-size: 13px;
}

.preview-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 14px 20px 0;
}

.preview-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--bg-soft);
  color: var(--text-secondary);
  font-size: var(--font-xs);
}

.preview-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 14px;
}

.preview-tag {
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--gradient-primary-soft);
  color: var(--color-primary);
  font-size: var(--font-xs);
}

.preview-slogans {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 10px;
}

.preview-slogan {
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--bg-soft);
  color: var(--text-secondary);
  font-size: var(--font-xs);
}

.preview-stats {
  display: flex;
  align-items: stretch;
  /* 已移入 .preview-profile（自带 20px 横向 padding）内，横向 margin 归零避免双重留白 */
  margin: 25px 0 0;
  padding: 3px 0;
  background: var(--bg-soft);
  border-radius: var(--radius-md);
}

.preview-stat {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

/* 用伪元素做竖向分隔线，不占布局宽度，三等分不会出现错位 */
.preview-stat.divider::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 1px;
  height: 24px;
  background: rgba(15, 23, 42, 0.08);
}

.stat-num {
  font-size: var(--font-lg);
  font-weight: 600;
  line-height: 1.2;
  color: var(--text-primary);
}

.stat-label { font-size: var(--font-xs); color: var(--text-muted); }

.stat-skeleton {
  width: 36px;
  height: 16px;
  border-radius: 8px;
  background: linear-gradient(90deg, #e9ecf3 25%, #f4f6fa 37%, #e9ecf3 63%);
  background-size: 400% 100%;
  animation: preview-shimmer 1.2s ease infinite;
}

.preview-services { margin: 18px 20px 0; }

.preview-section-title {
  margin-bottom: 8px;
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.preview-service {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 8px;
  border-radius: var(--radius-sm);
  background: var(--bg-soft);
}

.preview-service:last-child { margin-bottom: 0; }

.preview-service-name {
  font-size: var(--font-base);
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-service-price {
  flex: 0 0 auto;
  font-size: var(--font-xs);
  color: var(--color-primary);
}

.preview-footer {
  padding: 8px 10px;
  text-align: center;
}

.preview-tip {
  display: block;
  margin-bottom: 12px;
  font-size: var(--font-xs);
  color: var(--text-muted);
}

.preview-done {
  width: 100%;
  /* 胶囊按钮统一缩小 20%：宽度保持满宽，只缩高度与字号 */
  height: calc(44px * var(--ui-scale));
  padding: 0;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--gradient-primary);
  color: #fff;
  font-size: calc(var(--font-base) * var(--ui-scale));
  font-weight: 500;
  line-height: calc(44px * var(--ui-scale));
  box-shadow: var(--shadow-primary-btn);
  cursor: pointer;
  transition: transform 150ms ease, box-shadow 150ms ease;
}

.preview-done:active { transform: scale(0.97); box-shadow: none; }

@keyframes preview-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes preview-fade-out {
  to { opacity: 0; }
}

@keyframes preview-pop-in {
  from { opacity: 0; transform: translateY(14px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes preview-pop-out {
  to { opacity: 0; transform: translateY(8px) scale(0.98); }
}

@keyframes preview-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}

/* 窄屏（≤389，覆盖 320 / 360 / 375）收一档尺寸，保证头像/统计/服务不被挤压 */
@media (max-width: 389px) {
  .preview-cover { height: 128px; }
  .preview-avatar,
  .preview-avatar-wrap { width: 76px; height: 76px; }
  .preview-avatar-fallback { font-size: 25px; }
  .preview-avatar-wrap { bottom: -38px; }
  .preview-profile { padding-top: 48px; }
  .preview-name { font-size: var(--font-xl); }
  .preview-meta,
  .preview-services { margin-left: 16px; margin-right: 16px; }
  .preview-footer { padding: 8px 10px; }
}

@media (prefers-reduced-motion: reduce) {
  .preview-overlay,
  .preview-modal { animation: none; }
  .stat-skeleton { animation: none; }
  .preview-close:active,
  .preview-done:active { transform: none; }
}
/* 移动端服务名称统一 12px */
@media (max-width: 767px) {
  .service-name {
    font-size: var(--font-xs);
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: 12px 0;
  }
}
/* #endif */
</style>
