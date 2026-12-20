<template>
  <view class="reserve-modal" v-if="visible" @click.self="close">
    <view class="modal-mask" @click="close"></view>
    <view class="modal-container">
      <view class="modal-header">
        <view class="header-left">
          <SafeImage mode="scaleToFill" class="avatar" :src="companion.avatar" :fallback="companion.name || '搭子'" />
          <view class="info">
            <view class="name">{{ companion.name }}</view>
            <view class="game">{{ companion.game }}</view>
          </view>
        </view>
        <text class="close-btn" @click="close"><AppIcon name="x" :size="16" /></text>
      </view>

      <view class="modal-body">
        <!-- 服务类型 -->
        <view class="section">
          <view class="section-title">服务类型</view>
          <view class="type-options">
            <view
              class="type-item"
              :class="{ active: formData.serviceType === 'online', disabled: companion.onlineService !== true }"
              @click="companion.onlineService === true && (formData.serviceType = 'online')"
            >
              <AppIcon class="type-icon" name="monitor" :size="28" />
              <text class="type-name">线上搭子</text>
              <text class="type-badge" v-if="companion.onlineService === true">已开通</text>
              <text class="type-badge disabled" v-else>未开通</text>
            </view>
            <view
              class="type-item"
              :class="{ active: formData.serviceType === 'offline', disabled: !companion.offlineService }"
              @click="companion.offlineService && (formData.serviceType = 'offline')"
            >
              <AppIcon class="type-icon" name="map-pin" :size="28" />
              <text class="type-name">线下搭子</text>
              <text class="type-badge" v-if="companion.offlineService">已开通</text>
              <text class="type-badge disabled" v-else>未开通</text>
            </view>
          </view>
        </view>

        <!-- 游戏选择 -->
        <view class="section">
          <view class="section-title">选择游戏</view>
          <view class="game-options">
            <view
              class="game-item"
              :class="{ active: formData.game === game.name }"
              v-for="game in currentGames"
              :key="game.name"
              @click="formData.game = game.name"
            >
              <AppIcon class="game-icon" :name="game.icon" :size="36" />
              <text class="game-name">{{ game.name }}</text>
            </view>
          </view>
          <view class="offline-location" v-if="formData.serviceType === 'offline' && companion.offlineService">
            <view class="location-header">
              <AppIcon class="location-icon" name="map-pin" :size="20" />
              <text class="location-title">选择服务地点</text>
            </view>

            <view class="location-actions">
              <button class="location-btn locate-btn" @click="getCurrentLocation">
                <AppIcon class="btn-icon" name="map-pin" :size="16" />
                <text class="btn-text">{{ locating ? '定位中…' : '定位当前位置' }}</text>
              </button>
            </view>

            <view class="location-detail">
              <view class="detail-label">详细地址</view>
              <view class="detail-input-wrapper" :class="{ active: isCustomLocation }">
                <input name="customLocation"
                  type="text"
                  v-model="customLocation"
                  placeholder="请输入详细地址"
                  class="detail-input"
                  @input="onCustomLocationInput"
                  @focus="isCustomLocation = true"
                />
              </view>
            </view>

            <view class="location-summary" v-if="formData.offlineLocation">
              <AppIcon class="summary-icon" name="check" :size="16" />
              <text class="summary-text">{{ formData.offlineLocation }}</text>
              <button class="summary-clear" @click="clearLocation">
                <AppIcon class="clear-icon" name="x" :size="14" />
              </button>
            </view>
          </view>
        </view>

        <!-- 日期选择 -->
        <view class="section">
          <view class="section-header">
            <view class="section-title">选择日期</view>
          </view>
          <view class="calendar-container">
            <view class="calendar-header">
              <view class="calendar-weekday" v-for="day in weekDays" :key="day">{{ day }}</view>
            </view>
            <view class="calendar-grid">
              <view
                class="calendar-cell empty"
                v-for="n in calendarStartOffset"
                :key="'empty-' + n"
              ></view>
              <view
                class="calendar-cell"
                :class="{ active: formData.date === date.value, disabled: date.disabled }"
                v-for="date in availableDates"
                :key="date.value"
                @click="!date.disabled && (formData.date = date.value)"
              >
                <view class="calendar-day">{{ date.day }}</view>
                <view class="calendar-month" v-if="date.showMonth">{{ date.monthLabel }}</view>
              </view>
            </view>
          </view>
        </view>

        <!-- 时间选择：此前只能选日期，起止时间由 applySlotTimes 自动取「最早两个可约时段」，
             用户无法选择具体时段；这里按可约时段渲染开始/结束两组 -->
        <view class="section">
          <view class="section-header">
            <view class="section-title">选择时间</view>
            <view class="section-subtitle" v-if="formData.startTime && calculatedDuration > 0">
              {{ formData.startTime }} - {{ formData.endTime }} · {{ calculatedDuration }} 小时
            </view>
          </view>

          <view class="time-empty" v-if="availableTimes.length === 0">当日已约满，请更换日期</view>

          <template v-else>
            <view class="time-label">开始时间</view>
            <view class="time-slot-grid">
              <view
                class="time-slot"
                :class="{ active: formData.startTime === time, disabled: !isTimeAvailable(time) }"
                v-for="time in timeSlots"
                :key="'start-' + time"
                @click="selectStartTime(time)"
              >
                <text>{{ time }}</text>
                <text class="time-slot-tag" v-if="!isTimeAvailable(time)">已约</text>
              </view>
            </view>

            <view class="time-label">结束时间</view>
            <view class="time-empty" v-if="!formData.startTime">请先选择开始时间</view>
            <view class="time-slot-grid" v-else>
              <view
                class="time-slot"
                :class="{ active: formData.endTime === time, disabled: !isEndTimeAvailable(time) }"
                v-for="time in timeSlots"
                :key="'end-' + time"
                @click="selectEndTime(time)"
              >
                <text>{{ time }}</text>
              </view>
            </view>
          </template>
        </view>

        <!-- 备注 -->
        <view class="section">
          <view class="section-header">
            <view class="section-title">备注信息</view>
            <view class="section-subtitle">选填，最多200字</view>
          </view>
          <textarea name="remark"
            class="remark-input"
            v-model="formData.remark"
            placeholder="请输入备注信息"
            maxlength="200"
          ></textarea>
        </view>
      </view>

      <view class="modal-footer">
        <view class="terms-row" v-if="formData.serviceType === 'offline'">
          <view
            class="terms-checkbox"
            :class="{ checked: agreeTerms }"
            role="checkbox"
            :aria-checked="agreeTerms"
            @click="agreeTerms = !agreeTerms"
          >
            <AppIcon v-if="agreeTerms" name="check" :size="14" />
          </view>
          <text class="checkbox-text" @click="agreeTerms = !agreeTerms">
            我已阅读并同意<text class="terms-link">服务条款</text>和<text class="terms-link">隐私政策</text>
          </text>
        </view>
        <view class="footer-actions">
          <view class="price-info">
            <text class="price-label">订单金额</text>
            <text class="price-value">{{ totalPrice }} 金币</text>
          </view>
          <button class="submit-btn" :disabled="!canSubmit || submitting" @click="submit">
            <AppIcon v-if="submitting" class="loading-icon" name="refresh" :size="16" />
            {{ submitting ? '提交中…' : '立即预约' }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue';
import { DEFAULT_AVATAR, resolveGameIcon } from '../common/constants';
import { isApp } from '../common/platform';
import { toast } from '../composables/useToast';
import reserveService from '../services/reserveService';
import gamesService from '../services/gamesService';
import AppIcon from '@/components/AppIcon.vue';
import SafeImage from '@/components/SafeImage.vue';
import { useFullscreenOverlay } from '../composables/useFullscreenOverlay';

const props = defineProps({
  visible: Boolean,
  companion: {
    type: Object,
    default: () => ({
      id: '',
      name: '',
      avatar: DEFAULT_AVATAR,
      game: '',
      offlineService: false,
      offlineLocation: '',
      bookedSlots: []
    })
  }
});

const emit = defineEmits(['close', 'submit']);

// 全屏弹窗打开时隐藏底部导航（BottomNav 在 uni-app 的 transform stacking context 之外，z-index 盖不住）
useFullscreenOverlay(computed(() => !!props.visible));

// 展示用游戏目录（名称/图标）；库内 gameId 不在此硬编码，
// 提交时按名称从 /api/games/categories 动态匹配（xn_game 为运营可变数据）
const onlineGames = [
  { name: '王者荣耀', icon: 'gamepad' },
  { name: '和平精英', icon: 'crosshair' },
  { name: '英雄联盟', icon: 'swords' },
  { name: '永劫无间', icon: 'sword' },
  { name: '原神', icon: 'sparkles' },
  { name: '云顶之弈', icon: 'chess' },
  { name: '穿越火线', icon: 'crosshair' },
  { name: 'CS2', icon: 'target' }
];

const offlineGames = [
  { name: '狼人杀', icon: 'wolf' },
  { name: '剧本杀', icon: 'theater' },
  { name: '棋牌', icon: 'mahjong' },
  { name: '桌游', icon: 'dice' },
  { name: '密室逃脱', icon: 'lock' },
  { name: '真人CS', icon: 'medal' }
];

// 游戏名称 → xn_game.id 映射；匹配不到的游戏提交 gameId=0（后端按通用/无指定游戏处理）
const gameIdMap = ref({});
// 后台「服务分类」下发的游戏（线上/线下），接口异常或为空时回落上面的内置列表
const remoteGames = ref([]);

const loadGameIdMap = async () => {
  try {
    const res = await gamesService.getCategories();
    const catData = res?.data !== undefined ? res.data : res;
    const list = Array.isArray(catData) ? catData : (catData?.list || []);
    const map = {};
    for (const g of list) {
      if (g && g.gameName != null) {
        map[String(g.gameName)] = Number(g.gameId || g.id) || 0;
      }
    }
    gameIdMap.value = map;
    remoteGames.value = list
      .map((g, index) => {
        const name = (g && (g.gameName || g.name)) || '';
        return {
          name,
          icon: resolveGameIcon(name, index),
          serviceType: g && g.serviceType === 'offline' ? 'offline' : 'online'
        };
      })
      .filter((g) => g.name);
    ensureGameSelected();
  } catch (e) { /* 分类拉取失败时 gameId 兜底为 0，不阻断预约流程 */ }
};

const currentGames = computed(() => {
  const type = formData.serviceType === 'offline' ? 'offline' : 'online';
  const remote = remoteGames.value.filter((game) => game.serviceType === type);
  if (remote.length) return remote;
  return type === 'offline' ? offlineGames : onlineGames;
});

// 切换线上/线下或分类更新后，保证当前选中的游戏仍在列表里
function ensureGameSelected() {
  if (!currentGames.value.some((game) => game.name === formData.game)) {
    formData.game = currentGames.value[0] ? currentGames.value[0].name : '';
  }
}

const timeSlots = [
  '09:00', '10:00', '11:00', '12:00',
  '13:00', '14:00', '15:00', '16:00',
  '17:00', '18:00', '19:00', '20:00',
  '21:00', '22:00', '23:00'
];

const defaultServiceType = computed(() => {
  if (props.companion.onlineService === true) return 'online';
  if (props.companion.offlineService) return 'offline';
  // 两个都没开通：默认 online（兜底值），但 UI 会显示 disabled
  return 'online';
});

const formData = reactive({
  serviceType: defaultServiceType.value,
  game: props.companion.game || '王者荣耀',
  date: '',
  startTime: '',
  endTime: '',
  price: 90,
  remark: '',
  offlineLocation: ''
});

const customLocation = ref('');

const isCustomLocation = ref(false);

const agreeTerms = ref(false);

const locating = ref(false);

const locationOptions = computed(() => {
  if (props.companion.offlineLocations && props.companion.offlineLocations.length > 0) {
    return props.companion.offlineLocations;
  }
  if (props.companion.offlineLocation) {
    return [props.companion.offlineLocation];
  }
  return [];
});

const selectPresetLocation = (loc) => {
  formData.offlineLocation = loc;
  isCustomLocation.value = false;
  customLocation.value = '';
};

const onCustomLocationInput = () => {
  if (customLocation.value && customLocation.value.trim()) {
    isCustomLocation.value = true;
    formData.offlineLocation = customLocation.value.trim();
  } else {
    isCustomLocation.value = false;
    formData.offlineLocation = '';
  }
};

const clearLocation = () => {
  formData.offlineLocation = '';
  customLocation.value = '';
  isCustomLocation.value = false;
};

// App 端没有 navigator.geolocation：用 uni.getLocation 取 gcj02 坐标；
// Promise 化后所有失败（含用户拒绝授权）都收口成 toast，不产生未捕获异常
const getUniLocation = () => new Promise((resolve, reject) => {
  if (typeof uni === 'undefined' || typeof uni.getLocation !== 'function') {
    reject(new Error('not_supported'));
    return;
  }
  try {
    uni.getLocation({
      type: 'gcj02',
      success: (res) => resolve(res || {}),
      fail: (err) => reject(new Error((err && err.errMsg) || '定位失败'))
    });
  } catch (e) {
    reject(e);
  }
});

const locateByApp = async () => {
  locating.value = true;
  try {
    const { latitude, longitude } = await getUniLocation();
    formData.offlineLocation = `当前位置（${latitude.toFixed(4)}，${longitude.toFixed(4)}）`;
    isCustomLocation.value = false;
    customLocation.value = '';
  } catch (error) {
    const message = String((error && error.message) || '');
    if (message === 'not_supported') {
      toast.error('当前环境不支持定位，请手动输入地址');
    } else if (/deny|denied|auth|拒绝/i.test(message)) {
      toast.error('定位权限被拒绝，请在系统设置中开启定位权限');
    } else if (/timeout|超时/i.test(message)) {
      toast.error('定位超时，请稍后重试');
    } else {
      toast.error('定位失败，请手动输入地址');
    }
  } finally {
    locating.value = false;
  }
};

const getCurrentLocation = () => {
  // App 原生端没有 navigator.geolocation，走 uni 定位；H5 保持浏览器定位实现
  if (isApp) {
    locateByApp();
    return;
  }

  if (!navigator.geolocation) {
    toast.error('当前浏览器不支持定位，请手动输入地址');
    return;
  }

  locating.value = true;

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      formData.offlineLocation = `当前位置（${latitude.toFixed(4)}，${longitude.toFixed(4)}）`;
      isCustomLocation.value = false;
      customLocation.value = '';
      locating.value = false;
    },
    (error) => {
      console.error('定位失败:', error);
      locating.value = false;
      let errorMsg = '定位失败，请手动输入地址';
      switch (error.code) {
        case error.PERMISSION_DENIED:
          errorMsg = '定位权限被拒绝，请在系统设置中开启定位权限';
          break;
        case error.POSITION_UNAVAILABLE:
          errorMsg = '位置信息不可用，请手动输入地址';
          break;
        case error.TIMEOUT:
          errorMsg = '定位超时，请稍后重试';
          break;
      }
      toast.error(errorMsg);
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000
    }
  );
};

const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const monthLabels = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

const generateDates = () => {
  const dates = [];
  const today = new Date();
  let lastMonth = -1;
  for (let i = 0; i < 35; i++) {
    const date = new Date(today);
    date.setDate(today.getDate() + i);
    const month = date.getMonth();
    dates.push({
      value: date.toISOString().split('T')[0],
      day: date.getDate(),
      week: weekDays[date.getDay()],
      disabled: i === 0 && date.getHours() >= 23,
      showMonth: month !== lastMonth,
      monthLabel: monthLabels[month]
    });
    if (month !== lastMonth) {
      lastMonth = month;
    }
  }
  formData.date = dates[0].value;
  return dates;
};

const calendarStartOffset = computed(() => {
  if (availableDates.value.length === 0) return 0;
  const firstDate = new Date(availableDates.value[0].value);
  return firstDate.getDay();
});

const availableDates = ref(generateDates());

// 「可约时段表」已下线：所有整点都可选，仅排除该搭子当天已有预约占用的时段
const isTimeSlotBooked = (time) => {
  if (!formData.date || !props.companion.bookedSlots?.length) return false;
  return props.companion.bookedSlots.some(slot => {
    return slot.date === formData.date && slot.time === time;
  });
};

const availableTimes = computed(() => timeSlots.filter(time => !isTimeSlotBooked(time)));

const isTimeAvailable = (time) => {
  return availableTimes.value.includes(time);
};

const isEndTimeAvailable = (time) => {
  if (!formData.startTime) return false;
  const startIndex = timeSlots.indexOf(formData.startTime);
  const endIndex = timeSlots.indexOf(time);
  if (endIndex <= startIndex) return false;
  // 结束时刻本身不必是“可选开始时段”，但消耗的每个整点时段都必须可约
  for (let i = startIndex; i < endIndex; i++) {
    if (!availableTimes.value.includes(timeSlots[i])) return false;
  }
  return true;
};

// 用户手动选择开始时间；原结束时间若越界或跨过已约时段，自动回退到下一个整点
const selectStartTime = (time) => {
  if (!isTimeAvailable(time)) return;
  formData.startTime = time;
  if (!isEndTimeAvailable(formData.endTime)) {
    const idx = timeSlots.indexOf(time);
    formData.endTime = timeSlots[idx + 1] || '';
  }
};

const selectEndTime = (time) => {
  if (!isEndTimeAvailable(time)) return;
  formData.endTime = time;
};

const applySlotTimes = () => {
  const times = availableTimes.value;
  if (times.length === 0) {
    formData.startTime = '';
    formData.endTime = '';
    return;
  }
  const start = times.includes(formData.startTime) ? formData.startTime : times[0];
  const startIndex = Math.max(0, timeSlots.indexOf(start));
  let end = formData.endTime;
  const endIndex = timeSlots.indexOf(end);
  const endValid = !!end && endIndex > startIndex &&
    Array.from({ length: endIndex - startIndex }).every((_, i) => availableTimes.value.includes(timeSlots[startIndex + i]));
  if (!endValid) end = timeSlots[startIndex + 1] || '';
  formData.startTime = start;
  formData.endTime = end;
};

watch(() => formData.date, () => {
  formData.startTime = '';
  formData.endTime = '';
  applySlotTimes();
});

watch(() => formData.serviceType, () => ensureGameSelected());

const calculatedDuration = computed(() => {
  if (!formData.startTime || !formData.endTime) return 0;
  const startIndex = timeSlots.indexOf(formData.startTime);
  const endIndex = timeSlots.indexOf(formData.endTime);
  if (startIndex < 0 || endIndex < 0 || endIndex <= startIndex) return 0;
  return endIndex - startIndex;
});

onMounted(() => {
  formData.startTime = '';
  formData.endTime = '';
  if (availableDates.value.length > 0) {
    formData.date = availableDates.value[0].value;
  }
  applySlotTimes();
  loadGameIdMap();
});

// 价格完全由搭子定价决定：线上 = 单价 × 时长；线下 = 每次单价（线下服务按次计价）。
// 客户端不再允许自定义金额，服务端也会重新计算，避免 1 金币预约。
const unitPrice = computed(() => Math.max(0, Number(props.companion.price) || 0));
const priceUnit = computed(() => formData.serviceType === 'offline' ? '/次' : '/小时');

const totalPrice = computed(() => {
  if (!unitPrice.value) return 0;
  if (formData.serviceType === 'offline') return unitPrice.value;
  const hours = Number(calculatedDuration.value) || 0;
  return Math.round(unitPrice.value * hours * 100) / 100;
});

const canSubmit = computed(() => {
  const hasDate = !!formData.date;
  const hasStartTime = !!formData.startTime && isTimeAvailable(formData.startTime);
  const hasEndTime = !!formData.endTime && isEndTimeAvailable(formData.endTime);
  const hasValidDuration = calculatedDuration.value > 0;
  // 0 元预约合法（单价为 0 的搭子），金额由服务端按搭子定价重算
  const hasValidPrice = totalPrice.value >= 0;
  const hasLocation = formData.serviceType === 'offline' ? !!formData.offlineLocation : true;
  const hasAgreedTerms = formData.serviceType === 'offline' ? agreeTerms.value : true;
  return hasDate && hasStartTime && hasEndTime && hasValidDuration && hasValidPrice && hasLocation && hasAgreedTerms;
});

const close = () => {
  emit('close');
};

// 全屏弹框打开时锁定 body 滚动，关闭时恢复
const originalBodyOverflow = ref('');
watch(() => props.visible, (v) => {
  if (typeof document === 'undefined') return;
  if (v) {
    originalBodyOverflow.value = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = originalBodyOverflow.value;
    document.documentElement.style.overflow = '';
  }
});

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = originalBodyOverflow.value;
    document.documentElement.style.overflow = '';
  }
});

const handleServiceTypeClick = (type) => {
  if (type === 'offline' && !props.companion.offlineService) {
    return;
  }
  formData.serviceType = type;
  const games = type === 'offline' ? offlineGames : onlineGames;
  formData.game = games[0].name;
  if (type === 'offline') {
    const locations = props.companion.offlineLocations?.length > 0
      ? props.companion.offlineLocations
      : (props.companion.offlineLocation ? [props.companion.offlineLocation] : []);
    if (locations.length > 0) {
      formData.offlineLocation = locations[0];
    } else {
      formData.offlineLocation = '';
    }
    isCustomLocation.value = false;
    customLocation.value = '';
  } else {
    formData.offlineLocation = '';
    isCustomLocation.value = false;
    customLocation.value = '';
  }
};

const submitting = ref(false);

const submit = () => {
  if (!canSubmit.value || submitting.value) return;

  submitting.value = true;

  const reserveData = {
    companionId: props.companion.id,
    serviceType: formData.serviceType,
    game: formData.game,
    gameId: gameIdMap.value[formData.game] || 0,
    date: formData.date,
    startTime: formData.startTime,
    endTime: formData.endTime,
    duration: calculatedDuration.value,
    remark: formData.remark,
    price: totalPrice.value,
    offlineLocation: formData.offlineLocation
  };

  emit('submit', reserveData, () => {
    submitting.value = false;
  });
};
</script>

<style scoped>
.reserve-modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  display: flex;
  align-items: stretch;
  justify-content: center;
  overflow: hidden;
}

.modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 999;
}

.modal-container {
  position: relative;
  z-index: 1001;
  width: 100%;
  height: 100%;
  background: var(--surface, #fff);
  border-radius: 0;
  box-sizing: border-box;
  padding-bottom: env(safe-area-inset-bottom, 0);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: slideUp 0.3s ease;
}

@keyframes slideUp {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  background: var(--gradient-primary);
  color: white;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.5);
}

.info .name {
  font-size: 18px;
  font-weight: bold;
}

.info .game {
  font-size: 13px;
  opacity: 0.8;
}

.close-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 50%;
  cursor: pointer;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 20px 8px;
  min-height: 0;
  -webkit-overflow-scrolling: touch;
}

.section {
  margin-bottom: 20px;
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 12px;
}

/* ===== 时间选择 ===== */
.time-label {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.time-slot-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.time-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 42px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface, #fff);
  font-size: 13px;
  color: var(--text-primary);
  cursor: pointer;
  transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
}

.time-slot.active {
  border-color: var(--color-primary);
  background: var(--bg-primary-soft);
  color: var(--color-primary);
  font-weight: 600;
}

.time-slot.disabled {
  border-color: transparent;
  background: var(--surface-sunken, #f7f8fa);
  color: var(--text-muted);
  cursor: not-allowed;
}

.time-slot-tag {
  font-size: 10px;
  color: var(--text-muted);
}

.time-empty {
  font-size: 13px;
  color: var(--text-muted);
  padding: 4px 0 12px;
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

.type-item.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.type-badge {
  font-size: 12px;
  background: #52c41a;
  color: white;
  padding: 2px 6px;
  border-radius: 8px;
  margin-left: 4px;
}

.type-badge.disabled {
  background: #bfbfbf;
}

.offline-warning {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 12px;
  background: var(--color-warning-soft, #fffbe6);
  border-radius: 8px;
  border: 1px solid var(--color-warning-soft);
}

.warning-icon {
  font-size: 16px;
}

.warning-text {
  font-size: 13px;
  color: var(--color-warning);
}

.offline-location {
  margin-top: 20px;
  padding: 20px;
  background: var(--surface, #fff);
  border-radius: 0px;
  border: 1px solid var(--color-success-soft);
  box-shadow: var(--shadow-sm);
}

.location-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

.location-icon {
  display: flex;
  align-items: center;
  color: var(--color-success, #2e7d32);
}

.location-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--color-success, #2e7d32);
}

.location-actions {
  margin-bottom: 16px;
}

.location-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  padding: 14px 20px;
  background: var(--color-success-soft, #c8e6c9);
  border: none;
  border-radius: 12px;
  font-size: 14px;
  color: var(--color-success, #2e7d32);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.25s ease;
  box-shadow: 0 4px 12px rgba(82, 196, 26, 0.2);
}

.location-btn:hover {
  background: var(--color-success, #66bb6a);
  color: white;
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(82, 196, 26, 0.3);
}

.location-btn:active {
  transform: translateY(0);
}

/* H5 下 <button> 编译成 uni-button，:disabled 不生效，补 [disabled="true"] 属性选择器 */
.location-btn:disabled,
.location-btn[disabled="true"] {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none;
}

.location-presets {
  margin-bottom: 14px;
}

.preset-label {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 8px;
}

.preset-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.preset-item {
  padding: 8px 14px;
  background: var(--surface, #fff);
  border: 2px solid var(--border-strong);
  border-radius: 8px;
  font-size: 13px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.2s;
}

.preset-item:hover {
  border-color: var(--color-online);
  color: var(--color-online);
}

.preset-item.active {
  background: #52c41a;
  border-color: var(--color-online);
  color: white;
}

.location-detail {
  margin-bottom: 14px;
}

.detail-label {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 10px;
  font-weight: 500;
}

.detail-input-wrapper {
  position: relative;
}

.detail-input-wrapper::before {
  content: '';
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 14px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s;
}

.detail-input-wrapper.active::before {
  opacity: 1;
}

.detail-input {
  width: 100%;
  /* 显式高度：uni-input 外层内容撑高时内部原生输入会塌陷成 20px */
  height: 44px;
  padding: 0 16px;
  background: var(--surface-sunken, #fafafa);
  border: 2px solid var(--border);
  border-radius: 12px;
  font-size: var(--font-base);
  color: var(--text-primary);
  outline: none;
  transition: all 0.25s ease;
  box-sizing: border-box;
}

.detail-input:focus {
  border-color: var(--color-online);
  box-shadow: 0 0 0 4px rgba(82, 196, 26, 0.12);
  background: var(--surface, #fff);
}

.detail-input::placeholder {
  color: var(--text-hint, #aaaaaa);
}

.detail-input-wrapper.active .detail-input {
  border-color: var(--color-online);
  background: var(--color-success-soft, #f6ffed);
}

.location-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  background: linear-gradient(135deg, rgba(82, 196, 26, 0.1), rgba(76, 175, 80, 0.08));
  border-radius: 12px;
  margin-top: 12px;
  border: 1px solid rgba(82, 196, 26, 0.2);
}

.summary-icon {
  color: var(--color-success, #43a047);
  flex-shrink: 0;
}

.summary-text {
  font-size: 14px;
  color: var(--color-success, #2e7d32);
  font-weight: 500;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: rgba(244, 67, 54, 0.1);
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.summary-clear:hover {
  background: rgba(244, 67, 54, 0.2);
  transform: scale(1.1);
}

.summary-clear:active {
  transform: scale(0.97);
}

.clear-icon {
  color: var(--color-danger, #ef5350);
}

.type-icon {
  display: flex;
  align-items: center;
  justify-content: center;
}

.type-name {
  font-size: 14px;
  color: var(--text-primary);
}

.game-options {
  display: grid;
  /* minmax(0, 1fr)：避免游戏名的 min-content 把 3 列撑出弹窗宽度 */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.game-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px 8px;
  background: var(--surface, #fff);
  border-radius: 0px;
  border: 2px solid var(--border);
  cursor: pointer;
  transition: all 0.25s ease;
  aspect-ratio: 1;
  box-shadow: var(--shadow-sm);
}

.game-item:hover {
  border-color: var(--color-primary-soft-border, #e0e0ff);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.1);
  transform: translateY(-2px);
}

.game-item.active {
  background: var(--gradient-primary);
  color: white;
  border-color: var(--color-primary);
  box-shadow: 0 6px 20px rgba(102, 126, 234, 0.35);
  transform: translateY(-2px);
}

.game-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #667eea;
}

.game-item.active .game-icon {
  color: white;
}

.game-name {
  font-size: 13px;
  font-weight: 500;
  text-align: center;
  color: var(--text-secondary, #444444);
  white-space: nowrap;
  max-width: 100%;
}

.game-item.active .game-name {
  color: white;
}

.calendar-container {
  background: var(--surface, #fff);
  border-radius: 0px;
  padding: 16px;
  box-shadow: var(--shadow-sm);
  border: 1px solid var(--divider);
}

.calendar-header {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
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
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}

.calendar-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 10px 6px;
  background: var(--surface-sunken, #f8f8f8);
  border-radius: 10px;
  border: 2px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
  min-height: 52px;
}

.calendar-cell.empty {
  background: transparent;
  cursor: default;
}

.calendar-cell:not(.empty):hover {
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
  color: var(--text-muted);
  margin-top: 2px;
}

.calendar-cell.active .calendar-month {
  color: rgba(255, 255, 255, 0.8);
}

.summary-text {
  font-size: 14px;
  color: var(--color-primary);
  font-weight: 500;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary, #1a1a1a);
}

.section-subtitle {
  font-size: 12px;
  color: var(--text-muted);
}

.remark-input {
  width: 100%;
  height: 90px;
  padding: 14px;
  background: var(--surface, #fff);
  border: 1px solid var(--border);
  border-radius: 12px;
  font-size: 14px;
  resize: none;
  box-sizing: border-box;
  transition: all 0.2s;
  outline: none;
}

.remark-input:focus {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 2px rgba(102, 126, 234, 0.1);
}

.remark-input::placeholder {
  color: var(--text-hint);
}

.modal-footer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  background: var(--surface-sunken, #fafafa);
  flex-shrink: 0;
}

/* 协议行：整行 44px 可点，避免只点中小方块 */
.terms-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
}

/* 自定义勾选框：uni-app H5 下原生 checkbox 会被编译成 text input，
   直接渲染出 "false" 文本且无法正常勾选，这里改为纯 view 实现 */
.terms-checkbox {
  position: relative;
  width: 20px;
  height: 20px;
  flex: none;
  border: 1.5px solid var(--border-strong);
  border-radius: 4px;
  background: var(--surface, #fff);
  display: flex;
  align-items: center;
  justify-content: center;
  color: transparent;
  cursor: pointer;
  transition: all 0.2s;
}

.terms-checkbox.checked {
  background: var(--gradient-primary);
  border-color: transparent;
  color: #fff;
}

/* 视觉 20px，热区扩到 44×44 */
.terms-checkbox::after {
  content: '';
  position: absolute;
  left: -12px;
  right: -12px;
  top: -12px;
  bottom: -12px;
}

.checkbox-text {
  flex: 1;
  min-height: 44px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.4;
  cursor: pointer;
}

.terms-link {
  color: var(--color-primary);
  text-decoration: underline;
}

.terms-link:hover {
  color: var(--color-primary-end);
}

/* 金额 + 主按钮同排：金额区自适应，按钮保持完整文案不被压成竖排 */
.footer-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.price-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: row;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.price-label {
  font-size: 12px;
  color: var(--text-muted);
}

.price-value {
  font-size: 22px;
  font-weight: bold;
  color: var(--color-danger);
  white-space: nowrap;
}

@media (max-width: 359px) {
  .price-value {
    font-size: var(--font-xl);
  }
}

.submit-btn {
  flex: none;
  /* 胶囊按钮统一缩小 20% */
  min-width: calc(120px * var(--ui-scale));
  height: calc(48px * var(--ui-scale));
  padding: 0 calc(24px * var(--ui-scale));
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 24px;
  font-size: calc(16px * var(--ui-scale));
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.submit-btn:disabled,
.submit-btn[disabled="true"] {
  background: var(--border-strong, #cccccc);
  cursor: not-allowed;
}

/* 手机端日历：去掉容器左右内边距与列间距，让 7 列日期格铺满整屏。
   320 宽下每格约 45px，达到 44px 触屏热区；390 宽约 55px。 */
@media (max-width: 767px) {
  .calendar-container {
    margin: 0 -20px;
    padding: 12px 0;
    border-left: none;
    border-right: none;
    border-radius: 0;
  }

  .calendar-header,
  .calendar-grid {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0;
  }

  .calendar-weekday {
    padding: 6px 0;
  }

  .calendar-cell {
    padding: 6px 2px;
    border-radius: 8px;
    /* 无列间距时用内描边保持日期格的视觉分隔 */
    box-shadow: inset 0 0 0 1px var(--divider);
  }

  /* 移动端区块标题统一 14px */
  .section-title {
    font-size: var(--font-base);
  }
}
</style>
