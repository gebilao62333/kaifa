<template>
  <PageLayout :fixed-height="true" ref="layoutRef" @scroll="onInnerScroll">
    <template #nav>
      <!-- 底部 Tab 页不提供「返回」：这里是首页级入口，返回键无意义 -->
      <NavBar title="消息" :back="false" />
    </template>

    <view class="page-content">
      <!-- 分段控件：聊天 / 通知，未读数以内联角标呈现 -->
      <view class="category-tabs" role="tablist">
        <view
          class="tab-item"
          :class="{ active: activeTab === 'chat' }"
          role="tab"
          :aria-selected="activeTab === 'chat' ? 'true' : 'false'"
          @click="switchTab('chat')"
        >
          <text>聊天</text>
          <view class="badge" v-if="chatUnread > 0">{{ chatUnread > 99 ? '99+' : chatUnread }}</view>
        </view>
        <view
          class="tab-item"
          :class="{ active: activeTab === 'notice' }"
          role="tab"
          :aria-selected="activeTab === 'notice' ? 'true' : 'false'"
          @click="switchTab('notice')"
        >
          <text>通知</text>
          <view class="badge" v-if="noticeUnread > 0">{{ noticeUnread > 99 ? '99+' : noticeUnread }}</view>
        </view>
      </view>

      <view class="content">
        <view v-if="activeTab === 'chat'" class="chat-list">
          <view class="chat-item kefu-item" role="button" @click="goKefu">
            <view class="avatar-wrap kefu">
              <AppIcon name="headphones" :size="24" style="color:#fff" />
            </view>
            <view class="chat-info">
              <view class="chat-name-row">
                <text class="chat-name">在线客服</text>
              </view>
              <view class="chat-preview-row">
                <text class="chat-preview">有什么可以帮您？</text>
                <text class="chat-time">{{ kefuTime }}</text>
              </view>
            </view>
          </view>

          <view
            class="chat-item"
            v-for="(item, index) in chatList"
            :key="index"
            role="button"
            @click="goChat(item)"
          >
            <view class="avatar-wrap">
              <image
                mode="aspectFill"
                v-if="item.avatar"
                class="avatar"
                :src="item.avatar"
                :alt="item.nickName"
                @error="handleAvatarError($event, item)"
              />
              <view v-else class="avatar-placeholder">{{ (item.nickName || '?').charAt(0) }}</view>
              <view class="online-dot" v-if="item.isOnline"></view>
            </view>
            <view class="chat-info">
              <view class="chat-name-row">
                <text class="chat-name">{{ item.nickName }}</text>
              </view>
              <view class="chat-preview-row">
                <text class="chat-preview">{{ item.content }}</text>
                <text class="chat-time">{{ formatTime(item.sendTime) }}</text>
              </view>
            </view>
            <view class="unread-badge" v-if="item.unreadCount > 0">
              {{ item.unreadCount > 99 ? '99+' : item.unreadCount }}
            </view>
          </view>

          <StateBlock v-if="loadingChat && chatList.length === 0" state="loading" loading-text="加载中..." />
          <!-- 在线客服是固定入口，始终存在；空态只描述「私聊会话」，
               文案避免与客服行语义冲突 -->
          <StateBlock
            v-else-if="chatList.length === 0"
            state="empty"
            empty-text="暂无私聊消息"
            empty-icon="message"
            class="compact"
          />
        </view>

        <view v-if="activeTab === 'notice'" class="notice-list">
          <StateBlock v-if="loadingNotice && noticeList.length === 0" state="loading" loading-text="加载中..." />

          <template v-else>
            <view class="notice-header-row" v-if="noticeList.length > 0">
              <text class="notice-count">共 {{ noticeList.length }} 条通知</text>
              <text class="mark-all-read" role="button" @click="markAllRead">全部已读</text>
            </view>

            <view
              class="notice-item"
              :class="{ unread: !item.isRead }"
              v-for="(item, index) in noticeList"
              :key="index"
              role="button"
              @click="readNotice(item)"
            >
              <view class="notice-icon" :class="item.type">
                <AppIcon :name="getNoticeIcon(item.type)" :size="20" />
              </view>
              <view class="notice-info">
                <text class="notice-title">{{ item.title }}</text>
                <text class="notice-content">{{ item.content }}</text>
                <text class="notice-time">{{ formatTime(item.createTime) }}</text>
              </view>
              <view class="notice-unread-badge" v-if="!item.isRead"></view>
            </view>

            <StateBlock
              v-if="noticeList.length === 0"
              state="empty"
              empty-text="暂无通知"
              empty-icon="bell"
            />
          </template>
        </view>
      </view>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { onHide, onPageScroll, onShow, onUnload } from '@dcloudio/uni-app'
import { useRouter } from '@/common/route'
import { useUserStore } from '../store/user-info'
import {
  readScrollTop,
  restoreTabState,
  saveScrollTop,
  saveTabState,
  setTabStateOwner
} from '../common/tabState'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import AppIcon from '@/components/AppIcon.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { useChatStore } from '../store/chat'
import { notificationCenterService } from '../services/notificationCenterService'
import chatService from '../services/chatService'
import homeService from '../services/homeService'
import { DEFAULT_AVATAR } from '../common/constants'
import storage from '../common/storage'
import { formatTimeAgo } from '../common/time'
import { formatMessagePreview } from '../utils/chatMessage'

const router = useRouter()
const chatStore = useChatStore()

const activeTab = ref('chat')
const chatUnread = ref(0)
const noticeUnread = ref(0)
const chatList = ref([])
const noticeList = ref([])
const kefuTime = ref('')
const loadingChat = ref(true)
const loadingNotice = ref(true)
let noticeUnsubscribe = null

const userStore = useUserStore()
const TAB_STATE_PATH = '/preferred'
const tabOwnerId = () => userStore.profile?.userId || ''

// 主 Tab 用 reLaunch 切页会重建本页：优先恢复上次离开时的会话/通知列表与当前 Tab，
// 避免骨架屏 + 滚动归零。快照超过 30s 视为过期，列表照常先渲染，但仍静默刷新一次。
const tabRestore = restoreTabState(TAB_STATE_PATH, tabOwnerId(), (snapshot) => {
  if (typeof snapshot.activeTab === 'string') activeTab.value = snapshot.activeTab
  if (Array.isArray(snapshot.chatList)) {
    // 旧快照里礼物/红包预览可能是原始 JSON，恢复时同样转成可读文案
    chatList.value = snapshot.chatList.map(item => ({
      ...item,
      content: formatMessagePreview(item.content)
    }))
  }
  if (Array.isArray(snapshot.noticeList)) noticeList.value = snapshot.noticeList
  if (typeof snapshot.chatUnread === 'number') chatUnread.value = snapshot.chatUnread
  if (typeof snapshot.noticeUnread === 'number') noticeUnread.value = snapshot.noticeUnread
  if (typeof snapshot.kefuTime === 'string') kefuTime.value = snapshot.kefuTime
  // 有快照时列表可直接渲染，不能停留在首载 loading 态
  loadingChat.value = false
  loadingNotice.value = false
})
const restoredScrollTop = tabRestore.restored ? readScrollTop(TAB_STATE_PATH) : 0
let pageScrollTop = restoredScrollTop
// 固定高度模式下滚动发生在 PageLayout 内部容器，onPageScroll 不触发，
// 改用 PageLayout 透传的 scroll 事件记录位置
const layoutRef = ref(null)
const onInnerScroll = ({ scrollTop }) => {
  pageScrollTop = Number(scrollTop) || 0
}
onPageScroll(({ scrollTop }) => {
  pageScrollTop = Number(scrollTop) || 0
})

// 固定高度模式下恢复内部滚动位置（替代 uni.pageScrollTo）
const restoreInnerScrollTop = (top, retries = 2) => {
  const t = Number(top)
  if (!Number.isFinite(t) || t <= 0) return
  const doScroll = () => {
    if (layoutRef.value && typeof layoutRef.value.scrollTo === 'function') {
      layoutRef.value.scrollTo(t)
    }
  }
  doScroll()
  const times = Math.max(0, Number(retries) || 0)
  for (let i = 0; i < times; i++) setTimeout(doScroll, 120 * (i + 1))
}

// onHide 在 reLaunch 销毁前触发，onUnload 兜底；两者都触发时只保存一次
let tabStateSaved = false
const saveTabSnapshot = () => {
  if (tabStateSaved) return
  tabStateSaved = true
  saveTabState(TAB_STATE_PATH, {
    activeTab: activeTab.value,
    chatList: chatList.value,
    noticeList: noticeList.value,
    chatUnread: chatUnread.value,
    noticeUnread: noticeUnread.value,
    kefuTime: kefuTime.value
  })
  saveScrollTop(TAB_STATE_PATH, pageScrollTop)
}
onHide(saveTabSnapshot)
onUnload(saveTabSnapshot)

// ============ 消息已读状态的本地持久化 ============
// 消息页使用 mock 数据，refresh 时会重新初始化未读状态，导致刷新前用户已做的
// "已读"操作被抹掉。这里把"已读会话/已读通知"的 id 集合持久化到 localStorage，
// 刷新后据此把对应条目的未读归零，从而保证刷新前后状态、角标完全一致。
const MSG_STATE_KEY = 'preferred_message_state'

const loadMsgState = () => {
  try {
    const raw = storage.getItem(MSG_STATE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        readChatIds: Array.isArray(parsed.readChatIds) ? parsed.readChatIds : [],
        readNoticeIds: Array.isArray(parsed.readNoticeIds) ? parsed.readNoticeIds : []
      }
    }
  } catch (e) {
    console.warn('读取消息已读状态失败:', e)
  }
  return { readChatIds: [], readNoticeIds: [] }
}

const saveMsgState = (state) => {
  try {
    storage.setItem(MSG_STATE_KEY, JSON.stringify(state))
  } catch (e) {
    console.warn('保存消息已读状态失败:', e)
  }
}

const msgState = loadMsgState()

const markChatRead = (id) => {
  if (!msgState.readChatIds.includes(id)) {
    msgState.readChatIds.push(id)
    saveMsgState(msgState)
  }
}

const markNoticeRead = (id) => {
  if (!msgState.readNoticeIds.includes(id)) {
    msgState.readNoticeIds.push(id)
    saveMsgState(msgState)
  }
}

const formatTime = (timestamp) => formatTimeAgo(timestamp, { fallback: 'cn' })

const loadChatList = async (silent = false) => {
  if (!silent) loadingChat.value = true
  try {
    const res = await chatService.getChatList(1, 50)
    const rows = res?.data?.list || res?.data || []
    chatList.value = (Array.isArray(rows) ? rows : []).map(c => {
      const rawTime = c.sendTime || c.lastMessageTime || 0
      return {
        id: c.id ?? (c.fromId ?? c.toId),
        toId: c.fromId ?? c.toId,
        nickName: c.nickname || c.nickName || '用户',
        avatar: c.avatar || DEFAULT_AVATAR,
        content: formatMessagePreview(c.content || c.lastMessage || ''),
        sendTime: rawTime ? (rawTime < 1e12 ? rawTime * 1000 : rawTime) : Date.now(),
        unreadCount: Number(c.unreadCount) || 0,
        isOnline: !!c.online
      }
    })

    // U-22：不再用本地已读集合永久压制会话未读；
    // 未读数以服务端 chat/list 与 socket unreadMap 为准，进入会话时由 mark-read 接口清零。
    // 合并 Socket unreadMap 未读数：取 mock 数据与 socket 中的较大值
    const unreadMap = chatStore.unreadMap || {}
    // 防御：持久化恢复的 unreadMap 可能含脏数据（对象/字符串），只保留有效数字计数
    const safeUnread = {}
    for (const [userId, count] of Object.entries(unreadMap)) {
      const n = Number(count)
      if (Number.isFinite(n) && n > 0) {
        safeUnread[userId] = n
      }
    }
    chatList.value.forEach(item => {
      const socketUnread = safeUnread[item.toId] || 0
      if (socketUnread > (Number(item.unreadCount) || 0)) {
        item.unreadCount = socketUnread
      }
    })

    // 角标：mock 列表中未读消息总数 + Socket 中有未读但不在 mock 列表中的额外消息数
    const inListCount = chatList.value.reduce((sum, item) => sum + (Number(item.unreadCount) || 0), 0)
    const extraFromSocket = Object.entries(safeUnread)
      .filter(([userId, count]) => !chatList.value.some(c => c.toId === parseInt(userId)))
      .reduce((sum, [userId, count]) => sum + count, 0)
    chatUnread.value = inListCount + extraFromSocket
    chatStore.setChatUnread(chatUnread.value)
  } catch (error) {
    console.error('加载聊天列表失败:', error)
  } finally {
    if (!silent) loadingChat.value = false
  }
}

const loadNoticeList = async (silent = false) => {
  if (!silent) loadingNotice.value = true
  try {
    // 通知中心消费服务端互动通知（Mongo notifications）
    const res = await notificationCenterService.getList(1, 50)
    const payload = res?.data || {}
    noticeList.value = (payload.list || []).map(n => ({
      id: n.id,
      type: n.typeName || 'system',
      title: n.title,
      content: n.content,
      createTime: n.createTime ? (n.createTime < 1e12 ? n.createTime * 1000 : n.createTime) : Date.now(),
      isRead: !!n.isRead
    }))

    // 关键：应用本地持久化的已读状态，使刷新后通知未读数与刷新前完全一致
    noticeList.value.forEach(item => {
      if (msgState.readNoticeIds.includes(item.id)) {
        item.isRead = true
      }
    })

    noticeUnread.value = noticeList.value.filter(item => !item.isRead).length
    chatStore.setNoticeUnread(noticeUnread.value)
  } catch (error) {
    console.error('加载通知列表失败:', error)
  } finally {
    if (!silent) loadingNotice.value = false
  }
}

const updateKefuTime = () => {
  // 客服入口是常驻功能，不伪造「1小时前」这类会话时间
  kefuTime.value = '在线'
}

const switchTab = (tab) => {
  activeTab.value = tab
}

const goKefu = async () => {
  // 客服账号来自服务端配置；未配置时进入客服页看热线/常见问题，
  // 不再跳 /chat-room/kefu（targetUserId=0 的空会话）。
  try {
    const res = await homeService.getSupport()
    const agents = (res && res.data && Array.isArray(res.data.agents)) ? res.data.agents : []
    const first = agents.find((a) => a && Number(a.userId) > 0)
    if (first) {
      router.push(`/chat-room/${first.userId}`)
      return
    }
  } catch (e) { /* 回退客服页 */ }
  router.push('/customer-service')
}

const goChat = (item) => {
  item.unreadCount = 0
  // 持久化"已读会话"，刷新后仍记为已读
  markChatRead(item.id)
  // 清除 Socket 中的未读计数
  chatStore.updateUnread(item.toId, 0)
  // 角标：mock 列表中未读消息总数 + Socket 中有未读但不在 mock 列表中的额外消息数
  const unreadMap = chatStore.unreadMap || {}
  const inListCount = chatList.value.reduce((sum, c) => sum + (Number(c.unreadCount) || 0), 0)
  const extraFromSocket = Object.entries(unreadMap)
    .filter(([userId, count]) => Number(count) > 0 && !chatList.value.some(c => c.toId === parseInt(userId)))
    .reduce((sum, [userId, count]) => sum + (Number(count) || 0), 0)
  chatUnread.value = inListCount + extraFromSocket
  chatStore.setChatUnread(chatUnread.value)
  router.push(`/chat-room/${item.toId}`)
}

const readNotice = (item) => {
  if (item.isRead) return
  item.isRead = true
  notificationCenterService.markRead(item.id).catch(() => {})
  // 持久化"已读通知"，刷新后仍保持一致
  markNoticeRead(item.id)
  noticeUnread.value = noticeList.value.filter(item => !item.isRead).length
  chatStore.setNoticeUnread(noticeUnread.value)
}

const markAllRead = () => {
  // 通知已读水位同步到服务端公告模块（跨设备/刷新后仍生效）
  notificationCenterService.markAllRead().catch(() => {})
  noticeList.value.forEach(item => {
    item.isRead = true
    // 持久化所有通知为已读，刷新后保持一致
    if (!msgState.readNoticeIds.includes(item.id)) {
      msgState.readNoticeIds.push(item.id)
    }
  })
  saveMsgState(msgState)
  noticeUnread.value = 0
  chatStore.setNoticeUnread(0)
}

const getNoticeIcon = (type) => {
  const iconMap = {
    like: 'heart-filled',
    follow: 'user',
    system: 'megaphone',
    reserve: 'calendar',
    gift: 'gift'
  }
  return iconMap[type] || 'bell'
}

const handleAvatarError = (event, item) => {
  // 图片加载失败时，回退到默认头像
  console.warn('头像加载失败:', item.nickName)
  item.avatar = DEFAULT_AVATAR
}

// 返回消息页时静默刷新会话与通知，不闪 loading、不重复首载
const refreshOnShow = () => {
  loadChatList(true)
  loadNoticeList(true)
}

onMounted(() => {
  if (tabRestore.restored) {
    // 列表已由快照渲染，等挂载后再恢复滚动位置（restoreInnerScrollTop 内部会补两次重试）
    restoreInnerScrollTop(restoredScrollTop)
    // 快照两个列表都为空（上次加载失败/无数据）时不锁死空态：仍静默拉一次
    if (tabRestore.needRefresh || (chatList.value.length === 0 && noticeList.value.length === 0)) refreshOnShow()
    return
  }
  updateKefuTime()
  loadChatList()
  loadNoticeList()
  // 订阅本地通知总线，新增通知实时刷新列表与角标
  // 互动通知暂未接 socket 实时推送，进入页面时拉取一次
})

onUnmounted(() => {
  if (noticeUnsubscribe) {
    noticeUnsubscribe()
  }
})
// 首次 onShow 由 onMounted 首载，后续 onShow（返回本页）才静默刷新
let __firstShow = true
onShow(() => {
  // 账号（含登出）变化时清空全部 Tab 缓存，避免跨账号恢复旧列表
  setTabStateOwner(tabOwnerId())
  tabStateSaved = false
  if (__firstShow) {
    __firstShow = false
    return
  }
  refreshOnShow()
})
</script>

<style scoped>
/* 内容壳口径（留白 / 模块间距）统一由 global.css 的 .page-content 提供 */
/* 本页内容壳上下留白统一为 8px（仅作用于消息页） */
.page-content {
  padding-top: var(--space-xs);
  padding-bottom: var(--space-xs);
}

/* 分段控件：替代原先通栏下划线 Tab，选中态用主色浅底胶囊 + 主色文字 */
.category-tabs {
  display: flex;
  /* 固定 40px 高，配合 .tab-item 同高，胶囊与容器贴合无溢出 */
  align-items: center;
  height: 40px;
  gap: var(--space-2xs);
  padding: 0 var(--space-2xs);
  background: var(--surface-sunken, #f2f3f7);
  border-radius: var(--radius-md);
}

.tab-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2xs);
  /* 分类切换热区与控件同高 40px */
  height: 40px;
  margin: 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color var(--duration-base) var(--ease-standard),
    color var(--duration-base) var(--ease-standard),
    box-shadow var(--duration-base) var(--ease-standard);
}

/* H5 把 <text> 编译成 <uni-text>，标签选择器需双写 */
.tab-item text,
.tab-item uni-text {
  font-size: var(--font-base);
  color: var(--text-secondary);
  transition: color var(--duration-base) var(--ease-standard);
}

.tab-item.active {
  background: var(--surface, #fff);
  box-shadow: var(--shadow-sm);
  /* 选中胶囊左侧留 4px，文字左对齐 */
  margin-left: 4px;
  text-align: left;
}

.tab-item.active text,
.tab-item.active uni-text {
  color: var(--color-primary);
  font-weight: 600;
}

.badge {
  background-color: var(--color-danger);
  color: #fff;
  font-size: var(--font-xs);
  padding: 0 var(--space-2xs);
  border-radius: var(--radius-pill);
  min-width: 18px;
  height: 18px;
  line-height: 18px;
  text-align: center;
  flex: none;
}

.content {
  width: 100%;
  box-sizing: border-box;
}

.chat-list,
.notice-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
}

/* 在线客服入口：去掉上下留白，左右收紧为 8px，固定行高 52px */
.chat-item.kefu-item {
  height: 52px;
  padding: 0 var(--space-xs);
}

/* 会话/通知行：卡片化 + 弱描边，替代原先满宽分割线 */
.chat-item,
.notice-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm);
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius, 12px);
  border: var(--card-border, 1px solid var(--border));
  cursor: pointer;
  transition: border-color var(--duration-base) var(--ease-standard);
}

/* 会话行压缩：固定 60px 高、四边 8px 留白 */
.chat-item {
  height: 60px;
  padding: var(--space-xs);
}

/* 通知行与会话行统一 60px 高，纵向收到 4px 留白以容纳标题/内容/时间三行 */
.notice-item {
  height: 60px;
  padding: var(--space-2xs) var(--space-xs);
}

@media (hover: hover) {
  .chat-item:hover,
  .notice-item:hover {
    border-color: var(--border-strong);
  }
}

.chat-item:active,
.notice-item:active {
  background: var(--surface-sunken, #f5f5f5);
}

.avatar-wrap {
  position: relative;
  flex: none;
}

.avatar-wrap.kefu {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
  background: var(--gradient-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.avatar,
.avatar-placeholder {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-md);
  object-fit: cover;
}

/* 普通会话行：头像收至 42px，与 60px 行高（8px 内边距 + 1px 描边）严格贴合 */
.chat-item:not(.kefu-item) .avatar-wrap,
.chat-item:not(.kefu-item) .avatar,
.chat-item:not(.kefu-item) .avatar-placeholder {
  width: 42px;
  height: 42px;
}

.avatar-placeholder {
  background: var(--gradient-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--font-2xl);
  font-weight: 600;
  color: #fff;
}

.online-dot {
  position: absolute;
  bottom: 2px;
  right: 2px;
  width: 12px;
  height: 12px;
  background-color: var(--color-success);
  border-radius: 50%;
  border: 2px solid var(--surface, #fff);
}

.chat-info {
  flex: 1;
  min-width: 0;
}

.chat-name-row {
  display: flex;
  align-items: center;
  margin-bottom: var(--space-2xs);
}

.chat-name {
  font-size: var(--font-base);
  font-weight: 400;
  color: var(--text-primary);
  /* 超长昵称截断，避免撑破行高或挤压右侧时间/未读数 */
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-preview-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.chat-preview {
  font-size: var(--font-sm);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.chat-time {
  flex: none;
  font-size: var(--font-xs);
  color: var(--text-muted);
  white-space: nowrap;
}

.unread-badge {
  flex: none;
  background-color: var(--color-danger);
  color: #fff;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
  min-width: 20px;
  text-align: center;
}

.notice-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 var(--space-xs);
}

.notice-count {
  font-size: var(--font-base);
  color: var(--text-secondary);
}

.mark-all-read {
  font-size: var(--font-base);
  color: var(--color-primary);
  cursor: pointer;
}

.mark-all-read:active {
  opacity: 0.7;
}

.notice-item.unread {
  background: var(--color-danger-soft);
}

html.dark .notice-item.unread {
  background: rgba(255, 77, 79, 0.12);
}

.notice-icon {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}

.notice-icon.like {
  background-color: var(--color-danger-soft);
  color: var(--color-danger);
}

.notice-icon.follow {
  background-color: rgba(102, 126, 234, 0.12);
  color: var(--color-primary);
}

.notice-icon.system {
  background-color: var(--color-warning-soft);
  color: var(--color-warning);
}

.notice-icon.reserve {
  background-color: var(--color-success-soft);
  color: var(--color-success);
}

.notice-icon.gift {
  background-color: rgba(255, 107, 107, 0.12);
  color: var(--color-price);
}

html.dark .notice-icon.follow,
html.dark .notice-icon.gift {
  background-color: rgba(255, 255, 255, 0.08);
}

.notice-info {
  flex: 1;
  min-width: 0;
}

.notice-title {
  display: block;
  font-size: var(--font-base);
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--space-2xs);
}

.notice-content {
  display: block;
  font-size: var(--font-sm);
  color: var(--text-secondary);
  margin-bottom: var(--space-2xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notice-time {
  font-size: var(--font-xs);
  color: var(--text-muted);
}

/* 未读圆点：比数字角标更轻，避免每条都挂一个红块 */
.notice-unread-badge {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--color-danger);
}

/* 会话列表空态紧跟固定「在线客服」入口，收紧留白避免像第二块内容 */
.compact {
  padding-top: var(--space-md);
}

/* 移动端消息预览统一 12px（桌面端保持 13px） */
@media (max-width: 767px) {
  .chat-preview {
    font-size: var(--font-xs);
  }
}
</style>
