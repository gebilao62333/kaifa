<template>
  <PageLayout>
    <template #nav>
      <NavBar title="发布需求" />
    </template>

    <view class="content">
      <view class="form-section">
        <view class="section-title">服务类型</view>
        <view class="type-options">
          <view
            class="type-item"
            :class="{ active: formData.serviceType === 'online' }"
            @click="formData.serviceType = 'online'"
          >
            <AppIcon name="monitor" :size="28" class="type-icon" />
            <text class="type-name">线上搭子</text>
          </view>
          <view
            class="type-item"
            :class="{ active: formData.serviceType === 'offline' }"
            @click="formData.serviceType = 'offline'"
          >
            <AppIcon name="map-pin" :size="28" class="type-icon" />
            <text class="type-name">线下搭子</text>
          </view>
        </view>
        <view class="offline-warning" v-if="formData.serviceType === 'offline'">
          <AppIcon name="alert" :size="16" class="warning-icon" style="color:#faad14" />
          <text class="warning-text">线下搭子需要双方确认服务地点，请注意安全</text>
        </view>
      </view>

      <view class="form-section">
        <view class="section-title">选择游戏</view>
        <view class="game-options">
          <view
            class="game-item"
            :class="{ active: formData.game === game.name }"
            v-for="game in currentGames"
            :key="game.name"
            @click="formData.game = game.name"
          >
            <AppIcon :name="game.icon" :size="28" class="game-icon" />
            <text class="game-name">{{ game.name }}</text>
          </view>
        </view>
      </view>

      <view class="form-section" v-if="formData.serviceType === 'offline'">
        <view class="section-title">选择服务地点</view>
        <view class="location-trigger" @click="openLocationPicker">
          <AppIcon name="map-pin" :size="20" class="location-trigger-icon" />
          <text class="location-trigger-text" :class="{ placeholder: !formData.offlineLocation }">{{ formData.offlineLocation || '请选择服务地点' }}</text>
          <AppIcon name="chevron-right" :size="18" class="location-trigger-arrow" />
        </view>
      </view>

      <view class="form-section">
        <view class="section-header">
          <view class="section-title">选择日期</view>
          <view class="section-subtitle">可多选</view>
        </view>
        <view class="calendar-container">
          <view class="calendar-nav">
            <button class="nav-arrow" @click="changeMonth(-1)">‹</button>
            <view class="nav-date">{{ currentYear }}年{{ currentMonth + 1 }}月</view>
            <button class="nav-arrow" @click="changeMonth(1)">›</button>
          </view>
          <!-- 320 窄屏 7 列放不下 44px 日期格，头部与网格一起放进横向滚动容器 -->
          <view class="calendar-scroll">
            <view class="calendar-header">
              <view class="calendar-weekday" v-for="day in weekDays" :key="day">{{ day }}</view>
            </view>
            <view class="calendar-grid">
            <view
              class="calendar-cell"
              :class="{ active: formData.dates.includes(date.value), disabled: date.disabled, other: date.showMonth === false && date.monthLabel === '' }"
              v-for="date in availableDates"
              :key="date.value"
              @click="!date.disabled && toggleDate(date.value)"
            >
              <view class="calendar-day">{{ date.day }}</view>
              <view class="calendar-month" v-if="date.showMonth">{{ date.monthLabel }}</view>
            </view>
            </view>
          </view>
        </view>
      </view>

      <view class="form-section">
        <view class="section-header">
          <view class="section-title">选择时间</view>
        </view>
        <view class="time-wheel-picker">
          <view class="wheel-column">
            <view class="wheel-label">开始时间</view>
            <view
              class="wheel-container"
              ref="startWheelRef"
              @touchstart="onWheelTouchStart($event, 'start')"
              @touchmove="onWheelTouchMove($event, 'start')"
              @touchend="onWheelTouchEnd($event, 'start')"
              @mousedown="onWheelMouseDown($event, 'start')"
            >
              <view class="wheel-scroll" :style="{ transform: `translateY(${startWheelOffset}px)` }">
                <view class="wheel-item empty"></view>
                <view
                  class="wheel-item"
                  v-for="(time, index) in timeSlots"
                  :key="'start-' + time"
                  :class="{
                    disabled: !isTimeAvailable(time),
                    selected: formData.startTime === time
                  }"
                  @click="selectStartTime(time)"
                >
                  {{ time }}
                </view>
                <view class="wheel-item empty"></view>
              </view>
              <view class="wheel-indicator"></view>
            </view>
          </view>

          <view class="wheel-separator">
            <text class="separator-line"></text>
            <text class="separator-text">至</text>
            <text class="separator-line"></text>
          </view>

          <view class="wheel-column">
            <view class="wheel-label">结束时间</view>
            <view
              class="wheel-container"
              ref="endWheelRef"
              @touchstart="onWheelTouchStart($event, 'end')"
              @touchmove="onWheelTouchMove($event, 'end')"
              @touchend="onWheelTouchEnd($event, 'end')"
              @mousedown="onWheelMouseDown($event, 'end')"
            >
              <view class="wheel-scroll" :style="{ transform: `translateY(${endWheelOffset}px)` }">
                <view class="wheel-item empty"></view>
                <view
                  class="wheel-item"
                  v-for="(time, index) in timeSlots"
                  :key="'end-' + time"
                  :class="{
                    disabled: !isEndTimeAvailable(time),
                    selected: formData.endTime === time
                  }"
                  @click="selectEndTime(time)"
                >
                  {{ time }}
                </view>
                <view class="wheel-item empty"></view>
              </view>
              <view class="wheel-indicator"></view>
            </view>
          </view>
        </view>

        <view class="time-summary" v-if="formData.startTime && formData.endTime">
          <AppIcon name="calendar" :size="20" class="summary-icon" />
          <text class="summary-text">{{ summaryText }}</text>
        </view>
      </view>

      <view class="form-section">
        <view class="section-header">
          <view class="section-title">备注信息</view>
          <view class="section-subtitle">选填，最多200字</view>
        </view>
        <textarea
          class="remark-input"
          v-model="formData.remark"
          placeholder="请输入备注信息，如需要女生、声音好听、技术好等"
          maxlength="200"
        ></textarea>
      </view>

      <view class="footer">
        <view class="footer-content">
          <view class="price-info">
            <text class="price-label">预算金额</text>
            <view class="price-value">
              <AppIcon name="coins" :size="20" class="price-coin" />
              <input
                class="price-input"
                type="number"
                inputmode="decimal"
                min="1"
                step="1"
                placeholder="0"
                v-model.number="formData.budget"
              />
            </view>
          </view>
          <button class="submit-btn" data-testid="publish-demand-submit" :disabled="!canSubmit || submitting" @click="submitDemand">
            <AppIcon v-if="submitting" name="refresh" :size="16" class="loading-icon" />
            {{ submitting ? '发布中…' : '发布需求' }}
          </button>
        </view>
        <view class="submit-hint" v-if="submitHint && !submitting">{{ submitHint }}</view>
        <view class="terms-checkbox" v-if="formData.serviceType === 'offline'">
          <label class="checkbox-label" @click="agreeTerms = !agreeTerms">
            <text class="checkbox-check" :class="{ checked: agreeTerms }"></text>
            <text class="checkbox-text">我已阅读并同意<a href="#" class="terms-link" @click.prevent.stop="showTerms">服务条款</a>和<a href="#" class="terms-link" @click.prevent.stop="showPrivacy">隐私政策</a></text>
          </label>
        </view>
      </view>
    </view>

    <!-- 选择位置：与聊天室「位置」弹窗保持一致（省/市/区/镇/街道级联） -->
    <CenterModal
      v-model="showLocationPicker"
      title="选择位置"
      placement="bottom"
      max-width="100%"
    >
      <template #header>
        <view class="location-head">
          <text class="location-head-title">选择位置</text>
          <text class="location-head-close" role="button" aria-label="关闭" @click="showLocationPicker = false">
            <AppIcon name="x" :size="18" />
          </text>
        </view>
      </template>

      <view class="location-body">
        <view class="location-picker">
          <view class="picker-row">
            <!-- H5 保留原生 select；App 没有浏览器 select，改 uni picker(selector) 回填同一字段 -->
            <select v-if="!isApp" v-model="selectedProvince" @change="onProvinceChange" class="location-select">
              <option value="">请选择省份</option>
              <option v-for="p in provinces" :key="p.code" :value="p.code">{{ p.name }}</option>
            </select>
            <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(provinces, '请选择省份')" :value="pickerIndex(provinces, selectedProvince)" @change="onProvincePick">
              <view class="location-select app-picker-value" :class="{ placeholder: !selectedProvince }">{{ nameByCode(provinces, selectedProvince, '请选择省份') }}</view>
            </picker>
          </view>
          <view class="picker-row">
            <select v-if="!isApp" v-model="selectedCity" @change="onCityChange" class="location-select">
              <option value="">请选择城市</option>
              <option v-for="c in cities" :key="c.code" :value="c.code">{{ c.name }}</option>
            </select>
            <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(cities, '请选择城市')" :value="pickerIndex(cities, selectedCity)" @change="onCityPick">
              <view class="location-select app-picker-value" :class="{ placeholder: !selectedCity }">{{ nameByCode(cities, selectedCity, '请选择城市') }}</view>
            </picker>
          </view>
          <view class="picker-row">
            <select v-if="!isApp" v-model="selectedDistrict" @change="onDistrictChange" class="location-select">
              <option value="">请选择区县</option>
              <option v-for="d in districts" :key="d.code" :value="d.code">{{ d.name }}</option>
            </select>
            <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(districts, '请选择区县')" :value="pickerIndex(districts, selectedDistrict)" @change="onDistrictPick">
              <view class="location-select app-picker-value" :class="{ placeholder: !selectedDistrict }">{{ nameByCode(districts, selectedDistrict, '请选择区县') }}</view>
            </picker>
          </view>
          <view class="picker-row">
            <select v-if="!isApp" v-model="selectedTown" class="location-select">
              <option value="">请选择乡镇</option>
              <option v-for="t in towns" :key="t.code" :value="t.code">{{ t.name }}</option>
            </select>
            <picker v-else class="picker-fill" mode="selector" :range="toPickerRange(towns, '请选择乡镇')" :value="pickerIndex(towns, selectedTown)" @change="onTownPick">
              <view class="location-select app-picker-value" :class="{ placeholder: !selectedTown }">{{ nameByCode(towns, selectedTown, '请选择乡镇') }}</view>
            </picker>
          </view>
          <view class="picker-row">
            <input v-model="selectedStreet" class="location-select" placeholder="请输入街道（可自定义）" />
          </view>
        </view>
      </view>

      <template #footer>
        <button class="modal-btn cancel" @click="showLocationPicker = false">取消</button>
        <button class="modal-btn confirm" @click="confirmLocation">确定</button>
      </template>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { useRouter } from '@/common/route'
import { getDemandRemainingMs } from '@/common/time'
import { demandService } from '@/services/demandService'
import gamesService from '@/services/gamesService'
import { resolveGameIcon } from '@/common/constants'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'
import { toast } from '../composables/useToast'
import { isApp, isH5 } from '../common/platform'
import { provinceList, cityData as chinaCityData } from '../data/china-regions'
import { streetData } from '../data/china-streets'

const router = useRouter()

const onlineGames = [
  { name: '王者荣耀', icon: 'gamepad' },
  { name: '和平精英', icon: 'crosshair' },
  { name: '英雄联盟', icon: 'swords' },
  { name: '永劫无间', icon: 'sword' },
  { name: '原神', icon: 'sparkles' },
  { name: '云顶之弈', icon: 'chess' },
  { name: '穿越火线', icon: 'crosshair' },
  { name: 'CS2', icon: 'target' }
]

const offlineGames = [
  { name: '狼人杀', icon: 'wolf' },
  { name: '剧本杀', icon: 'theater' },
  { name: '棋牌', icon: 'mahjong' },
  { name: '桌游', icon: 'dice' },
  { name: '密室逃脱', icon: 'lock' },
  { name: '真人CS', icon: 'medal' }
]

// 后台「服务分类」（/api/games/categories）下发线上/线下游戏；接口异常或为空时回落到下面的内置列表
const remoteGames = ref([])

const normalizeGames = (list) => list
  .map((item, index) => {
    const name = (item && (item.gameName || item.name)) || ''
    return {
      name,
      icon: resolveGameIcon(name, index),
      serviceType: item && item.serviceType === 'offline' ? 'offline' : 'online'
    }
  })
  .filter((game) => game.name)

const loadGames = async () => {
  try {
    const res = await gamesService.getCategories()
    const data = res && res.data !== undefined ? res.data : res
    const list = Array.isArray(data) ? data : ((data && data.list) || [])
    remoteGames.value = normalizeGames(list)
    ensureGameSelected()
  } catch (e) {
    // 分类接口失败不阻断发布：继续用内置列表
  }
}

const currentGames = computed(() => {
  const type = formData.serviceType === 'offline' ? 'offline' : 'online'
  const remote = remoteGames.value.filter((game) => game.serviceType === type)
  if (remote.length) return remote
  return type === 'offline' ? offlineGames : onlineGames
})

// 切换线上/线下或分类更新后，保证当前选中的游戏仍在列表里
function ensureGameSelected() {
  if (!currentGames.value.some((game) => game.name === formData.game)) {
    formData.game = currentGames.value[0] ? currentGames.value[0].name : ''
  }
}

// 时间轮盘颗粒度：09:00–23:00，每 15 分钟一档（改 TIME_STEP_MINUTES 即可调整到 5/30/60 分钟）
const TIME_START_MINUTES = 9 * 60
const TIME_END_MINUTES = 23 * 60
const TIME_STEP_MINUTES = 15
const DEFAULT_DURATION_SLOTS = Math.round(120 / TIME_STEP_MINUTES)

const padTime = (value) => String(value).padStart(2, '0')

const timeSlots = (() => {
  const slots = []
  for (let minutes = TIME_START_MINUTES; minutes <= TIME_END_MINUTES; minutes += TIME_STEP_MINUTES) {
    slots.push(padTime(Math.floor(minutes / 60)) + ':' + padTime(minutes % 60))
  }
  return slots
})()

// 'HH:mm' → 当天第几分钟，非法返回 -1
const slotToMinutes = (time) => {
  const parts = String(time || '').split(':')
  const hour = Number(parts[0])
  const minute = Number(parts[1])
  return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : -1
}

const WHEEL_ITEM_HEIGHT = 44

const formData = reactive({
  serviceType: 'online',
  game: '王者荣耀',
  dates: [],
  startTime: '',
  endTime: '',
  offlineLocation: '',
  budget: null,
  remark: ''
})

const agreeTerms = ref(false)

// 「选择位置」弹窗状态：与聊天室位置弹窗使用同一份省市区镇数据与交互
const showLocationPicker = ref(false)
const selectedProvince = ref('')
const selectedCity = ref('')
const selectedDistrict = ref('')
const selectedTown = ref('')
const selectedStreet = ref('')
const provinces = provinceList
const cityData = chinaCityData
const cities = ref([])
const districts = ref([])
const towns = ref([])

const openLocationPicker = () => {
  showLocationPicker.value = true
}

const onProvinceChange = () => {
  selectedCity.value = ''
  selectedDistrict.value = ''
  selectedTown.value = ''
  selectedStreet.value = ''
  cities.value = selectedProvince.value ? (cityData[selectedProvince.value] || []) : []
  districts.value = []
  towns.value = []
}

const onCityChange = () => {
  selectedDistrict.value = ''
  selectedTown.value = ''
  selectedStreet.value = ''
  const city = cities.value.find((c) => c.code === selectedCity.value)
  districts.value = city ? (city.districts || []) : []
  towns.value = []
}

// 选中区县后按需加载乡级数据（懒加载），街道类名称留给用户自由输入
const onDistrictChange = () => {
  selectedTown.value = ''
  selectedStreet.value = ''
  towns.value = []
  if (!selectedDistrict.value) return
  const names = (streetData && streetData[selectedDistrict.value]) || []
  towns.value = names
    .filter((n) => !n.endsWith('街道'))
    .map((n, i) => ({ code: 't' + i, name: n }))
}

// App 端没有浏览器 <select>：同一份省市数据用 uni picker(mode=selector) 回填
const toPickerRange = (list, placeholder) => [placeholder, ...((list || []).map((item) => item.name))]
const pickerIndex = (list, code) => {
  const index = (list || []).findIndex((item) => item.code === code)
  return index < 0 ? 0 : index + 1
}
const nameByCode = (list, code, placeholder) => ((list || []).find((item) => item.code === code) || {}).name || placeholder
const codeFromPicker = (list, value) => {
  const index = Number(value) || 0
  return index > 0 ? (((list || [])[index - 1] || {}).code || '') : ''
}
const onProvincePick = (e) => {
  selectedProvince.value = codeFromPicker(provinces, e.detail.value)
  onProvinceChange()
}
const onCityPick = (e) => {
  selectedCity.value = codeFromPicker(cities.value, e.detail.value)
  onCityChange()
}
const onDistrictPick = (e) => {
  selectedDistrict.value = codeFromPicker(districts.value, e.detail.value)
  onDistrictChange()
}
const onTownPick = (e) => {
  selectedTown.value = codeFromPicker(towns.value, e.detail.value)
}

// 确定后把省市区镇街道拼接成完整服务地点
const confirmLocation = () => {
  const provinceName = nameByCode(provinces, selectedProvince.value, '')
  const cityName = nameByCode(cities.value, selectedCity.value, '')
  const districtName = nameByCode(districts.value, selectedDistrict.value, '')
  const townName = nameByCode(towns.value, selectedTown.value, '')
  const streetName = selectedStreet.value.trim()
  // 直辖市/特别行政区 city 与 province 同名，去掉重复的 city
  const addressParts = [provinceName]
  if (cityName && cityName !== provinceName) addressParts.push(cityName)
  if (districtName) addressParts.push(districtName)
  if (townName) addressParts.push(townName)
  if (streetName) addressParts.push(streetName)
  const address = addressParts.join(' ')
  if (!address) {
    toast.error('请选择服务地点')
    return
  }
  formData.offlineLocation = address
  showLocationPicker.value = false
}

const startWheelRef = ref(null)
const endWheelRef = ref(null)
const startWheelOffset = ref(0)
const endWheelOffset = ref(0)
const startTouchState = ref({ startY: 0, startOffset: 0 })
const endTouchState = ref({ startY: 0, startOffset: 0 })
const isScrolling = ref({ start: false, end: false })
const isDragging = ref(false)
const dragType = ref(null)

const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const monthLabels = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']

const currentYear = ref(new Date().getFullYear())
const currentMonth = ref(new Date().getMonth())

const changeMonth = (delta) => {
  currentMonth.value += delta
  if (currentMonth.value > 11) {
    currentMonth.value = 0
    currentYear.value++
  } else if (currentMonth.value < 0) {
    currentMonth.value = 11
    currentYear.value--
  }
  // 重新生成日期数据，否则切换月份只改了标题、日历格子仍是旧月份
  availableDates.value = generateDates()
}

// 按本地时区格式化为 YYYY-MM-DD，避免 toISOString 转 UTC 导致日期整体偏移一天
const formatDate = (date) => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const generateDates = () => {
  const dates = []
  const year = currentYear.value
  const month = currentMonth.value
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const daysInMonth = lastDay.getDate()
  const startDayOfWeek = firstDay.getDay()
  const prevMonthLastDay = new Date(year, month, 0).getDate()
  const todayStr = formatDate(new Date())
  let lastMonthLabel = -1
  for (let i = 0; i < startDayOfWeek; i++) {
    const day = prevMonthLastDay - startDayOfWeek + 1 + i
    const date = new Date(year, month - 1, day)
    dates.push({
      value: formatDate(date),
      day: day,
      week: weekDays[date.getDay()],
      disabled: true,
      showMonth: false,
      monthLabel: ''
    })
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d)
    const dateStr = formatDate(date)
    dates.push({
      value: dateStr,
      day: d,
      week: weekDays[date.getDay()],
      disabled: dateStr < todayStr,
      showMonth: month !== lastMonthLabel,
      monthLabel: monthLabels[month]
    })
    lastMonthLabel = month
  }
  if (dates.length < 42) {
    const remaining = 42 - dates.length
    for (let i = 1; i <= remaining; i++) {
      const date = new Date(year, month + 1, i)
      dates.push({
        value: formatDate(date),
        day: i,
        week: weekDays[date.getDay()],
        disabled: true,
        showMonth: false,
        monthLabel: ''
      })
    }
  }
  return dates
}

const calendarStartOffset = computed(() => {
  if (availableDates.value.length === 0) return 0
  const firstDate = new Date(availableDates.value[0].value)
  return firstDate.getDay()
})

const availableDates = ref(generateDates())

// 本地日期解析（'2026-11-01' → Date，避免 UTC 偏移）
const parseLocalDay = (value) => {
  const parts = String(value || '').split('-').map(Number)
  if (parts.length !== 3 || parts.some((item) => !Number.isFinite(item))) return null
  return new Date(parts[0], parts[1] - 1, parts[2])
}

const calculatedDuration = computed(() => {
  const startMinutes = slotToMinutes(formData.startTime)
  const endMinutes = slotToMinutes(formData.endTime)
  if (startMinutes < 0 || endMinutes < 0) return 0

  // 多选日期时按首末日期视为一张跨天连续单：首日 startTime → 末日 endTime
  const dates = formData.dates
  let dayDiff = 0
  if (dates.length > 1) {
    const first = parseLocalDay(dates[0])
    const last = parseLocalDay(dates[dates.length - 1])
    if (!first || !last) return 0
    dayDiff = Math.round((last.getTime() - first.getTime()) / 86400000)
  }

  const totalMinutes = dayDiff * 1440 + (endMinutes - startMinutes)
  // 返回小时数，支持 15 分钟粒度（09:00–09:15 = 0.25 小时）
  return totalMinutes > 0 ? Math.round((totalMinutes / 60) * 100) / 100 : 0
})

const shortDate = (value) => String(value || '').slice(5)

const summaryText = computed(() => {
  if (!formData.startTime || !formData.endTime) return ''
  const dates = formData.dates
  if (dates.length > 1) {
    return `开始 ${shortDate(dates[0])} ${formData.startTime} · 结束 ${shortDate(dates[dates.length - 1])} ${formData.endTime}，共 ${calculatedDuration.value} 小时`
  }
  return `已选择 ${formData.startTime} - ${formData.endTime}，共 ${calculatedDuration.value} 小时`
})

// 预算金额完全由用户输入（平台不预填、不估算），保留两位小数
const totalPrice = computed(() => {
  const value = Number(formData.budget)
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0
})

const timeToIndex = (time) => {
  return timeSlots.indexOf(time)
}

const indexToTime = (index) => {
  if (index < 0 || index >= timeSlots.length) return ''
  return timeSlots[index]
}

const snapToItem = (offset, type) => {
  const index = Math.round(-offset / WHEEL_ITEM_HEIGHT)
  const clampedIndex = Math.max(0, Math.min(timeSlots.length - 1, index))
  const snappedOffset = -clampedIndex * WHEEL_ITEM_HEIGHT

  if (type === 'start') {
    startWheelOffset.value = snappedOffset
    formData.startTime = indexToTime(clampedIndex)
  } else {
    endWheelOffset.value = snappedOffset
    formData.endTime = indexToTime(clampedIndex)
  }
}

const onWheelTouchStart = (event, type) => {
  const touch = event.touches[0]
  event.preventDefault()

  if (type === 'start') {
    startTouchState.value = { startY: touch.clientY, startOffset: startWheelOffset.value }
    isScrolling.value.start = true
  } else {
    endTouchState.value = { startY: touch.clientY, startOffset: endWheelOffset.value }
    isScrolling.value.end = true
  }
}

const onWheelTouchMove = (event, type) => {
  const touch = event.touches[0]
  event.preventDefault()

  const deltaY = touch.clientY - (type === 'start' ? startTouchState.value.startY : endTouchState.value.startY)
  const startOffset = type === 'start' ? startTouchState.value.startOffset : endTouchState.value.startOffset
  const newOffset = startOffset + deltaY

  const maxOffset = 0
  const minOffset = -(timeSlots.length - 1) * WHEEL_ITEM_HEIGHT
  const clampedOffset = Math.max(minOffset, Math.min(maxOffset, newOffset))

  if (type === 'start') {
    startWheelOffset.value = clampedOffset
  } else {
    endWheelOffset.value = clampedOffset
  }
}

const onWheelTouchEnd = (event, type) => {
  event.preventDefault()
  isScrolling.value[type] = false

  const currentOffset = type === 'start' ? startWheelOffset.value : endWheelOffset.value
  snapToItem(currentOffset, type)
}

const onWheelMouseDown = (event, type) => {
  // PC 鼠标拖拽是 H5 专属交互：App 端不注册 DOM 监听，触摸拖动仍走 touch 分支
  if (!isH5) return
  event.preventDefault()
  isDragging.value = true
  dragType.value = type

  if (type === 'start') {
    startTouchState.value = { startY: event.clientY, startOffset: startWheelOffset.value }
  } else {
    endTouchState.value = { startY: event.clientY, startOffset: endWheelOffset.value }
  }

  document.addEventListener('mousemove', onWheelMouseMove)
  document.addEventListener('mouseup', onWheelMouseUp)
}

const onWheelMouseMove = (event) => {
  if (!isDragging.value || !dragType.value) return

  const deltaY = event.clientY - (dragType.value === 'start' ? startTouchState.value.startY : endTouchState.value.startY)
  const startOffset = dragType.value === 'start' ? startTouchState.value.startOffset : endTouchState.value.startOffset
  const newOffset = startOffset + deltaY

  const maxOffset = 0
  const minOffset = -(timeSlots.length - 1) * WHEEL_ITEM_HEIGHT
  const clampedOffset = Math.max(minOffset, Math.min(maxOffset, newOffset))

  if (dragType.value === 'start') {
    startWheelOffset.value = clampedOffset
  } else {
    endWheelOffset.value = clampedOffset
  }
}

const onWheelMouseUp = (event) => {
  if (!isDragging.value || !dragType.value) return

  event.preventDefault()
  isDragging.value = false

  const currentOffset = dragType.value === 'start' ? startWheelOffset.value : endWheelOffset.value
  snapToItem(currentOffset, dragType.value)
  dragType.value = null

  // App 端没有注册 mousemove/mouseup，触摸分支不需要退订 DOM 监听
  if (isH5) {
    document.removeEventListener('mousemove', onWheelMouseMove)
    document.removeEventListener('mouseup', onWheelMouseUp)
  }
}

// 日期支持多选，维护按时间升序排列的数组，便于提交时按顺序逐条发布
const toggleDate = (value) => {
  const index = formData.dates.indexOf(value)
  if (index > -1) {
    formData.dates.splice(index, 1)
    return
  }
  formData.dates.push(value)
  formData.dates.sort()
}

const isTimeAvailable = (time) => {
  if (!formData.dates.length) return true
  // 仅当天需要排除已过去的时间点，其它日期全部可选
  const now = new Date()
  if (formData.dates.includes(formatDate(now))) {
    const [h, m] = time.split(':').map(Number)
    const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m)
    return slot.getTime() > now.getTime()
  }
  return true
}

const isEndTimeAvailable = (time) => {
  if (!formData.startTime) return true
  // 跨天单（多选日期）结束时刻落在最后一天，可以早于开始时刻（如 20:00 → 次日 09:00）
  if (formData.dates.length > 1) return true
  // 单日单：结束时间只需晚于开始时间即可；开始时间已校验过是否在「今天」的未来，
  // 因此无需再逐个校验中间时段，否则选今天时会出现所有结束时间都被禁用的情况
  return timeToIndex(time) > timeToIndex(formData.startTime)
}

const selectStartTime = (time) => {
  if (!isTimeAvailable(time)) return
  const index = timeToIndex(time)
  startWheelOffset.value = -index * WHEEL_ITEM_HEIGHT
  formData.startTime = time
}

const selectEndTime = (time) => {
  if (!isEndTimeAvailable(time)) return
  const index = timeToIndex(time)
  endWheelOffset.value = -index * WHEEL_ITEM_HEIGHT
  formData.endTime = time
}

watch(() => formData.startTime, (newVal) => {
  if (newVal && formData.endTime) {
    // 跨天单的结束时刻落在最后一天，可以早于开始时刻（如 20:00 → 次日 09:00）
    if (formData.dates.length > 1) return
    const startIndex = timeToIndex(newVal)
    const endIndex = timeToIndex(formData.endTime)
    if (endIndex <= startIndex) {
      // 结束时间至少比开始时间晚一档（15 分钟）
      const newEndIndex = startIndex + 1
      if (newEndIndex < timeSlots.length) {
        selectEndTime(timeSlots[newEndIndex])
      }
    }
  }
})

// 选中日期变化后重新校验已选时间：若今天在所选日期中、且已选时段已过去，
// 自动顺延到最近的可约时段，并按原时长（不足 2 小时时补到 2 小时）重设结束时间
const normalizeTimeRange = () => {
  const firstIndex = timeSlots.findIndex((time) => isTimeAvailable(time))
  if (firstIndex < 0) return
  // 今天只剩最后一档可用，凑不出完整时段，保持原值由发布按钮禁用兜底
  if (firstIndex >= timeSlots.length - 1) return

  let startIndex = timeToIndex(formData.startTime)
  if (startIndex < firstIndex) startIndex = firstIndex

  let endIndex = timeToIndex(formData.endTime)
  // 跨天单保留用户已选结束时刻（可早于开始时刻），只兜底非法档位
  if (formData.dates.length > 1) {
    if (endIndex < 0) endIndex = Math.min(startIndex + DEFAULT_DURATION_SLOTS, timeSlots.length - 1)
  } else if (endIndex <= startIndex) {
    endIndex = Math.min(startIndex + DEFAULT_DURATION_SLOTS, timeSlots.length - 1)
  }

  formData.startTime = timeSlots[startIndex]
  formData.endTime = timeSlots[endIndex]
  startWheelOffset.value = -startIndex * WHEEL_ITEM_HEIGHT
  endWheelOffset.value = -endIndex * WHEEL_ITEM_HEIGHT
}

watch(() => formData.dates.join(','), () => normalizeTimeRange())
watch(() => formData.serviceType, () => ensureGameSelected())

// 还缺哪些项：既用于按钮可用态，也直接告诉用户为什么发不出去。
// 原来按钮禁用时只是灰色不可点，页面没有任何提示，用户点几下毫无反应
const missingFields = computed(() => {
  const missing = []
  if (!formData.serviceType) missing.push('服务类型')
  if (!formData.game) missing.push('游戏')
  if (!formData.dates.length) missing.push('日期')
  if (!formData.startTime || !isTimeAvailable(formData.startTime)) missing.push('开始时间')
  if (!formData.endTime || !isEndTimeAvailable(formData.endTime)) missing.push('结束时间')
  if (!(totalPrice.value > 0)) missing.push('预算金额')
  if (formData.serviceType === 'offline' && !formData.offlineLocation) missing.push('服务地点')
  if (formData.serviceType === 'offline' && !agreeTerms.value) missing.push('服务条款')
  return missing
})

const canSubmit = computed(() => missingFields.value.length === 0 && calculatedDuration.value > 0)

const submitHint = computed(() => (missingFields.value.length ? `还需填写：${missingFields.value.join('、')}` : ''))

const showTerms = () => {
  toast.info('服务条款：\n1. 用户需遵守平台规则\n2. 禁止违法违规行为\n3. 保护个人隐私信息')
}

const showPrivacy = () => {
  toast.info('隐私政策：\n1. 我们保护你的个人信息\n2. 不会泄露给第三方\n3. 仅用于服务匹配')
}

const submitting = ref(false)

const submitDemand = async () => {
  if (!canSubmit.value || submitting.value) return

  // 页面长时间停留跨天后所选日期可能已过期，提交前用毫秒级剩余窗口再兜底校验一次
  if (getDemandRemainingMs(formData.dates) <= 0) {
    toast.error('所选日期已过期，请重新选择日期')
    return
  }

  submitting.value = true

  // 多选日期合并为一张跨天连续单：首日为开始日期，末日为结束日期，服务端按分钟计算时长
  const dates = [...formData.dates]
  const payload = {
    serviceType: formData.serviceType,
    game: formData.game,
    date: dates[0],
    endDate: dates[dates.length - 1],
    startTime: formData.startTime,
    endTime: formData.endTime,
    budget: totalPrice.value,
    remark: formData.remark,
    offlineLocation: formData.serviceType === 'offline' ? formData.offlineLocation : ''
  }

  if (import.meta.env.DEV) console.log('发布需求:', payload)

  try {
    const result = await demandService.createDemand(payload)

    // 请求层已把 201 Created 归一为 code 200（见 common/common.js），这里必须同时接受 0/200，
    // 否则需求已落库却弹「发布失败」，用户重试会重复发布。
    if (result && (result.code === 0 || result.code === 200)) {
      toast.success('需求发布成功')
      router.back()
    } else {
      toast.error((result && result.message) || '发布失败，请稍后重试')
    }
  } catch (error) {
    console.error('发布需求异常:', error)
    toast.error('发布失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  loadGames()

  const defaultStartIndex = 0
  // 默认时段 09:00–11:00（2 小时 = 8 档，每档 15 分钟）
  const defaultEndIndex = DEFAULT_DURATION_SLOTS
  startWheelOffset.value = -defaultStartIndex * WHEEL_ITEM_HEIGHT
  endWheelOffset.value = -defaultEndIndex * WHEEL_ITEM_HEIGHT
  formData.startTime = timeSlots[defaultStartIndex]
  formData.endTime = timeSlots[defaultEndIndex]

  // 日期默认不选中：日历首格通常是上一月的灰色占位（不可选），
  // 自动选中会导致提交一个过去日期；由用户自行点选（支持多选）
})
</script>

<style scoped>
/* 导航结构由 NavBar 提供，本页无需额外导航样式 */
.content {
  padding: var(--space-md) var(--page-gutter) 0;
  padding-top: 12px;
  padding-bottom: 40px;
}

.form-section {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin: 12px 0 0;
  font-size: 12px;
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: #1a1a1a;
  margin-bottom: 12px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.section-subtitle {
  font-size: 12px;
  color: var(--text-muted);
}

.type-options {
  display: flex;
  gap: 12px;
}

.type-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  background: var(--surface-sunken, #f8f8f8);
  border-radius: 12px;
  border: 2px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
}

.type-item.active {
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.1), rgba(118, 75, 162, 0.1));
  border-color: var(--color-primary);
}

.type-icon {
  display: inline-flex;
}

.type-name {
  font-size: 14px;
  color: var(--text-primary);
}


.offline-warning {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--color-warning-soft, #fffbe6);
  border-radius: 8px;
  border: 1px solid var(--color-warning-soft, #ffe58f);
}

.warning-icon {
  flex-shrink: 0;
}

.warning-text {
  font-size: 13px;
  color: var(--color-warning);
}

.game-options {
  /* 固定四列：flex 布局下末行不足 4 个时会被 flex:1 拉成半屏宽，
     改用 grid 后每格始终占 1/4 宽，6 个游戏就是 4 + 2 对齐排布 */
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.game-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  /* 四列布局下横向内边距过大把四个字挤成两行，收到 8px 保证「王者荣耀」单行 */
  padding: 14px 8px;
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  border: 2px solid var(--border);
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard),
    transform var(--duration-base) var(--ease-standard);
}

.game-item:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
}

.game-item.active {
  background: var(--gradient-primary);
  color: white;
  border-color: var(--color-primary);
  transform: translateY(-2px);
}

.game-icon {
  display: inline-flex;
}

.game-name {
  font-size: 12px;
  font-weight: 500;
  text-align: center;
  color: var(--text-secondary, #444444);
  /* 四字游戏名不允许在中间断行（320 窄屏 4 列时保持单行） */
  white-space: nowrap;
  max-width: 100%;
}

.game-item.active .game-name {
  color: white;
}

/* 服务地点触发行：点击打开「选择位置」弹窗 */
.location-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  background: var(--surface-sunken, #f7f8fa);
  border: 1px solid var(--divider);
  border-radius: 12px;
  cursor: pointer;
}

.location-trigger-icon {
  flex: none;
  color: var(--color-primary);
}

.location-trigger-text {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-trigger-text.placeholder {
  color: var(--text-muted);
}

.location-trigger-arrow {
  flex: none;
  color: var(--text-hint);
}

/* 「选择位置」底部抽屉布局：标题居中 + 关闭按钮靠右 */
.location-head {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.location-head-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-primary);
}

.location-head-close {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  color: var(--text-muted);
  cursor: pointer;
}

/* 内边距由 CenterModal 的 .modal-body 提供，这里不再叠加，避免左右留白过大 */
.location-body {
  padding: 0;
}

.location-picker {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.picker-row {
  display: flex;
}

.location-select {
  flex: 1;
  height: 44px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  font-size: 14px;
  background: var(--surface, #fff);
  box-sizing: border-box;
}

/* App 端 uni picker 在 flex 行里需要显式占满宽度，否则触发区按文字宽度收缩 */
.picker-fill {
  flex: 1;
}

/* App 端 uni picker 触发区：沿用 .location-select 外观，文字需垂直居中 */
.app-picker-value {
  display: flex;
  align-items: center;
  color: var(--text-primary);
}

.app-picker-value.placeholder {
  color: var(--text-muted);
}

/* 底部操作条由 CenterModal 的 #footer 插槽排版，这里只留按钮本身 */
.modal-btn {
  flex: 1;
  height: 48px;
  /* uni-button 默认 line-height 约 2.56em + 左右 padding，固定高度下文字会被顶到上沿 */
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
  font-size: var(--font-lg);
  font-weight: 600;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.modal-btn.cancel {
  color: var(--text-secondary);
  background: var(--surface-sunken, #f2f3f7);
}

.modal-btn.confirm {
  color: #fff;
  background: var(--gradient-primary);
  box-shadow: var(--shadow-primary-btn);
}

.modal-btn:active {
  opacity: 0.7;
}

.calendar-container {
  background: var(--card-bg, #fff);
  border-radius: 12px;
  padding: 16px;
  border: 1px solid var(--divider);
}

.calendar-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  padding-bottom: 0;
  border-bottom: 1px solid var(--divider);
  height: 50px;
}

.nav-arrow {
  /* 月份切换热区 44px */
  width: 44px;
  height: 44px;
  border: none;
  background: var(--surface-sunken, #f2f3f7);
  border-radius: 50%;
  font-size: var(--font-xl);
  color: var(--text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: manipulation;
  transition: all 0.2s;
}

.nav-arrow:hover {
  background: var(--color-primary);
  color: #fff;
}

.nav-date {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.calendar-header {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--divider);
}

.calendar-weekday {
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
  font-weight: 500;
  padding: 8px 0;
}

.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.calendar-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 8px 5px;
  background: var(--surface-sunken, #f8f8f8);
  border-radius: 10px;
  border: 2px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
  /* 七列等分：宽度跟随列宽，高度固定保证整行整齐。
     原来写死 50px 宽会让 320 宽机型整行超出约 109px（页面出现横向滚动） */
  width: 100%;
  height: 50px;
  min-height: 0;
  box-sizing: border-box;
}

.calendar-cell.other {
  background: transparent;
  color: var(--text-hint);
  cursor: default;
}

.calendar-cell.other .calendar-day {
  color: var(--text-hint);
}

.calendar-cell:not(.other):hover {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft, #f0f0ff);
}

.calendar-cell.active {
  background: var(--gradient-primary);
  color: white;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.calendar-cell.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.calendar-day {
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
}

.calendar-cell.active .calendar-day {
  color: white;
}

.calendar-month {
  font-size: 12px;
  line-height: 1.2;
  color: var(--text-muted);
  margin-top: 2px;
}

.calendar-cell.active .calendar-month {
  color: rgba(255, 255, 255, 0.8);
}

.time-wheel-picker {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: var(--space-md);
  background: var(--card-bg, #fff);
  border-radius: 12px;
  height: 180px;
  border: 1px solid var(--divider);
}

.wheel-column {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.wheel-label {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 10px;
  font-weight: 500;
}

.wheel-container {
  position: relative;
  width: 100%;
  height: 132px;
  overflow: hidden;
  border-radius: 12px;
  background: var(--surface-sunken, #fafafa);
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
}

.wheel-container::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 44px;
  transform: translateY(-50%);
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.1), rgba(118, 75, 162, 0.1));
  border-top: 1px solid rgba(102, 126, 234, 0.2);
  border-bottom: 1px solid rgba(102, 126, 234, 0.2);
  pointer-events: none;
}

.wheel-scroll {
  transition: transform 0.1s ease-out;
}

.wheel-item {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.2s;
}

.wheel-item.empty {
  cursor: default;
}

.wheel-item:hover:not(.empty) {
  color: var(--color-primary);
  font-weight: 500;
}

.wheel-item.selected {
  font-size: var(--font-xl);
  font-weight: 700;
  color: var(--color-primary);
  text-shadow: 0 0 10px rgba(102, 126, 234, 0.3);
}

.wheel-item.disabled {
  opacity: 0.35;
  cursor: not-allowed;
  pointer-events: none;
}

.wheel-indicator {
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 44px;
  margin-top: -22px;
  pointer-events: none;
  border-top: 1px solid var(--color-primary);
  border-bottom: 1px solid var(--color-primary);
  background: rgba(102, 126, 234, 0.05);
}

.wheel-separator {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 0 4px;
}

.separator-line {
  width: 20px;
  height: 1px;
  background: #ddd;
}

.separator-text {
  font-size: 14px;
  color: var(--text-muted);
  padding: 8px 0;
}

.time-summary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
  padding: 12px;
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.08), rgba(118, 75, 162, 0.08));
  border-radius: 10px;
}

.time-summary .summary-icon {
  display: inline-flex;
}

.time-summary .summary-text {
  font-size: var(--font-xl);
  color: var(--color-primary);
  font-weight: 500;
}

.remark-input {
  width: 100%;
  height: 100px;
  padding: 16px;
  background: var(--surface-sunken, #fafafa);
  border: var(--card-border, 1px solid var(--border));
  border-radius: var(--card-radius, 12px);
  font-size: var(--font-base);
  resize: none;
  box-sizing: border-box;
  transition: all 0.25s;
  outline: none;
  line-height: 1.5;
}

.remark-input:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 4px rgba(102, 126, 234, 0.12);
  background: var(--surface, #fff);
}

.remark-input::placeholder {
  color: var(--text-hint);
}

.footer {
  padding: 20px;
  padding-bottom: calc(20px + env(safe-area-inset-bottom, 0));
  background: var(--surface, #fff);
  border-radius: 0px;
  margin-top: 20px;
}

.terms-checkbox {
  margin-top: 12px;
}

.checkbox-label {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  height: 20px;
  padding-top: 1px;
  margin-top: -4px;
  margin-bottom: -5px;
  cursor: pointer;
  user-select: none;
}

.checkbox-check {
  width: 16px;
  height: 16px;
  margin-top: -3px;
  border: 2px solid var(--border-strong);
  border-radius: 4px;
  flex-shrink: 0;
  transition: all 0.2s;
  position: relative;
  top: 2px;
}

.checkbox-check.checked {
  background: var(--gradient-primary);
  border-color: var(--color-primary);
}

.checkbox-check.checked::after {
  content: '✓';
  position: absolute;
  top: -2px;
  left: 2px;
  color: white;
  font-size: 12px;
  font-weight: bold;
}

.checkbox-text {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.4;
}

.terms-link {
  color: var(--color-primary);
  text-decoration: underline;
}

.terms-link:hover {
  color: var(--color-primary-end);
}

.terms-link:hover {
  color: var(--color-primary-end);
}

.footer-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  max-width: 650px;
  margin: 0 auto;
  width: 100%;
  box-sizing: border-box;
  font-size: var(--font-base);
}

.price-info {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-left: 16px;
  padding-right: 16px;
  padding-top: 10px;
  padding-bottom: 10px;
  /* 原 margin-left: -52px 是配合旧版按钮负边距的对称写法，
     会让预算卡在窄屏下整体越出屏幕左缘（320px 实测左溢出 20px） */
  margin-left: 0;
  background: var(--color-price-soft-bg, #fff5f5);
  border-radius: 12px;
  border: 1px solid var(--color-price-soft-border, #ffe0e0);
  flex: 1;
  min-width: 0;
  min-height: 70px;
  box-sizing: border-box;
}

.price-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.price-value {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 24px;
  font-weight: bold;
  color: var(--color-danger);
  min-width: 0;
  white-space: nowrap;
}

.price-coin {
  color: var(--color-warning);
  flex-shrink: 0;
}

/* 预算金额可手动修改：H5 下 input 被编译为 uni-input，需显式高度并透传到内层原生输入框 */
.price-input {
  flex: 1;
  min-width: 0;
  /* 预算输入热区 44px */
  height: 44px;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 24px;
  font-weight: bold;
  color: var(--color-danger);
  outline: none;
}

.price-input :deep(.uni-input-input) {
  height: 44px;
  padding: 0;
  font-size: 24px;
  font-weight: bold;
  color: var(--color-danger);
  text-align: left;
  -webkit-appearance: none;
  appearance: none;
}

.price-input :deep(.uni-input-placeholder) {
  font-size: 24px;
  font-weight: 400;
  color: var(--text-muted);
}

.submit-btn {
  /* 满宽主按钮统一走 0.8 缩放口径（与卡密/反馈等页一致）：
     不整体 zoom，只按 --ui-scale 缩高度（内边距）与字号，保证宽度仍满栏 */
  padding: calc(16px * var(--ui-scale)) calc(48px * var(--ui-scale));
  /* 原 margin-right: -52px 会让按钮在任意宽度下都超出页面右边缘约 20px
     （320 / 360 / 390 / 430 实测横向溢出 17–20px），这里回到正常盒内对齐 */
  margin-left: 0;
  margin-right: 0;
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 10px;
  font-size: calc(var(--font-lg) * var(--ui-scale));
  font-weight: 800;
  cursor: pointer;
  transition: all 0.3s;
  box-shadow: 0 4px 16px rgba(102, 126, 234, 0.4);
  flex-shrink: 0;
}

/* H5 下 <button> 编译成 uni-button 自定义元素，原生 :disabled 伪类不生效，
   禁用时按钮仍是可点击的紫色渐变（用户以为能发、点了又没反应）。
   这里同时覆盖 H5 的 [disabled="true"] 属性与原生 button 的 :disabled */
.submit-btn[disabled="true"],
.submit-btn:disabled {
  background: var(--surface-sunken, #e0e0e0);
  background-image: none;
  color: var(--text-muted);
  cursor: not-allowed;
  box-shadow: none;
}

.submit-btn:not(:disabled):not([disabled="true"]):hover {
  transform: scale(1.02);
  box-shadow: 0 4px 15px rgba(102, 126, 234, 0.4);
}

.submit-btn:not(:disabled):not([disabled="true"]):active {
  transform: scale(0.97);
}

/* 缺项提示：解释按钮为什么不可用，填齐后自动消失 */
.submit-hint {
  margin-top: 8px;
  text-align: center;
  font-size: 12px;
  line-height: 1.4;
  color: var(--text-muted);
}

.loading-icon {
  margin-right: 8px;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 窄屏（≤389，覆盖 320 / 360 / 375）收紧内边距，避免表单块和日期格子被挤压 */
@media screen and (max-width: 389px) {
  .header {
    padding: 10px 12px;
  }

  .content {
    padding: 12px;
    padding-top: 12px;
    padding-bottom: 100px;
  }

  .form-section {
    padding: 14px;
    border-radius: 12px;
  }

  /* 窄屏收紧发布按钮左右内边距，给左侧预算卡留出可读宽度 */
  .submit-btn {
    padding: calc(16px * var(--ui-scale)) calc(24px * var(--ui-scale));
  }

  .type-item {
    padding: 12px;
  }

  .game-item {
    padding: 10px 6px;
  }

  .calendar-cell {
    padding: 8px 4px;
  }

  .wheel-container {
    height: 160px;
  }

  .submit-btn {
    padding: calc(12px * var(--ui-scale)) calc(28px * var(--ui-scale));
    font-size: calc(var(--font-base) * var(--ui-scale));
  }

  .price-value {
    font-size: var(--font-xl);
  }
}

/* 320 极窄屏：游戏宫格从 4 列降为 3 列，四字游戏名才能完整单行展示 */
@media screen and (max-width: 359px) {
  .game-options {
    gap: 10px;
  }

  .game-item {
    min-width: calc(33.333% - 8px);
    padding: 12px 8px;
  }
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media screen and (min-width: 768px) {
  .content {
    padding: 12px 0 40px;
  }

  .header {
    left: 50%;
    transform: translateX(-50%);
  }

  .footer {
    margin: 20px 0;
    border-radius: 20px;
  }

  .publish-demand-page {
    padding-bottom: 40px;
  }
}
/* #endif */

/* 手机端日历：去掉左右内边距与列间距，放大 7 列日期格。 */
@media screen and (max-width: 767px) {
  .calendar-container {
    padding-left: 0;
    padding-right: 0;
    /* 借 2px 卡片内边距给日期格：360 宽从 43 提升到 44，达到触屏热区 */
    margin-left: -2px;
    margin-right: -2px;
  }

  .calendar-header,
  .calendar-grid {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0;
  }

  .calendar-cell {
    padding: 8px 2px;
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--divider);
  }

  .calendar-weekday {
    padding: 6px 0;
  }
}

/* 移动端区块标题统一 14px */
@media screen and (max-width: 767px) {
  .section-title {
    font-size: var(--font-base);
  }
}

/* 320 极窄屏：7 列 × 44px = 308px，超出卡片宽度时允许日历横向滑动。
   头部与日期网格放在同一个滚动容器内，滑动时星期与日期始终对齐。 */
@media screen and (max-width: 359px) {
  .calendar-scroll {
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    touch-action: pan-x;
  }

  .calendar-scroll::-webkit-scrollbar {
    display: none;
  }

  .calendar-header,
  .calendar-grid {
    grid-template-columns: repeat(7, 44px);
    min-width: 308px;
  }
}
</style>
