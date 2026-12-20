<template>
  <PageLayout>
    <template #nav>
      <NavBar title="虚拟人" />
    </template>

    <view class="search-bar">
      <input
        v-model="searchKeyword"
        class="search-input"
        placeholder="搜索虚拟人..."
        @input="handleSearch"
      />
    </view>

    <view class="category-tabs">
      <view
        v-for="tab in categoryTabs"
        :key="tab.key"
        :class="['tab-item', { active: activeTab === tab.key }]"
        @click="switchTab(tab.key)"
      >
        <AppIcon class="tab-icon" :name="tab.icon" :size="20" />
        <text class="tab-label">{{ tab.label }}</text>
      </view>
    </view>

    <view class="user-list">
      <view
        v-for="(user, index) in filteredUsers"
        :key="user.id"
        :class="['user-item', { 'no-border': index === filteredUsers.length - 1 }]"
        @click="startChat(user)"
      >
        <view class="avatar-wrap">
          <SafeImage mode="aspectFill" class="avatar" :src="user.avatar || defaultAvatar" :fallback="user.name || '虚拟人'" lazy />
          <view class="online-dot" v-if="user.online_status === 1"></view>
        </view>
        <view class="user-info">
          <view class="name-row">
            <text class="nickname">{{ user.name }}</text>
            <text
              v-if="user.gender === 1 || user.gender === 2"
              class="gender-tag"
              :class="user.gender === 1 ? 'male' : 'female'"
            >
              <AppIcon :name="user.gender === 1 ? 'mars' : 'venus'" :size="12" />
            </text>
            <text class="recommend-tag" v-if="user.is_recommend === 1">推荐</text>
          </view>
          <view class="tags-row">
            <text class="tag" v-if="user.age">{{ user.age }}岁</text>
            <text class="tag" v-if="user.region">{{ user.region }}</text>
          </view>
          <view class="meta-row">
            <text class="status-text" :class="{ online: user.online_status === 1 }">
              {{ user.online_status === 1 ? '在线' : '离线' }}
            </text>
            <text class="price-text" v-if="user.price_per_hour">¥{{ user.price_per_hour }}/小时</text>
          </view>
        </view>
        <button class="chat-btn" @click.stop="startChat(user)">聊天</button>
      </view>

      <StateBlock v-if="loading" state="loading" loading-text="加载中..." />

      <StateBlock
        v-if="!loading && filteredUsers.length === 0"
        state="empty"
        empty-icon="bot"
        empty-text="暂无虚拟人"
        empty-hint="稍后再来看看吧"
        fill
      />
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { virtualUserService } from '../services/virtualUserService'
import { genAvatar } from '../utils/placeholder'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '@/components/SafeImage.vue'

const router = useRouter()
const activeTab = ref('all')
const searchKeyword = ref('')
const loading = ref(false)
const allUsers = ref([])
const defaultAvatar = genAvatar('default')

const categoryTabs = [
  { key: 'all', label: '全部', icon: 'users' },
  { key: 'online', label: '在线', icon: 'status-dot' },
  { key: 'recommend', label: '推荐', icon: 'star-filled' }
]

const filteredUsers = computed(() => {
  let users = allUsers.value

  if (activeTab.value === 'online') {
    users = users.filter(u => u.online_status === 1)
  } else if (activeTab.value === 'recommend') {
    users = users.filter(u => u.is_recommend === 1)
  }

  if (searchKeyword.value) {
    const keyword = searchKeyword.value.toLowerCase()
    users = users.filter(u =>
      (u.name && u.name.toLowerCase().includes(keyword)) ||
      (u.intro && u.intro.toLowerCase().includes(keyword)) ||
      (u.region && u.region.toLowerCase().includes(keyword))
    )
  }

  return users
})

// silent：返回本页刷新时不切整页 loading，避免列表被「加载中」覆盖闪烁
const loadUsers = async (silent = false) => {
  if (!silent) loading.value = true
  try {
    const res = await virtualUserService.getVirtualUsers({ pageSize: 100, status: 1 })
    if (res.data && res.data.list) {
      allUsers.value = res.data.list
    } else if (Array.isArray(res.data)) {
      allUsers.value = res.data
    }
  } catch (error) {
    console.error('加载虚拟用户失败:', error)
  } finally {
    if (!silent) loading.value = false
  }
}

const switchTab = (key) => {
  activeTab.value = key
}

const handleSearch = () => {
  // Search is handled by computed property
}

const startChat = (user) => {
  router.push(`/ai-chat/${user.id}`)
}

// 虚拟用户的在线/推荐状态由服务端定时更新，返回本页时静默同步
const refreshOnShow = () => {
  loadUsers(true)
}

// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})

onMounted(() => {
  loadUsers()
})
</script>

<style scoped>
.search-bar {
  padding: var(--space-sm);
  background: var(--surface, #fff);
}

.search-input {
  width: 100%;
  /* 输入框热区 44px：低于 44px 时手指点中边缘会落到空白区 */
  height: 44px;
  padding: 0 14px;
  border: 1px solid var(--border-strong);
  border-radius: 22px;
  font-size: var(--font-base);
  outline: none;
  box-sizing: border-box;
}

.search-input:focus {
  border-color: #007aff;
}

.category-tabs {
  display: flex;
  background: var(--surface, #fff);
  padding: 8px 12px 0;
  overflow-x: auto;
  overflow-y: hidden;
  gap: 8px;
  height: 70px;
}

.tab-item {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 16px 12px;
  cursor: pointer;
  border-bottom: 3px solid transparent;
  transition: all 0.2s;
}

.tab-item.active {
  border-bottom-color: var(--color-primary);
}

.tab-item.active .tab-label {
  color: var(--color-primary);
  font-weight: 600;
}

.tab-label {
  font-size: 12px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.user-list {
  padding: var(--page-gutter);
}

.user-item {
  display: flex;
  align-items: center;
  padding: var(--space-md);
  background: var(--card-bg, #fff);
  border: var(--card-border, 1px solid var(--border));
  border-radius: 12px;
  margin-bottom: 12px;
  cursor: pointer;
  transition: all 0.2s;
}

.user-item:active {
  transform: scale(0.97);
  background: var(--surface-sunken, #f9f9f9);
}

.avatar-wrap {
  position: relative;
  flex-shrink: 0;
  margin-right: 14px;
}

.avatar {
  width: 54px;
  height: 54px;
  border-radius: 12px;
  object-fit: cover;
}

.online-dot {
  position: absolute;
  bottom: 1px;
  right: 1px;
  width: 12px;
  height: 12px;
  background: #4cd964;
  border-radius: 50%;
  border: 2px solid white;
}

.user-info {
  flex: 1;
  min-width: 0;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.nickname {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gender-tag {
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
}

.gender-tag.male {
  background: rgba(102, 126, 234, 0.15);
  color: var(--color-primary);
}

.gender-tag.female {
  background: rgba(245, 87, 108, 0.15);
  color: #f5576c;
}

.recommend-tag {
  font-size: 12px;
  color: var(--color-warning);
  background: rgba(245, 158, 11, 0.12);
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
}

.tags-row {
  display: flex;
  gap: 6px;
  margin-bottom: 4px;
  flex-wrap: wrap;
}

.tag {
  font-size: 12px;
  color: var(--color-primary);
  background: var(--bg-primary-soft);
  padding: 2px 8px;
  border-radius: 10px;
}

.meta-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.status-text {
  font-size: 12px;
  color: var(--text-secondary);
}

.status-text.online {
  color: #4cd964;
}

.price-text {
  font-size: 12px;
  color: #e91e63;
  font-weight: 500;
}

.chat-btn {
  /* 胶囊统一缩小 20%（视觉与占位同步） */
  zoom: var(--ui-scale);
  flex-shrink: 0;
  width: 64px;
  /* 主操作热区 44px */
  height: 44px;
  background: var(--gradient-primary);
  border: none;
  border-radius: 22px;
  color: white;
  font-size: var(--font-base);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  margin-left: 10px;
  touch-action: manipulation;
}

.chat-btn:active {
  transform: scale(0.97);
}

.loading-state,
.empty-state {
  padding: 60px 20px;
  text-align: center;
}

.loading-text,
.empty-text {
  font-size: 14px;
  color: var(--text-muted);
}

.empty-icon {
  margin-bottom: 12px;
  color: var(--text-muted);
}

.empty-hint {
  font-size: 12px;
  color: #bbb;
  margin-top: 8px;
}

/* 桌面端内容向内收，避免贴容器边缘 */
/* #ifdef H5 */
@media (min-width: 768px) {
  .search-bar {
    padding: 12px 8px;
  }

  .category-tabs {
    padding: 8px 8px 0;
  }

  .user-list {
    padding: 12px 0;
  }

  .user-item {
    padding: var(--space-md);
  }
}
/* #endif */

/* 移动端动作按钮统一 13px */
@media (max-width: 767px) {
  .chat-btn {
    font-size: var(--font-sm);
  }
}

/* 320 窄屏：虚拟人昵称较长时改两行完整展示，避免「测试虚拟用户2」被截断 */
@media (max-width: 359px) {
  .nickname {
    flex: 1 1 auto;
    min-width: 0;
    max-width: 100%;
    font-size: 14px;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    line-height: 1.3;
  }
}
</style>
