<template>
  <div>
    <div class="page-actions">
      <button class="btn-primary" @click="openCreate">+ 新增VIP套餐</button>
    </div>
    <div v-if="loading" class="loading-wrap"><div class="spinner"></div><span>加载中...</span></div>
    <table class="data-table" v-else>
      <thead><tr><th>ID</th><th>套餐名</th><th>描述</th><th>价格</th><th>原价</th><th>天数</th><th>热门</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>
        <tr v-for="pkg in list" :key="pkg.id">
          <td>{{ pkg.id }}</td>
          <td>{{ pkg.name }}</td>
          <td class="desc-cell">{{ pkg.description || '-' }}</td>
          <td>{{ pkg.price }} 金币</td>
          <td>{{ pkg.originalPrice || 0 }} 金币</td>
          <td>{{ pkg.duration }}天</td>
          <td>{{ pkg.hot ? '🔥' : '-' }}</td>
          <td><span :class="['status-tag', pkg.status === 1 ? 'active' : 'disabled']">{{ pkg.status === 1 ? '启用' : '禁用' }}</span></td>
          <td>
            <button class="btn-sm" @click="openEdit(pkg)">编辑</button>
            <button class="btn-sm warn" @click="toggle(pkg)">{{ pkg.status === 1 ? '禁用' : '启用' }}</button>
            <button class="btn-sm danger" @click="remove(pkg)">删除</button>
          </td>
        </tr>
      </tbody>
    </table>
    <div class="pagination">
      <button :disabled="page <= 1" @click="page--; loadList()">上一页</button>
      <span>第 {{ page }} / {{ totalPages }} 页 (共 {{ total }} 条)</span>
      <button :disabled="page >= totalPages" @click="page++; loadList()">下一页</button>
    </div>

    <div class="modal-overlay" v-if="showModal">
      <div class="modal">
        <div class="modal-header">
          <h3>{{ isEdit ? '编辑VIP套餐' : '新增VIP套餐' }}</h3>
          <button class="modal-close" @click="showModal = false">&times;</button>
        </div>
        <div class="form-grid">
          <label>名称: <input v-model="form.name" /></label>
          <label>价格(金币): <input v-model.number="form.price" type="number" /></label>
          <label>原价(金币): <input v-model.number="form.originalPrice" type="number" /></label>
          <label>天数: <input v-model.number="form.duration" type="number" /></label>
          <!-- 描述存 xn_vip_package.description，用户端会员中心直接展示该文案 -->
          <label class="full-row">描述: <input v-model="form.description" maxlength="255" placeholder="用户端会员中心展示的套餐说明" /></label>
          <label>热门: <select v-model.number="form.hot"><option :value="1">是</option><option :value="0">否</option></select></label>
          <label>排序: <input v-model.number="form.sort" type="number" /></label>
          <label>状态: <select v-model.number="form.status"><option :value="1">启用</option><option :value="0">禁用</option></select></label>
        </div>
        <div class="modal-actions">
          <button class="btn-primary" @click="save">保存</button>
          <button @click="showModal = false">取消</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import adminService from '../../services/adminService'
import { useAdminApi } from '../../composables/useAdminApi'
import { useToast } from '../../composables/useToast'
import { askConfirm } from '../../composables/useConfirm'
const { page, pageSize, total, totalPages, getHost, getHeaders } = useAdminApi()
const toast = useToast()
const list = ref([])
const loading = ref(false)
const showModal = ref(false)
const isEdit = ref(false)
const form = ref({ id: '', name: '', description: '', price: 0, originalPrice: 0, duration: 30, hot: 0, sort: 0, status: 1 })
const loadList = async () => {
  loading.value = true
  try {
    const res = await adminService.getVipPackages({ page: page.value, pageSize: pageSize.value })
    if (res.code === 200 || res.code === 0) { list.value = res.data.list || res.data || []; total.value = res.data.pagination?.total || list.value.length }
  } catch (e) { toast.error('加载失败: ' + (e.message || '网络错误')) }
  finally { loading.value = false }
}
const openCreate = () => { isEdit.value = false; form.value = { id: '', name: '', description: '', price: 0, originalPrice: 0, duration: 30, hot: 0, sort: 0, status: 1 }; showModal.value = true }
const openEdit = (p) => { isEdit.value = true; form.value = { id: p.id, name: p.name, description: p.description || '', price: p.price, originalPrice: p.originalPrice || 0, duration: p.duration || 30, hot: p.hot || 0, sort: p.sort || 0, status: p.status }; showModal.value = true }
const save = async () => {
  try {
    const res = isEdit.value ? await adminService.updateVipPackage(form.value.id, form.value) : await adminService.createVipPackage(form.value)
    if (res.code === 200 || res.code === 0) { toast.success('保存成功'); showModal.value = false; loadList() } else { toast.error(res.message || '保存失败') }
  } catch (e) { toast.error('保存失败: ' + (e.message || '网络错误')) }
}
const toggle = async (p) => { try { await adminService.updateVipPackageStatus(p.id, p.status === 1 ? 0 : 1); toast.success(p.status === 1 ? '已禁用' : '已启用'); loadList() } catch (e) { toast.error('操作失败: ' + (e.message || '网络错误')) } }
const remove = async (p) => { if (!(await askConfirm(`确定删除 ${p.name}?`))) return; try { await adminService.deleteVipPackage(p.id); toast.success('已删除'); loadList() } catch (e) { toast.error('删除失败: ' + (e.message || '网络错误')) } }
onMounted(loadList)
</script>

<style scoped>
.loading-wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 60px; color: #999; gap: 12px; }
.spinner { width: 32px; height: 32px; border: 3px solid #f0f0f0; border-top-color: #1890ff; border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.page-actions { display: flex; gap: 12px; margin-bottom: 16px; }
.btn-primary { padding: 8px 16px; background: #1890ff; color: #fff; border: none; border-radius: 4px; cursor: pointer; }
.data-table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
.data-table th { text-align: left; padding: 12px; background: #fafafa; color: #666; font-size: 13px; font-weight: 600; }
.data-table td { padding: 10px 12px; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
.empty-cell { text-align: center; color: #999; padding: 24px; }
.status-tag { padding: 2px 8px; border-radius: 4px; font-size: 12px; }
.status-tag.active { background: #f6ffed; color: #52c41a; }
.status-tag.disabled { background: #fff1f0; color: #ff4d4f; }
.btn-sm { padding: 4px 10px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; font-size: 12px; margin-right: 4px; }
.btn-sm.warn { color: #fa8c16; border-color: #fa8c16; }
.btn-sm.danger { color: #ff4d4f; border-color: #ff4d4f; }
.pagination { display: flex; align-items: center; gap: 12px; justify-content: center; padding: 16px; font-size: 13px; color: #666; }
.pagination button { padding: 6px 12px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; }
.pagination button:disabled { opacity: 0.5; cursor: not-allowed; }
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 200; }
.modal { background: #fff; border-radius: 8px; padding: 24px; width: 480px; max-height: 80vh; overflow-y: auto; }
.modal-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.modal-header h3 { margin: 0; }
.modal-close { width: 28px; height: 28px; border: none; background: transparent; font-size: 22px; color: #999; cursor: pointer; display: flex; align-items: center; justify-content: center; border-radius: 4px; line-height: 1; }
.modal-close:hover { color: #333; background: #f5f5f5; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.form-grid label { display: flex; flex-direction: column; font-size: 13px; color: #666; gap: 4px; }
.form-grid label.full-row { grid-column: 1 / -1; }
.form-grid input, .form-grid select { padding: 8px; border: 1px solid #d9d9d9; border-radius: 4px; }
.desc-cell { max-width: 220px; color: #888; }
.modal-actions { margin-top: 16px; display: flex; gap: 8px; justify-content: flex-end; }
.modal-actions button { padding: 8px 20px; border: 1px solid #d9d9d9; border-radius: 4px; background: #fff; cursor: pointer; }
.modal-actions .btn-primary { background: #1890ff; color: #fff; border: none; }
</style>
