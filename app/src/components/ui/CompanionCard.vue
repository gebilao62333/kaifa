<template>
  <!--
    搭子卡片：首页「热门推荐」与「猜你喜欢」共用，避免两份近乎相同的模板与样式。
    只读渲染 + 点击外抛，不自带数据请求，便于两个板块各自换数据源。
  -->
  <view class="companion-card" role="button" @click="emit('click', item.userId)">
    <view class="avatar-wrapper">
      <view class="avatar-frame-inline" :class="{ vip: item.vip }">
        <SafeImage
          class="companion-avatar"
          :src="item.avatar"
          :fallback="item.nickName || String(item.userId || 'user')"
          mode="aspectFill"
          lazy
        />
      </view>
      <view class="online-status" :class="{ online: item.online === true, offline: item.online !== true }">
        <text class="status-dot"></text>
        <text class="status-text">{{ item.online === true ? '在线' : '离线' }}</text>
      </view>
      <!-- 徽章叠在封面左上角：给昵称留出整行宽度，窄屏下不再被 VIP 标签挤成省略号 -->
      <view v-if="item.vip || item.isAdminRecommend" class="badge-row">
        <text class="admin-recommend-badge" v-if="item.isAdminRecommend">推荐</text>
        <text class="vip-badge-mini" v-if="item.vip">VIP</text>
      </view>
    </view>

    <view class="companion-name">{{ item.nickName }}</view>

    <view class="companion-tags">
      <text class="tag" v-for="(tag, idx) in (item.tags || []).slice(0, 6)" :key="idx">{{ tag }}</text>
    </view>

    <view class="companion-service">
      <text class="service-tag" v-if="serviceText">{{ serviceText }}</text>
    </view>

    <view class="companion-bottom">
      <view class="companion-location">
        <AppIcon class="location-icon" name="map-pin" :size="8" />
        <text class="location-text">{{ item.location }}</text>
      </view>
      <view class="companion-price">
        <text class="price">{{ item.price }} 金币/时</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'

const props = defineProps({
  item: { type: Object, required: true }
})

const emit = defineEmits(['click'])

const SERVICE_LABELS = {
  both: '线上/线下',
  online: '线上搭子',
  offline: '线下搭子'
}

const serviceText = computed(() => SERVICE_LABELS[props.item.serviceType] || '')
</script>

<style scoped>
.companion-card {
  /* 一排 3 个：上限 190px，窄屏自动收缩保证 3 列不换行（PC 端下方放开上限）。
     320 极窄屏（iPhone SE 一代等）改为 2 列：3 列时昵称/价格会被压成省略号，
     2 列优先保证内容完整可读（360 及以上仍保持 3 列）。 */
  width: min(190px, calc((100% - 24px) / 3));
  display: flex;
  flex-direction: column;
  background-color: var(--surface-sunken, #f2f3f7);
  border-radius: var(--radius-md);
  padding: var(--space-xs);
  position: relative;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
  border: 1px solid transparent;
  transition: transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard);
}

@media (hover: hover) {
  .companion-card:hover {
    transform: translateY(-2px);
    border-color: var(--border);
    box-shadow: var(--shadow-card-hover);
  }
}

.companion-card:active {
  transform: scale(0.97);
}

.avatar-wrapper {
  position: relative;
  display: flex;
  justify-content: center;
}

/* 封面式主视觉：整宽方形图 */
.avatar-frame-inline {
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: var(--skeleton-base, #eceef2);
}

.avatar-frame-inline.vip {
  border: 2px solid var(--color-gold);
  box-shadow: 0 0 12px rgba(255, 215, 0, 0.4);
  box-sizing: border-box;
}

.avatar-frame-inline .companion-avatar {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-sm);
  object-fit: cover;
}

/* 在线状态叠在封面右下角 */
.online-status {
  position: absolute;
  right: var(--space-xs);
  bottom: var(--space-xs);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  font-size: 12px;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  height: 20px;
  white-space: nowrap;
  flex: none;
  backdrop-filter: blur(2px);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
}

.online-status.online {
  background-color: var(--color-success-soft);
  color: var(--color-online);
}

.online-status.offline {
  background-color: rgba(255, 255, 255, 0.92);
  color: var(--color-offline);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}

.online-status.online .status-dot {
  background-color: var(--color-online);
}

.online-status.offline .status-dot {
  background-color: var(--color-offline);
}

/* 徽章叠在封面左上角，与右下角在线状态错开，不占用昵称行 */
.badge-row {
  position: absolute;
  top: var(--space-xs);
  left: var(--space-xs);
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  max-width: calc(100% - var(--space-md));
  flex-wrap: wrap;
}

.companion-name {
  display: block;
  margin: var(--space-xs) 2px var(--space-2xs);
  font-size: 13px;
  line-height: var(--leading-tight);
  color: var(--text-primary);
  font-weight: 500;
  text-align: left;
  width: calc(100% - 4px);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vip-badge-mini,
.admin-recommend-badge {
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  line-height: 18px;
  flex: none;
}

.vip-badge-mini {
  background: var(--gradient-gold);
}

.admin-recommend-badge {
  background: var(--gradient-primary);
}

.companion-tags {
  display: flex;
  justify-content: flex-start;
  flex-wrap: wrap;
  overflow: hidden;
  gap: var(--space-2xs);
  margin: 0 2px var(--space-2xs);
  /* 最多 2 排（18px 行高 + 4px 间距），避免标签把卡片撑得过高 */
  max-height: 40px;
}

.companion-tags .tag {
  font-size: 12px;
  line-height: 18px;
  color: var(--color-primary);
  background-color: var(--bg-primary-soft);
  padding: 0 6px;
  border-radius: var(--radius-sm);
  white-space: nowrap;
  flex: none;
}

.companion-service {
  display: flex;
  align-items: center;
  margin: 0 2px var(--space-2xs);
  min-width: 0;
}

.companion-service .service-tag {
  color: #fff;
  background: var(--gradient-primary);
  padding: 0 6px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}

.companion-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2xs);
  margin: 0 2px;
  padding-top: var(--space-2xs);
  min-width: 0;
  /* 底行（地点 + 价格）字号统一 12px，不再继承卡片默认字号 */
  font-size: 12px;
}

.companion-location {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  font-size: 12px;
  color: var(--text-muted);
  min-width: 0;
  flex: 1 1 auto;
}

.location-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.location-icon {
  display: flex;
  align-items: center;
  flex: none;
}

.companion-price {
  display: flex;
  align-items: center;
  flex: none;
}

.companion-price .price {
  color: var(--color-price);
  font-size: 12px;
  white-space: nowrap;
}

html.dark .online-status.offline {
  background-color: rgba(60, 60, 66, 0.92);
}

/* 移动端昵称字号 12px（桌面画布保持 13px） */
@media (max-width: 767px) {
  .companion-name {
    font-size: 12px;
  }
}

/* 375 以下窄屏：3 列会把 7 字昵称/价格压成省略号，降为 2 列保证信息完整。
   375 及以上（iPhone 标准屏 / 主流安卓）仍保持一排 3 个。 */
@media (max-width: 374px) {
  .companion-card {
    width: calc((100% - 10px) / 2);
  }
}

/* #ifdef H5 */
@media (min-width: 768px) {
  .companion-card {
    /* PC/大屏：不限 190px 上限，三等分均分整行 */
    width: calc((100% - 28px) / 3);
  }

  .companion-tags {
    max-height: 44px;
  }
}
/* #endif */
</style>
