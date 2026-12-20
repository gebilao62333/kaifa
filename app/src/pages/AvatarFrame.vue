<template>
  <PageLayout>
    <template #nav>
      <NavBar title="专属头像框" />
    </template>

    <view class="content">
      <view class="preview-card">
        <view class="preview-label">预览效果</view>
        <view class="preview-body">
          <view class="preview-avatar-wrap">
            <view class="frame-preview" :style="selectedFrame.style">
              <image mode="aspectFill" class="preview-avatar" :src="userAvatar" alt="" />
            </view>
            <view class="frame-name-preview">{{ selectedFrame.name }}</view>
          </view>
        </view>
      </view>

      <view class="frame-section" v-for="group in frameGroups" :key="group.name">
        <view class="section-title">{{ group.name }}</view>
        <view class="frame-grid">
          <view
            class="frame-item"
            v-for="frame in group.list"
            :key="frame.id"
            :class="{ active: selectedId === frame.id, locked: frame.locked }"
            @click="selectFrame(frame)"
          >
            <view class="frame-preview" :style="frame.style">
              <image mode="aspectFill" class="frame-avatar" :src="userAvatar" alt="" />
            </view>
            <view class="frame-name">{{ frame.name }}</view>
            <view class="frame-condition" v-if="frame.locked">{{ frame.condition }}</view>
            <view class="frame-check" v-if="!frame.locked && selectedId === frame.id"><AppIcon name="check" :size="13" /></view>
          </view>
        </view>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '@/components/AppIcon.vue'
import { toast } from '../composables/useToast'
import { DEFAULT_AVATAR } from '@/common/constants'
import userPrefService from '../services/userPrefService'
import storage from '../common/storage'

const router = useRouter()

const userAvatar = ref(DEFAULT_AVATAR)
const selectedId = ref('frame1')

const selectedFrame = reactive({
  name: '经典金边',
  style: {
    border: '3px solid #ffd700',
    borderRadius: '50%',
    boxShadow: '0 0 12px rgba(255, 215, 0, 0.5), 0 0 0 4px #fff'
  }
})

const frameGroups = ref([
  {
    name: 'VIP专属',
    list: [
      { id: 'frame1', name: '经典金边', style: { border: '3px solid #ffd700', borderRadius: '50%', boxShadow: '0 0 12px rgba(255, 215, 0, 0.5), 0 0 0 4px #fff' }, locked: false },
      { id: 'frame2', name: '玫瑰金边', style: { border: '3px solid #e84393', borderRadius: '50%', boxShadow: '0 0 12px rgba(232, 67, 147, 0.5), 0 0 0 4px #fff' }, locked: false },
      { id: 'frame3', name: '冰雪蓝边', style: { border: '3px solid #74b9ff', borderRadius: '50%', boxShadow: '0 0 12px rgba(116, 185, 255, 0.5), 0 0 0 4px #fff' }, locked: true, condition: '开通 VIP 解锁' },
      { id: 'frame4', name: '暗夜紫边', style: { border: '3px solid #6c5ce7', borderRadius: '50%', boxShadow: '0 0 12px rgba(108, 92, 231, 0.5), 0 0 0 4px #fff' }, locked: true, condition: '开通 VIP 解锁' },
      { id: 'frame5', name: '烈焰红边', style: { border: '3px solid #e74c3c', borderRadius: '50%', boxShadow: '0 0 16px rgba(231, 76, 60, 0.6), 0 0 0 4px #fff' }, locked: true, condition: '开通 VIP 解锁' },
      { id: 'frame6', name: '流光幻彩', style: { border: '3px solid transparent', borderRadius: '50%', boxShadow: '0 0 16px rgba(102, 126, 234, 0.6), 0 0 0 4px #fff', background: 'linear-gradient(135deg, #667eea, #764ba2, #ffd700, #ff6b6b) padding-box, linear-gradient(135deg, #667eea, #764ba2, #ffd700, #ff6b6b) border-box' }, locked: true, condition: '开通 VIP 解锁' }
    ]
  },
  {
    // 用户体系二元化后成长等级已移除，原「等级边框」组改为免费开放的经典边框
    name: '经典边框',
    list: [
      { id: 'frame7', name: '青铜边框', style: { border: '3px solid #cd7f32', borderRadius: '50%', boxShadow: '0 0 8px rgba(205, 127, 50, 0.4)' }, locked: false },
      { id: 'frame8', name: '白银边框', style: { border: '3px solid #c0c0c0', borderRadius: '50%', boxShadow: '0 0 8px rgba(192, 192, 192, 0.4)' }, locked: false },
      { id: 'frame9', name: '黄金边框', style: { border: '4px solid #ffd700', borderRadius: '50%', boxShadow: '0 0 12px rgba(255, 215, 0, 0.5)' }, locked: false },
      { id: 'frame10', name: '钻石边框', style: { border: '4px solid #b9f2ff', borderRadius: '50%', boxShadow: '0 0 14px rgba(185, 242, 255, 0.5), inset 0 0 10px rgba(185, 242, 255, 0.2)' }, locked: false },
      { id: 'frame11', name: '王者边框', style: { border: '5px solid #e74c3c', borderRadius: '50%', boxShadow: '0 0 20px rgba(231, 76, 60, 0.5), 0 0 40px rgba(231, 76, 60, 0.2)' }, locked: false }
    ]
  },
  {
    name: '成就边框',
    list: [
      { id: 'frame12', name: '人气边框', style: { border: '3px solid #fd79a8', borderRadius: '50%', boxShadow: '0 0 10px rgba(253, 121, 168, 0.4)' }, locked: false },
      { id: 'frame13', name: '神壕边框', style: { border: '4px solid #ffd700', borderRadius: '50%', boxShadow: '0 0 20px rgba(255, 215, 0, 0.6), 0 0 0 3px #fff' }, locked: true, condition: '累计充值满10000' },
      { id: 'frame14', name: '大神边框', style: { border: '4px solid #00cec9', borderRadius: '50%', boxShadow: '0 0 14px rgba(0, 206, 201, 0.5), 0 0 0 3px #f0f0f0' }, locked: true, condition: '完成100单搭子' },
      { id: 'frame15', name: '元老边框', style: { border: '4px solid #636e72', borderRadius: '50%', boxShadow: '0 0 10px rgba(99, 110, 114, 0.4), 0 0 0 3px #ffd700' }, locked: true, condition: '注册满365天' }
    ]
  }
])

const selectFrame = (frame) => {
  if (frame.locked) {
    toast.info(`解锁条件：${frame.condition}`)
    return
  }
  selectedId.value = frame.id
  selectedFrame.name = frame.name
  selectedFrame.style = { ...frame.style }
  const payload = { id: frame.id, name: frame.name, style: frame.style }
  storage.setItem('selectedAvatarFrame', JSON.stringify(payload))
  // 同步到服务端偏好
  userPrefService.save({ selectedAvatarFrame: payload }).catch(() => {})
}

// 加载服务端已选头像框（替代纯 localStorage）
const loadPref = async () => {
  try {
    const res = await userPrefService.get()
    const prefs = res?.data?.data || {}
    if (prefs.selectedAvatarFrame) {
      const f = prefs.selectedAvatarFrame
      selectedId.value = f.id
      selectedFrame.name = f.name
      selectedFrame.style = { ...(f.style || {}) }
    }
  } catch (e) { /* 静默 */ }
}

onMounted(loadPref)
</script>

<style scoped>
/* 板块间距由各卡片的 margin 提供，这里只统一外边距 */
.content {
  padding: var(--space-sm) 0 0;
}

.preview-card {
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  padding: var(--space-md);
  margin: 12px 0 0;
}

.preview-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 16px;
}

.preview-body {
  display: flex;
  justify-content: center;
  align-items: center;
  background: var(--gradient-primary-soft);
  border-radius: 12px;
  padding: 30px;
}

.preview-avatar-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.frame-preview {
  width: 100px;
  height: 100px;
  border-radius: 10px !important;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s;
}

.preview-avatar {
  width: 94px;
  height: 94px;
  border-radius: 10px;
  object-fit: cover;
}

.frame-avatar {
  width: 94px;
  height: 94px;
  border-radius: 50%;
  object-fit: cover;
}

.frame-name-preview {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-secondary);
}

.section-title {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 12px;
}

.frame-section {
  margin-bottom: 20px;
}

.frame-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.frame-item {
  background: var(--card-bg, #fff);
  border-radius: 12px;
  padding: 16px 12px;
  text-align: center;
  border: 2px solid var(--border);
  cursor: pointer;
  position: relative;
  transition: all 0.2s;
}

.frame-item.active {
  border-color: var(--color-primary);
  background: rgba(102, 126, 234, 0.03);
}

.frame-item.locked {
  opacity: 0.55;
}

.frame-item:active {
  transform: scale(0.97);
}

.frame-item .frame-preview {
  width: 72px;
  height: 72px;
  margin: 0 auto 10px;
}

.frame-item .frame-avatar {
  width: 66px;
  height: 66px;
  border-radius: 10px;
  object-fit: cover;
}

.frame-name {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
}

.frame-condition {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 4px;
}

.frame-check {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 22px;
  height: 22px;
  background: var(--color-primary);
  color: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}
/* 窄屏（≤389）：三列等分后每格只有 ~93px，原 72px 底座 + 24px 内边距会撑破 320 视口，
   同步缩小底座与内边距 */
@media (max-width: 389px) {
  .frame-grid {
    gap: 8px;
  }

  .frame-item {
    padding: 12px 8px;
  }

  .frame-item .frame-preview {
    width: 64px;
    height: 64px;
  }

  .frame-item .frame-avatar {
    width: 58px;
    height: 58px;
  }
}

/* 移动端：区块标题 14px、装扮名称 12px */
@media (max-width: 767px) {
  .section-title {
    font-size: var(--font-base);
  }

  .frame-name,
  .frame-name-preview {
    font-size: var(--font-xs);
  }

  .preview-label {
    font-size: var(--font-sm);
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
