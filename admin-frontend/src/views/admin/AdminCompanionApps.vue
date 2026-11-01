<template>
  <div>
    <div class="page-actions">
      <div class="status-tabs">
        <button
          v-for="tab in statusTabs"
          :key="tab.value"
          :class="['status-tab', { active: filterStatus === tab.value }]"
          @click="selectStatus(tab.value)"
        >{{ tab.label }}</button>
      </div>
      <div class="page-actions-right">
        <button class="logs-btn" @click="openLogs">操作日志</button>
        <button
          :class="['global-switch', { on: allPaused }]"
          :disabled="globalSwitching"
          :aria-pressed="allPaused"
          @click="toggleGlobalPause"
        >
          <span class="switch-track"><span class="switch-knob"></span></span>
          <span class="switch-label">{{ allPaused ? '业务申请已暂停' : '暂停业务申请' }}</span>
        </button>
        <span class="total-hint">共 {{ total }} 条申请</span>
      </div>
    </div>

    <div v-if="loading" class="loading-wrap"><div class="spinner"></div><span>加载中...</span></div>

    <table class="data-table" v-else>
      <thead>
        <tr>
          <th>ID</th><th>申请人</th><th>业务</th><th>游戏/服务</th><th>价格</th>
          <th>状态</th><th>申请时间</th><th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="a in list" :key="a.id">
          <td>{{ a.id }}</td>
          <td>
            <div class="applicant">
              <img v-if="a.userAvatar" :src="a.userAvatar" class="applicant-avatar" alt="" />
              <div class="applicant-meta">
                <span class="applicant-name">{{ a.userName || '用户' + a.userId }}</span>
                <span class="applicant-id">ID: {{ a.userId }}</span>
              </div>
            </div>
          </td>
          <td>{{ a.serviceType === 'offline' ? '线下搭子' : '线上搭子' }}</td>
          <td>{{ a.gameName || '-' }}</td>
          <td>¥{{ a.price || 0 }}</td>
          <td><span :class="['status-tag', appStatusClass(a.status)]">{{ appStatusText(a.status) }}</span></td>
          <td>{{ formatTime(a.createTime) }}</td>
          <td class="ops">
            <button class="btn-sm" @click="openDetail(a)">查看</button>
            <button class="btn-sm success" v-if="a.status !== 2 && a.status !== 3" @click="approve(a)">通过</button>
            <button class="btn-sm" v-if="a.status === 2" @click="pause(a)">暂停</button>
            <button class="btn-sm success" v-if="a.status === 3" @click="resume(a)">恢复</button>
            <button class="btn-sm warn" v-if="a.status !== 0" @click="openReject(a)">驳回</button>
            <button class="btn-sm danger" @click="removeApp(a)">删除</button>
          </td>
        </tr>
        <tr v-if="!list.length">
          <td colspan="8" class="empty-cell">暂无申请记录</td>
        </tr>
      </tbody>
    </table>

    <div class="pagination" v-if="!loading">
      <button :disabled="page <= 1" @click="goPrev">上一页</button>
      <span>第 {{ page }} / {{ totalPages }} 页 (共 {{ total }} 条)</span>
      <button :disabled="page >= totalPages" @click="goNext">下一页</button>
    </div>

    <!-- 详情弹窗 -->
    <div class="modal-overlay" v-if="showDetail" @click.self="showDetail = false">
      <div class="detail-modal">
        <div class="detail-header">
          <h3>申请详情</h3>
          <button class="close-btn" @click="showDetail = false">&times;</button>
        </div>
        <div class="detail-body" v-if="detailLoading">
          <div class="loading-wrap"><div class="spinner"></div><span>加载中...</span></div>
        </div>
        <div class="detail-body" v-else>
          <div class="detail-section-title">申请人</div>
          <div class="detail-row"><span class="detail-label">昵称</span><span>{{ detailItem.userName || '-' }}</span></div>
          <div class="detail-row"><span class="detail-label">用户ID</span><span>{{ detailItem.userId }}</span></div>
          <div class="detail-row"><span class="detail-label">业务类型</span><span>{{ detailItem.serviceType === 'offline' ? '线下搭子' : '线上搭子' }}</span></div>
          <div class="detail-row"><span class="detail-label">游戏/服务</span><span>{{ detailItem.gameName || '-' }}</span></div>
          <div class="detail-row"><span class="detail-label">价格</span><span class="price">¥{{ detailItem.price || 0 }}</span></div>

          <div class="detail-section-title">入驻资料</div>
          <div class="detail-row"><span class="detail-label">所在城市</span><span>{{ detailItem.city || '-' }}</span></div>
          <div class="detail-row"><span class="detail-label">技能等级</span><span>{{ levelLabel(detailItem.skillLevel) }}</span></div>
          <div class="detail-row"><span class="detail-label">接单大区</span><span>{{ zoneLabel(detailItem.zone) }}</span></div>
          <div class="detail-row"><span class="detail-label">擅长位置</span><span>{{ positionLabel(detailItem.position) }}</span></div>
          <div class="detail-row"><span class="detail-label">搭子类型</span><span>{{ playTypeLabel(detailItem.playType) }}</span></div>
          <div class="detail-row"><span class="detail-label">技能介绍</span><span>{{ detailItem.description || '-' }}</span></div>
          <div class="detail-row">
            <span class="detail-label">技能标签</span>
            <span class="tags-wrap">
              <span v-for="tag in tagList" :key="tag" class="tag">{{ tag }}</span>
              <span v-if="!tagList.length">-</span>
            </span>
          </div>
          <div class="detail-row">
            <span class="detail-label">技能截图</span>
            <span>
              <a v-if="detailItem.icon" :href="detailItem.icon" target="_blank" rel="noopener">
                <img :src="detailItem.icon" class="proof-image" alt="技能截图" />
              </a>
              <span v-else>-</span>
            </span>
          </div>
          <div class="detail-row">
            <span class="detail-label">语音介绍</span>
            <span>
              <audio v-if="detailItem.voiceIntro" :src="detailItem.voiceIntro" controls class="voice-player"></audio>
              <span v-else>未上传</span>
            </span>
          </div>

          <div class="detail-section-title">审核信息</div>
          <div class="detail-row">
            <span class="detail-label">当前状态</span>
            <span :class="['status-tag', appStatusClass(detailItem.status)]">{{ appStatusText(detailItem.status) }}</span>
          </div>
          <div class="detail-row"><span class="detail-label">申请时间</span><span>{{ formatTime(detailItem.createTime) }}</span></div>
          <div class="detail-row"><span class="detail-label">审核时间</span><span>{{ formatSecondTime(detailItem.approveTime) }}</span></div>
          <div class="detail-row" v-if="detailItem.rejectReason">
            <span class="detail-label">驳回原因</span><span class="reject-reason">{{ detailItem.rejectReason }}</span>
          </div>
        </div>
        <div class="detail-footer">
          <button class="btn-primary" v-if="detailItem.status !== 2 && detailItem.status !== 3" @click="approve(detailItem)">审核通过</button>
          <button class="btn-primary" v-if="detailItem.status === 2" @click="pause(detailItem)">暂停接单</button>
          <button class="btn-primary" v-if="detailItem.status === 3" @click="resume(detailItem)">恢复接单</button>
          <button class="btn-danger" v-if="detailItem.status !== 0" @click="openReject(detailItem)">驳回</button>
          <button class="btn-plain" @click="showDetail = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 驳回原因弹窗 -->
    <div class="modal-overlay" v-if="showReject" @click.self="showReject = false">
      <div class="reject-modal">
        <div class="detail-header">
          <h3>驳回申请</h3>
          <button class="close-btn" @click="showReject = false">&times;</button>
        </div>
        <div class="reject-body">
          <p class="reject-tip">
            驳回后用户端会显示「不通过」并展示该原因，用户可修改资料后重新提交。
          </p>
          <textarea
            v-model="rejectReason"
            class="reject-input"
            maxlength="255"
            rows="4"
            placeholder="请填写驳回原因，例如：技能截图不清晰，请重新上传"
          ></textarea>
          <div class="reject-counter">{{ rejectReason.length }}/255</div>
        </div>
        <div class="detail-footer">
          <button class="btn-danger" @click="confirmReject">确认驳回</button>
          <button class="btn-plain" @click="showReject = false">取消</button>
        </div>
      </div>
    </div>
    <!-- 操作日志弹窗 -->
    <div class="modal-overlay" v-if="showLogs" @click.self="showLogs = false">
      <div class="logs-modal">
        <div class="detail-header">
          <h3>操作日志</h3>
          <button class="close-btn" @click="showLogs = false">&times;</button>
        </div>
        <div class="logs-body">
          <div v-if="logsLoading" class="loading-wrap"><div class="spinner"></div><span>加载中...</span></div>
          <table class="data-table" v-else>
            <thead><tr><th>时间</th><th>操作人</th><th>操作</th><th>详情</th><th>IP</th></tr></thead>
            <tbody>
              <tr v-for="log in logs" :key="log.id">
                <td class="log-time">{{ formatTime(log.createTime) }}</td>
                <td>{{ log.adminName || 'admin' }}</td>
                <td>{{ actionText(log.action) }}</td>
                <td class="log-detail">{{ log.detail || '-' }}</td>
                <td>{{ log.ip || '-' }}</td>
              </tr>
              <tr v-if="!logs.length"><td colspan="5" class="empty-cell">暂无操作日志</td></tr>
            </tbody>
          </table>
        </div>
        <div class="detail-footer logs-footer">
          <button class="btn-plain" :disabled="logsPage <= 1" @click="goLogsPage(-1)">上一页</button>
          <span class="logs-page">第 {{ logsPage }} / {{ logsTotalPages }} 页 (共 {{ logsTotal }} 条)</span>
          <button class="btn-plain" :disabled="logsPage >= logsTotalPages" @click="goLogsPage(1)">下一页</button>
          <button class="btn-plain" @click="showLogs = false">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import adminService from '../../services/adminService'
import { useAdminApi } from '../../composables/useAdminApi'
import { useToast } from '../../composables/useToast'
import { askConfirm } from '../../composables/useConfirm'
const { page, pageSize, total, totalPages, filterStatus, formatTime } = useAdminApi()
const toast = useToast()
const list = ref([])
const loading = ref(false)
const showDetail = ref(false)
const detailLoading = ref(false)
const detailItem = ref({})
const showReject = ref(false)
const rejectTarget = ref(null)
const rejectReason = ref('')
const allPaused = ref(false)
const globalSwitching = ref(false)
const showLogs = ref(false)
const logsLoading = ref(false)
const logs = ref([])
const logsPage = ref(1)
const logsTotal = ref(0)
const logsTotalPages = ref(1)
const ACTION_TEXT = {
  companion_global_pause: '暂停业务申请',
  companion_global_resume: '恢复业务申请'
}
const actionText = (action) => ACTION_TEXT[action] || action

const STATUS_TEXT = { 0: '未通过', 1: '审核中', 2: '已通过', 3: '已暂停' }
const STATUS_CLASS = { 0: 'disabled', 1: 'pending', 2: 'success', 3: 'paused' }
const appStatusText = (s) => STATUS_TEXT[s] || '未知'
const appStatusClass = (s) => STATUS_CLASS[s] || 'disabled'

// 状态筛选：用标签页代替下拉，切换即按状态重新拉取
const statusTabs = [
  { value: '', label: '全部' },
  { value: '1', label: '审核中' },
  { value: '2', label: '已通过' },
  { value: '0', label: '未通过' }
]
const selectStatus = (value) => {
  if (filterStatus.value === value) return
  filterStatus.value = value
  page.value = 1
  loadList()
}

const tagList = computed(() => String(detailItem.value.tags || '').split(',').map(t => t.trim()).filter(Boolean))

const levelLabel = (v) => ({ beginner: '新手', amateur: '业余', 'semi-pro': '半职业', professional: '职业', master: '大师', god: '王者' }[v] || v || '-')
const zoneLabel = (v) => ({ 'china-east': '华东大区', 'china-south': '华南大区', 'china-west': '西部大区', 'china-north': '华北大区', 'china-central': '华中大区', 'china-southwest': '西南大区' }[v] || v || '-')
const positionLabel = (v) => ({ top: '上路', jungle: '打野', mid: '中路', adc: 'ADC', support: '辅助', all: '全能' }[v] || v || '-')
const playTypeLabel = (v) => ({ entertainment: '娱乐搭子', carry: '技术带飞', teaching: '教学指导', rank: '冲分陪练', chat: '聊天陪伴' }[v] || v || '-')
const formatSecondTime = (t) => (t ? new Date(Number(t) * 1000).toLocaleString() : '-')

const loadList = async () => {
  loading.value = true
  try {
    const res = await adminService.getCompanionApplications({ page: page.value, pageSize: pageSize.value, status: filterStatus.value || undefined })
    if (res.code === 200 || res.code === 0) {
      list.value = res.data.list || res.data || []
      total.value = res.data.pagination?.total ?? list.value.length
    }
  } catch (e) { toast.error('加载失败: ' + (e.message || '网络错误')) }
  finally { loading.value = false }
}

const goPrev = () => { if (page.value > 1) { page.value--; loadList() } }
const goNext = () => { if (page.value < totalPages.value) { page.value++; loadList() } }

const openDetail = async (a) => {
  detailItem.value = { ...a }
  showDetail.value = true
  detailLoading.value = true
  try {
    const res = await adminService.getCompanionApplicationDetail(a.id)
    if ((res.code === 200 || res.code === 0) && res.data) detailItem.value = res.data
  } catch (e) {
    toast.error('加载详情失败: ' + (e.message || '网络错误'))
  } finally {
    detailLoading.value = false
  }
}

const approve = async (a) => {
  try {
    await adminService.approveCompanionApplication(a.id)
    toast.success('已通过该申请')
    showDetail.value = false
    loadList()
  } catch (e) { toast.error('操作失败: ' + (e.message || '网络错误')) }
}

const pause = async (a) => {
  if (!(await askConfirm('暂停后该搭子将不再出现在用户端搭子列表，且无法接单。确定暂停？'))) return
  try {
    await adminService.pauseCompanionApplication(a.id)
    toast.success('已暂停接单')
    showDetail.value = false
    loadList()
  } catch (e) { toast.error('操作失败: ' + (e.message || '网络错误')) }
}

const resume = async (a) => {
  try {
    await adminService.resumeCompanionApplication(a.id)
    toast.success('已恢复接单')
    showDetail.value = false
    loadList()
  } catch (e) { toast.error('操作失败: ' + (e.message || '网络错误')) }
}

const openReject = (a) => {
  rejectTarget.value = a
  rejectReason.value = ''
  showReject.value = true
}

const confirmReject = async () => {
  const reason = rejectReason.value.trim()
  if (!reason) { toast.error('请填写驳回原因'); return }
  try {
    await adminService.rejectCompanionApplication(rejectTarget.value.id, reason)
    toast.success('已驳回该申请')
    showReject.value = false
    showDetail.value = false
    loadList()
  } catch (e) { toast.error('操作失败: ' + (e.message || '网络错误')) }
}

const removeApp = async (a) => {
  if (!(await askConfirm(`确定删除申请 #${a.id}？删除后该用户需要重新提交入驻申请。`))) return
  try {
    await adminService.deleteCompanionApplication(a.id)
    toast.success('已删除该申请')
    showDetail.value = false
    loadList()
  } catch (e) { toast.error('删除失败: ' + (e.message || '网络错误')) }
}

const loadGlobalStatus = async () => {
  try {
    const res = await adminService.getCompanionGlobalStatus()
    if (res.code === 200 || res.code === 0) allPaused.value = !!res.data?.paused
  } catch (e) {
    // 开关状态是辅助信息，接口失败时保持默认「未暂停」，不阻塞列表
  }
}

const toggleGlobalPause = async () => {
  const next = !allPaused.value
  if (next && !(await askConfirm('开启后将暂停接收用户新的入驻申请，已通过的搭子仍可正常接单。确定继续？'))) return
  globalSwitching.value = true
  try {
    const res = await adminService.setCompanionGlobalStatus(next)
    allPaused.value = next
    toast.success(res.message || (next ? '已暂停业务申请' : '已恢复业务申请'))
    page.value = 1
    loadList()
  } catch (e) {
    toast.error('操作失败: ' + (e.message || '网络错误'))
  } finally {
    globalSwitching.value = false
  }
}

const openLogs = () => {
  showLogs.value = true
  logsPage.value = 1
  loadLogs()
}

const loadLogs = async () => {
  logsLoading.value = true
  try {
    const res = await adminService.getAdminOperationLogs({ page: logsPage.value, pageSize: 20 })
    if (res.code === 200 || res.code === 0) {
      logs.value = res.data.list || []
      logsTotal.value = res.data.pagination?.total ?? logs.value.length
      logsTotalPages.value = res.data.pagination?.totalPages || 1
    }
  } catch (e) {
    toast.error('加载操作日志失败: ' + (e.message || '网络错误'))
  } finally {
    logsLoading.value = false
  }
}

const goLogsPage = (delta) => {
  const next = logsPage.value + delta
  if (next < 1 || next > logsTotalPages.value) return
  logsPage.value = next
  loadLogs()
}

onMounted(() => {
  loadList()
  loadGlobalStatus()
})
</script>

<style scoped>
.page-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.status-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.status-tab { padding: 6px 14px; border: 1px solid #d9d9d9; border-radius: 16px; background: #fff; color: #666; font-size: 13px; cursor: pointer; transition: all 0.2s; }
.status-tab:hover { color: #1890ff; border-color: #1890ff; }
.status-tab.active { background: #1890ff; border-color: #1890ff; color: #fff; }
.total-hint { font-size: 13px; color: #999; white-space: nowrap; }
.page-actions-right { display: flex; align-items: center; gap: 14px; }
.logs-btn { padding: 5px 12px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; color: #666; font-size: 13px; cursor: pointer; }
.logs-btn:hover { color: #1890ff; border-color: #1890ff; }
.logs-modal { background: #fff; border-radius: 12px; width: 820px; max-width: 92vw; max-height: 82vh; display: flex; flex-direction: column; box-shadow: 0 8px 40px rgba(0,0,0,0.12); }
.logs-body { padding: 16px 24px; overflow-y: auto; flex: 1; }
.logs-body .data-table th, .logs-body .data-table td { padding: 9px 10px; font-size: 12px; }
.log-time { white-space: nowrap; }
.log-detail { max-width: 320px; word-break: break-all; }
.logs-footer { align-items: center; }
.logs-page { font-size: 13px; color: #666; margin-right: auto; }
.detail-footer .btn-plain:disabled { opacity: 0.5; cursor: not-allowed; }
.global-switch { display: flex; align-items: center; gap: 8px; padding: 4px 10px; border: 1px solid #d9d9d9; border-radius: 16px; background: #fff; cursor: pointer; font-size: 13px; color: #666; transition: all 0.2s; }
.global-switch:hover { border-color: #ff4d4f; color: #ff4d4f; }
.global-switch:disabled { opacity: 0.6; cursor: not-allowed; }
.global-switch .switch-track { position: relative; width: 32px; height: 18px; border-radius: 9px; background: #d9d9d9; transition: background 0.2s; flex-shrink: 0; }
.global-switch .switch-knob { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.2); }
.global-switch.on { border-color: #ff4d4f; color: #ff4d4f; }
.global-switch.on .switch-track { background: #ff4d4f; }
.global-switch.on .switch-knob { transform: translateX(14px); }
.data-table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
.data-table th { text-align: left; padding: 12px; background: #fafafa; color: #666; font-size: 13px; font-weight: 600; }
.data-table td { padding: 10px 12px; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
.empty-cell { text-align: center; color: #999; padding: 40px 0; }
.applicant { display: flex; align-items: center; gap: 8px; }
.applicant-avatar { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; background: #f0f0f0; }
.applicant-meta { display: flex; flex-direction: column; line-height: 1.3; }
.applicant-name { color: #1a1a1a; }
.applicant-id { font-size: 12px; color: #999; }
.ops { white-space: nowrap; }
.status-tag { padding: 2px 8px; border-radius: 4px; font-size: 12px; }
.status-tag.success { background: #f6ffed; color: #52c41a; }
.status-tag.pending { background: #fff7e6; color: #fa8c16; }
.status-tag.disabled { background: #fff1f0; color: #ff4d4f; }
.status-tag.paused { background: #f5f5f5; color: #8c8c8c; }
.btn-sm { padding: 4px 10px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; font-size: 12px; margin-right: 4px; }
.btn-sm.success { color: #52c41a; border-color: #52c41a; }
.btn-sm.warn { color: #fa8c16; border-color: #fa8c16; }
.btn-sm.danger { color: #ff4d4f; border-color: #ff4d4f; }
.pagination { display: flex; align-items: center; gap: 12px; justify-content: center; padding: 16px; font-size: 13px; color: #666; }
.pagination button { padding: 6px 12px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; }
.pagination button:disabled { opacity: 0.5; cursor: not-allowed; }
.loading-wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 60px; color: #999; gap: 12px; }
.spinner { width: 32px; height: 32px; border: 3px solid #f0f0f0; border-top-color: #1890ff; border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.detail-modal { background: #fff; border-radius: 12px; width: 620px; max-height: 82vh; display: flex; flex-direction: column; box-shadow: 0 8px 40px rgba(0,0,0,0.12); }
.detail-header { display: flex; align-items: center; justify-content: space-between; padding: 20px 24px 0; flex-shrink: 0; }
.detail-header h3 { font-size: 18px; font-weight: 600; color: #1a1a1a; }
.detail-body { padding: 16px 24px; overflow-y: auto; flex: 1; }
.detail-section-title { font-size: 13px; font-weight: 600; color: #1890ff; margin: 12px 0 4px; }
.detail-section-title:first-child { margin-top: 0; }
.detail-row { display: flex; align-items: flex-start; padding: 9px 0; border-bottom: 1px solid #f5f5f5; }
.detail-row:last-child { border-bottom: none; }
.detail-label { width: 90px; font-size: 13px; color: #999; flex-shrink: 0; }
.detail-row > span:last-child { font-size: 14px; color: #333; word-break: break-all; }
.detail-row .price { color: #ff4d4f; font-weight: 600; font-size: 16px; }
.detail-row .reject-reason { color: #ff4d4f; }
.tags-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
.tag { padding: 2px 8px; background: #f0f5ff; color: #1890ff; border-radius: 10px; font-size: 12px; }
.proof-image { max-width: 220px; max-height: 160px; border-radius: 6px; border: 1px solid #f0f0f0; cursor: zoom-in; }
.voice-player { max-width: 320px; height: 32px; }
.detail-footer { padding: 14px 24px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; gap: 10px; flex-shrink: 0; }
.detail-footer button { padding: 8px 22px; border-radius: 6px; cursor: pointer; font-size: 14px; border: 1px solid transparent; }
.btn-primary { background: #1890ff; color: #fff; }
.btn-danger { background: #ff4d4f; color: #fff; }
.btn-plain { background: #fff; color: #666; border-color: #d9d9d9; }
.reject-modal { background: #fff; border-radius: 12px; width: 460px; box-shadow: 0 8px 40px rgba(0,0,0,0.12); }
.reject-body { padding: 16px 24px; }
.reject-tip { font-size: 13px; color: #999; margin-bottom: 10px; line-height: 1.5; }
.reject-input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #d9d9d9; border-radius: 6px; font-size: 14px; resize: vertical; outline: none; font-family: inherit; }
.reject-input:focus { border-color: #1890ff; }
.reject-counter { text-align: right; font-size: 12px; color: #bbb; margin-top: 4px; }
.close-btn { background: none; border: none; font-size: 24px; color: #999; cursor: pointer; padding: 0; line-height: 1; }
.close-btn:hover { color: #333; }
</style>
