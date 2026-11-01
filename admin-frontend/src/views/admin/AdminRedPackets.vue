<template>
  <div>
    <div class="page-actions">
      <input v-model="filters.packetNo" placeholder="红包号（精确）" class="search-input" @keyup.enter="search" />
      <input v-model="filters.senderId" placeholder="发送人ID" class="search-input narrow" @keyup.enter="search" />
      <select v-model="filters.status" class="search-input narrow" @change="search">
        <option value="">全部状态</option>
        <option value="0">进行中</option>
        <option value="1">已领完</option>
      </select>
      <button class="btn" @click="search">查询</button>
    </div>

    <div v-if="loading" class="loading-wrap"><div class="spinner"></div><span>加载中...</span></div>
    <table class="data-table" v-else>
      <thead>
        <tr>
          <th>ID</th><th>红包号</th><th>发送人</th><th>类型</th><th>总金额</th>
          <th>领取进度</th><th>状态</th><th>创建时间</th><th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in list" :key="p.id">
          <td>{{ p.id }}</td>
          <td class="mono">{{ p.packetNo }}</td>
          <td>{{ p.senderNickname || p.senderId || '-' }}</td>
          <td>{{ p.type === 'lucky' ? '拼手气' : '普通' }}</td>
          <td>¥{{ money(p.totalAmount) }}</td>
          <td>{{ p.claimedNum }}/{{ p.totalNum }}（¥{{ money(p.claimedAmount) }}）</td>
          <td><span :class="['tag', statusClass(p)]">{{ statusText(p) }}</span></td>
          <td>{{ formatTime(p.createTime ? p.createTime * 1000 : '') }}</td>
          <td><button class="btn danger" @click="remove(p)">删除</button></td>
        </tr>
        <tr v-if="!list.length"><td colspan="9" class="empty">暂无红包记录</td></tr>
      </tbody>
    </table>

    <div class="pagination">
      <button :disabled="page <= 1" @click="page--; loadList()">上一页</button>
      <span>第 {{ page }} / {{ totalPages }} 页（共 {{ total }} 条）</span>
      <button :disabled="page >= totalPages" @click="page++; loadList()">下一页</button>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import adminService from '../../services/adminService'
import { useAdminApi } from '../../composables/useAdminApi'
import { useToast } from '../../composables/useToast'
import { askConfirm } from '../../composables/useConfirm'

const { page, pageSize, total, totalPages, formatTime } = useAdminApi()
const toast = useToast()
const list = ref([])
const loading = ref(false)
const filters = reactive({ packetNo: '', senderId: '', status: '' })

const money = (n) => (Number(n) || 0).toFixed(2)

const isExpired = (p) => p.status === 0 && Number(p.expireTime) > 0 && Number(p.expireTime) * 1000 < Date.now()
const statusText = (p) => {
  if (p.status === 1) return '已领完'
  if (isExpired(p)) return '已过期'
  return '进行中'
}
const statusClass = (p) => (p.status === 1 || isExpired(p) ? 'done' : 'active')

const loadList = async () => {
  loading.value = true
  try {
    const res = await adminService.getRedPackets({
      page: page.value,
      pageSize: pageSize.value,
      packetNo: filters.packetNo.trim() || undefined,
      senderId: filters.senderId.trim() || undefined,
      status: filters.status
    })
    if (res.code === 200 || res.code === 0) {
      list.value = res.data.list || []
      total.value = res.data.pagination?.total || 0
    }
  } catch (e) {
    toast.error('加载失败: ' + (e.message || '网络错误'))
  } finally {
    loading.value = false
  }
}

const search = () => {
  page.value = 1
  loadList()
}

const remove = async (p) => {
  const hasRemain = Number(p.remainAmount) > 0 && Number(p.remainNum) > 0
  const tip = hasRemain
    ? `红包 ${p.packetNo} 仍有未领取余额 ¥${money(p.remainAmount)}，删除后不会回补资金。确认强制删除？`
    : `确认删除红包 ${p.packetNo}？`
  if (!(await askConfirm(tip))) return

  try {
    await adminService.deleteRedPacket(p.id, hasRemain)
    toast.success('红包记录已删除')
    if (list.value.length === 1 && page.value > 1) page.value--
    loadList()
  } catch (e) {
    toast.error('删除失败: ' + (e.message || '未知错误'))
  }
}

onMounted(loadList)
</script>

<style scoped>
.loading-wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 60px; color: #999; gap: 12px; }
.spinner { width: 32px; height: 32px; border: 3px solid #f0f0f0; border-top-color: #1890ff; border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.page-actions { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.search-input { padding: 8px 12px; border: 1px solid #d9d9d9; border-radius: 4px; width: 220px; }
.search-input.narrow { width: 140px; }
.btn { padding: 8px 16px; border: 1px solid #1890ff; border-radius: 4px; background: #1890ff; color: #fff; cursor: pointer; }
.btn.danger { padding: 4px 10px; border-color: #ff4d4f; background: #fff; color: #ff4d4f; }
.data-table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05); }
.data-table th { text-align: left; padding: 12px; background: #fafafa; color: #666; font-size: 13px; font-weight: 600; white-space: nowrap; }
.data-table td { padding: 10px 12px; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
.mono { font-family: Consolas, Monaco, monospace; font-size: 12px; }
.empty { text-align: center; color: #999; padding: 24px; }
.tag { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 12px; }
.tag.active { background: #e6f7ff; color: #1890ff; }
.tag.done { background: #f5f5f5; color: #999; }
.pagination { display: flex; align-items: center; gap: 12px; justify-content: center; padding: 16px; font-size: 13px; color: #666; }
.pagination button { padding: 6px 12px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; }
.pagination button:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
