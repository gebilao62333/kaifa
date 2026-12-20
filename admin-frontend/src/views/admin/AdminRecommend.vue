<template>
  <div>
    <div class="tabs">
      <button :class="['tab', { active: tab === 'manual' }]" @click="tab = 'manual'">首页推荐</button>
      <button :class="['tab', { active: tab === 'friend' }]" @click="tab = 'friend'">交友推荐</button>
      <button :class="['tab', { active: tab === 'offline' }]" @click="tab = 'offline'">线下推荐</button>
      <button :class="['tab', { active: tab === 'online' }]" @click="tab = 'online'">线上推荐</button>
    </div>
    <div class="page-actions">
      <input v-model="newUserId" placeholder="输入用户ID或昵称搜索..." class="search-input" @keyup.enter="searchUser" />
      <button class="btn-primary" @click="searchUser">搜索</button>
      <button class="btn-primary" @click="addManual">添加推荐</button>
    </div>
    <div v-if="searchResult" class="search-preview">
      <img :src="searchResult.avatar || defaultAvatar" class="user-avatar-small" />
      <span class="preview-name">{{ searchResult.nickname }}</span>
      <span class="preview-meta">ID: {{ searchResult.userId }}</span>
      <span class="preview-meta">¥{{ searchResult.price }}</span>
      <button class="btn-sm" @click="addSearched">添加</button>
      <button class="btn-sm" @click="searchResult = null">关闭</button>
    </div>
    <table class="data-table">
      <thead><tr><th>头像</th><th>昵称</th><th>标签</th><th>价格</th><th>推荐时间</th><th>置顶</th><th>操作</th></tr></thead>
      <tbody>
        <tr v-for="u in displayList" :key="u.userId">
          <td><img :src="u.avatar || defaultAvatar" class="user-avatar-small" /></td>
          <td>{{ u.nickName || u.nickname }}</td>
          <td>{{ (u.tags || []).join(', ') }}</td>
          <td>¥{{ u.price || u.servicePrice || 0 }}</td>
          <td>
            <select v-model="u.durationPick" class="duration-select" @change="persist()">
              <option v-for="opt in DURATION_OPTIONS" :key="String(opt.value)" :value="opt.value">{{ opt.label }}</option>
            </select>
            <div class="expire-hint">{{ formatExpire(u) }}</div>
          </td>
          <td>
            <button class="btn-sm" :disabled="isFirst(u)" @click="moveTop(u)">置顶</button>
          </td>
          <td>
            <button class="btn-sm danger" @click="removeManual(u)">移除</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useAdminApi } from '../../composables/useAdminApi'
import { useToast } from '../../composables/useToast'
import { askConfirm } from '../../composables/useConfirm'
const { getHost, getHeaders } = useAdminApi()
const toast = useToast()
const tab = ref('manual')
const newUserId = ref('')
const defaultAvatar = 'https://api.dicebear.com/7.x/avataaars/svg?seed=default'
// 四个推荐位：后端为唯一真源（GET/PUT /api/admin/recommend?scene=xxx），
// C 端消费：manual→首页「热门推荐」(scene=recommend)，friend→交友页「推荐」(scene=friend)，
// offline/online→线下/线上搭子列表（scene=offline/online）
const manualList = ref([])
const friendList = ref([])
const offlineList = ref([])
const onlineList = ref([])

const SCENE_MAP = { manual: 'recommend', friend: 'friend', offline: 'offline', online: 'online' }
const LIST_MAP = { manual: manualList, friend: friendList, offline: offlineList, online: onlineList }

// 推荐时间按「生效时长」设置：保存时由服务端换算到期时间；
// 「保持当前」不改变已有到期时间，「长期有效」表示不过期
const DURATION_OPTIONS = [
  { label: '保持当前', value: '' },
  { label: '长期有效', value: 0 },
  { label: '1小时', value: 1 },
  { label: '3小时', value: 3 },
  { label: '6小时', value: 6 },
  { label: '12小时', value: 12 },
  { label: '1天', value: 24 },
  { label: '3天', value: 72 },
  { label: '7天', value: 168 }
]

const formatExpire = (u) => {
  const ts = Number(u.expireTime) || 0
  if (!ts) return '长期有效'
  const d = new Date(ts * 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return `到期 ${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 即时持久化：所有变更（添加/移除/置顶/到期）都立即 PUT 到后端，
// 移除独立「保存并发布」按钮，一次操作一步生效；失败时回滚界面态。
const persisting = ref(false)
let snapshotBefore = null
const snapActive = () => activeList.value.value.map(u => ({ ...u }))
const persist = async (silent = false) => {
  if (persisting.value) return false
  persisting.value = true
  snapshotBefore = snapActive()
  try {
    const entries = activeList.value.value.map(u => {
      const entry = { userId: Number(u.userId) }
      if (u.durationPick === '' || u.durationPick === undefined || u.durationPick === null) {
        entry.expireTime = Number(u.expireTime) || 0
      } else {
        entry.durationHours = Number(u.durationPick) || 0
      }
      return entry
    })
    const res = await fetch(`${getHost()}/api/admin/recommend`, {
      method: 'PUT', headers: getHeaders(), body: JSON.stringify({ scene: SCENE_MAP[tab.value], entries })
    })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) {
      // 服务端换算到期时间后回显最新配置（保持前端与后端一致）
      await loadRecommend(tab.value)
      if (!silent) toast.success('已发布')
      return true
    }
    // 业务错误回滚
    activeList.value.value = snapshotBefore.map(u => ({ ...u }))
    toast.error(result.message || '保存失败')
    return false
  } catch (e) {
    activeList.value.value = snapshotBefore.map(u => ({ ...u }))
    toast.error('保存失败')
    return false
  } finally {
    persisting.value = false
    snapshotBefore = null
  }
}

const activeList = computed(() => LIST_MAP[tab.value] || manualList)
const displayList = computed(() => activeList.value.value)

// 每个 tab 的列表独立加载一次，切换 tab 时按需拉取
const loadedTabs = new Set()
const loadRecommend = async (tabKey) => {
  try {
    const res = await fetch(`${getHost()}/api/admin/recommend?scene=${SCENE_MAP[tabKey]}`, { headers: getHeaders() })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) {
      // durationPick='' 表示不修改已有到期时间，避免只切换 tab 就把推荐改成长期
      LIST_MAP[tabKey].value = (result.data.list || []).map(u => ({ ...u, durationPick: '' }))
      loadedTabs.add(tabKey)
    }
  } catch (e) { toast.error('加载推荐列表失败') }
}

const normalizeUser = (u, fallbackId) => ({
  userId: u.userId || fallbackId,
  nickname: u.nickname || u.nickName || '用户' + (u.userId || fallbackId),
  avatar: u.avatar || defaultAvatar,
  tags: u.tags || ['推荐'],
  price: u.servicePrice || u.price || 50,
  expireTime: Number(u.expireTime) || 0,
  vip: Number(u.vip) === 1
})

const addToActive = async (userInfo) => {
  const list = activeList.value.value
  if (list.find(u => String(u.userId) === String(userInfo.userId))) {
    toast.info('该用户已在推荐列表中')
    return false
  }
  activeList.value.value = [...list, userInfo]
  // 立即发布，失败自动回滚
  const ok = await persist()
  if (!ok) return false
  toast.success('已添加并发布')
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
  if (searchResult.value && addToActive({ ...searchResult.value, expireTime: 0, durationPick: 0 })) {
    searchResult.value = null
    newUserId.value = ''
  }
}

const addManual = async () => {
  const uid = newUserId.value.trim()
  if (!uid) return
  let userInfo = {
    userId: uid,
    nickname: '用户' + uid,
    avatar: defaultAvatar,
    tags: ['推荐'],
    price: 50,
    expireTime: 0,
    durationPick: 0
  }
  try {
    const res = await fetch(`${getHost()}/api/admin/users/${uid}`, { headers: getHeaders() })
    const result = await res.json()
    if (result.code === 200 || result.code === 0) {
      userInfo = { ...normalizeUser(result.data, uid), expireTime: 0, durationPick: 0 }
    }
  } catch (e) { toast.error('获取用户信息失败') }
  if (addToActive(userInfo)) newUserId.value = ''
}

const removeManual = async (u) => {
  if (!(await askConfirm('确定移除此推荐?'))) return
  activeList.value.value = activeList.value.value.filter(x => x.userId !== u.userId)
  await persist()
}

// 列表顺序即 C 端展示顺序，置顶 = 移到最前
const isFirst = (u) => activeList.value.value[0] === u
const moveTop = async (u) => {
  const list = [...activeList.value.value]
  const idx = list.findIndex(x => x.userId === u.userId)
  if (idx > 0) {
    list.splice(idx, 1)
    list.unshift(u)
    activeList.value.value = list
    await persist()
  }
}

// 切换 tab 时按需拉取该推荐位配置（每 tab 只拉一次）
watch(tab, (t) => {
  if (!loadedTabs.has(t)) loadRecommend(t)
})

onMounted(() => {
  loadRecommend(tab.value)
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
.duration-select { padding: 4px 6px; border: 1px solid #d9d9d9; border-radius: 4px; font-size: 12px; }
.expire-hint { margin-top: 2px; color: #999; font-size: 11px; }
</style>
