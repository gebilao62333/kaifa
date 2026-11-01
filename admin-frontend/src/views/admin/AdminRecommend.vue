<template>
  <div>
    <div class="tabs">
      <button :class="['tab', { active: tab === 'system' }]" @click="tab = 'system'">系统推荐</button>
      <button :class="['tab', { active: tab === 'manual' }]" @click="tab = 'manual'">手动推荐</button>
      <button :class="['tab', { active: tab === 'friend' }]" @click="tab = 'friend'">交友推荐</button>
    </div>
    <div v-if="tab !== 'system'" class="page-actions">
      <input v-model="newUserId" placeholder="输入用户ID或昵称搜索..." class="search-input" @keyup.enter="searchUser" />
      <button class="btn-primary" @click="searchUser">搜索</button>
      <button class="btn-primary" @click="addManual">添加推荐</button>
      <button class="btn-primary" style="background:#52c41a" @click="saveToFrontend">{{ tab === 'friend' ? '保存' : '保存并发布' }}</button>
    </div>
    <div v-if="tab !== 'system' && searchResult" class="search-preview">
      <img :src="searchResult.avatar || defaultAvatar" class="user-avatar-small" />
      <span class="preview-name">{{ searchResult.nickname }}</span>
      <span class="preview-meta">ID: {{ searchResult.userId }}</span>
      <span class="preview-meta">¥{{ searchResult.price }}</span>
      <button class="btn-sm" @click="addSearched">添加</button>
      <button class="btn-sm" @click="searchResult = null">关闭</button>
    </div>
    <table class="data-table">
      <thead><tr><th>头像</th><th>昵称</th><th>标签</th><th>价格</th><th v-if="tab !== 'system'">置顶</th><th v-if="tab !== 'system'">操作</th></tr></thead>
      <tbody>
        <tr v-for="u in displayList" :key="u.userId">
          <td><img :src="u.avatar || defaultAvatar" class="user-avatar-small" /></td>
          <td>{{ u.nickName || u.nickname }}</td>
          <td>{{ (u.tags || []).join(', ') }}</td>
          <td>¥{{ u.price || u.servicePrice || 0 }}</td>
          <td v-if="tab !== 'system'">
            <button class="btn-sm" :disabled="isFirst(u)" @click="moveTop(u)">置顶</button>
          </td>
          <td v-if="tab !== 'system'">
            <button class="btn-sm danger" @click="removeManual(u)">移除</button>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="pagination" v-if="tab === 'system'">
      <button :disabled="page <= 1" @click="page--; loadSystem()">上一页</button>
      <span>第 {{ page }} / {{ totalPages }} 页 (共 {{ total }} 条)</span>
      <button :disabled="page >= totalPages" @click="page++; loadSystem()">下一页</button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useAdminApi } from '../../composables/useAdminApi'
import { useToast } from '../../composables/useToast'
import { askConfirm } from '../../composables/useConfirm'
const { page, pageSize, total, totalPages, getHost, getHeaders, formatTime } = useAdminApi()
const toast = useToast()
const tab = ref('system')
const newUserId = ref('')
const defaultAvatar = 'https://api.dicebear.com/7.x/avataaars/svg?seed=default'
const systemList = ref([])
// 手动推荐：后端为唯一真源（GET/PUT /api/admin/recommend），
// C 端首页「猜你喜欢」消费同一份配置（/api/games/companions?scene=recommend）
const manualList = ref([])
// 交友推荐：暂存本地，未接发布链路
const friendList = ref([])

const isFriend = computed(() => tab.value === 'friend')
const activeList = computed(() => isFriend.value ? friendList : manualList)
const displayList = computed(() => tab.value === 'system' ? systemList.value : activeList.value.value)

const FRIEND_STORAGE_KEY = 'admin_friend_recommend_users'
const getFriendStorage = () => {
  try { return JSON.parse(localStorage.getItem(FRIEND_STORAGE_KEY) || '[]') } catch { return [] }
}
// 交友推荐改动即时落 localStorage；手动推荐统一走「保存并发布」写后端
const persistActive = () => {
  if (isFriend.value) localStorage.setItem(FRIEND_STORAGE_KEY, JSON.stringify(friendList.value))
}

const loadSystem = async () => {
  try {
    const res = await fetch(`${getHost()}/api/admin/users?page=${page.value}&pageSize=${pageSize.value}`, { headers: getHeaders() })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) { systemList.value = result.data.list || result.data || []; total.value = result.data.pagination?.total || systemList.value.length }
  } catch (e) { toast.error('加载推荐用户失败') }
}

const loadManual = async () => {
  try {
    const res = await fetch(`${getHost()}/api/admin/recommend`, { headers: getHeaders() })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) manualList.value = result.data.list || []
  } catch (e) { toast.error('加载手动推荐失败') }
}

const normalizeUser = (u, fallbackId) => ({
  userId: u.userId || fallbackId,
  nickname: u.nickname || u.nickName || '用户' + (u.userId || fallbackId),
  avatar: u.avatar || defaultAvatar,
  tags: u.tags || ['推荐'],
  price: u.servicePrice || u.price || 50,
  vip: Number(u.vip) === 1
})

const addToActive = (userInfo) => {
  const list = activeList.value.value
  if (list.find(u => String(u.userId) === String(userInfo.userId))) {
    toast.info('该用户已在推荐列表中')
    return false
  }
  activeList.value.value = [...list, userInfo]
  persistActive()
  toast.success('添加成功')
  return true
}

// 搜索：纯数字按用户ID精确查，否则按昵称模糊查取第一条，结果预览后再添加
const searchResult = ref(null)
const searchUser = async () => {
  const kw = newUserId.value.trim()
  if (!kw) return
  searchResult.value = null
  try {
    if (/^\d+$/.test(kw)) {
      const res = await fetch(`${getHost()}/api/admin/users/${kw}`, { headers: getHeaders() })
      const result = await res.json()
      if (result.code === 200 || result.code === 0) {
        searchResult.value = normalizeUser(result.data, kw)
        return
      }
    } else {
      const res = await fetch(`${getHost()}/api/admin/users?page=1&pageSize=1&nickname=${encodeURIComponent(kw)}`, { headers: getHeaders() })
      const result = await res.json()
      if (result.code === 200 || result.code === 0) {
        const rows = result.data.list || result.data || []
        if (rows.length) {
          searchResult.value = normalizeUser(rows[0], rows[0].userId)
          return
        }
      }
    }
    toast.info('未找到该用户')
  } catch (e) { toast.error('搜索失败') }
}

const addSearched = () => {
  if (searchResult.value && addToActive(searchResult.value)) {
    searchResult.value = null
    newUserId.value = ''
  }
}

const addManual = async () => {
  const uid = newUserId.value.trim()
  if (!uid) return
  let userInfo = { userId: uid, nickname: '用户' + uid, avatar: defaultAvatar, tags: ['推荐'], price: 50 }
  try {
    const res = await fetch(`${getHost()}/api/admin/users/${uid}`, { headers: getHeaders() })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) userInfo = normalizeUser(result.data, uid)
  } catch (e) { toast.error('获取用户信息失败') }
  if (addToActive(userInfo)) newUserId.value = ''
}

const removeManual = async (u) => {
  if (!(await askConfirm('确定移除此推荐?'))) return
  activeList.value.value = activeList.value.value.filter(x => x.userId !== u.userId)
  persistActive()
}

// 列表顺序即 C 端展示顺序，置顶 = 移到最前
const isFirst = (u) => activeList.value.value[0] === u
const moveTop = (u) => {
  const list = [...activeList.value.value]
  const idx = list.findIndex(x => x.userId === u.userId)
  if (idx > 0) {
    list.splice(idx, 1)
    list.unshift(u)
    activeList.value.value = list
    persistActive()
  }
}

const saveToFrontend = async () => {
  if (isFriend.value) {
    persistActive()
    toast.success('已保存')
    return
  }
  try {
    const userIds = manualList.value.map(u => Number(u.userId))
    const res = await fetch(`${getHost()}/api/admin/recommend`, {
      method: 'PUT', headers: getHeaders(), body: JSON.stringify({ userIds })
    })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) {
      toast.success('已发布，首页「猜你喜欢」将按此展示')
    } else {
      toast.error(result.message || '保存失败')
    }
  } catch (e) { toast.error('保存失败') }
}

onMounted(() => {
  friendList.value = getFriendStorage()
  loadManual()
  loadSystem()
})
</script>

<style scoped>
.tabs { display: flex; gap: 0; margin-bottom: 16px; }
.tab { padding: 8px 20px; border: 1px solid #d9d9d9; background: #fff; cursor: pointer; font-size: 14px; }
.tab:first-child { border-radius: 4px 0 0 4px; }
.tab:last-child { border-radius: 0 4px 4px 0; }
.tab.active { background: #1890ff; color: #fff; border-color: #1890ff; }
.page-actions { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; }
.search-preview { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; padding: 10px 12px; background: #f6ffed; border: 1px solid #b7eb8f; border-radius: 6px; }
.preview-name { font-weight: 600; font-size: 14px; }
.preview-meta { color: #666; font-size: 13px; }
.search-input { padding: 8px 12px; border: 1px solid #d9d9d9; border-radius: 4px; width: 200px; }
.btn-primary { padding: 8px 16px; background: #1890ff; color: #fff; border: none; border-radius: 4px; cursor: pointer; }
.data-table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
.data-table th { text-align: left; padding: 12px; background: #fafafa; color: #666; font-size: 13px; font-weight: 600; }
.data-table td { padding: 10px 12px; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
.user-avatar-small { width: 36px; height: 36px; border-radius: 50%; }
.btn-sm { padding: 4px 10px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; font-size: 12px; margin-right: 4px; }
.btn-sm.danger { color: #ff4d4f; border-color: #ff4d4f; }
.btn-sm:disabled { opacity: 0.5; cursor: not-allowed; }
.pagination { display: flex; align-items: center; gap: 12px; justify-content: center; padding: 16px; font-size: 13px; color: #666; }
.pagination button { padding: 6px 12px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; }
.pagination button:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
