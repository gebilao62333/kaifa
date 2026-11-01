<template>
  <view>
    <view class="offline-grid">
      <view 
        class="offline-card" 
        v-for="item in offlineServices" 
        :key="item.serviceId" 
        :class="{ 'offline-card-active': selectedIds.includes(item.serviceId) }"
        @click="handleSelect(item)"
      >
        <view class="offline-icon-wrap" :style="{ background: item.bgColor }">
          <AppIcon :name="item.icon" :size="28" class="offline-icon" style="color:#fff" />
        </view>
        <view class="offline-info">
          <text class="offline-name">{{ item.name }}</text>
        </view>
        <view v-if="selectedIds.includes(item.id)" class="selected-check"><AppIcon name="check" :size="14" /></view>
      </view>
    </view>
    <view class="selection-hint" v-if="selectedIds.length > 0">
      已选择 {{ selectedIds.length }} 项服务
    </view>
  </view>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import gamesService from '../services/gamesService'

const emit = defineEmits(['update:modelValue', 'change'])
const props = defineProps({
  modelValue: { type: Array, default: () => [] }
})

const selectedIds = ref([...props.modelValue])

watch(() => props.modelValue, (newVal) => {
  // 只有当值真正不同时才更新，避免递归
  if (JSON.stringify(newVal) !== JSON.stringify(selectedIds.value)) {
    selectedIds.value = [...newVal]
  }
}, { deep: true })

const offlineServices = ref([])

// U-18：目录与真实 gameId 由服务端下发，不再把 201-304 假 id 当 gameId
const loadOfflineServices = async () => {
  try {
    const res = await gamesService.getOfflineServices()
    const data = res?.data || res
    offlineServices.value = (data.list || []).map(item => ({
      ...item,
      id: item.serviceId,
      tags: item.tags || [item.name]
    }))
  } catch (error) {
    console.error('加载线下服务失败:', error)
    offlineServices.value = []
  }
}

onMounted(loadOfflineServices)

const handleSelect = (item) => {
  const index = selectedIds.value.findIndex(id => id === item.serviceId || id === item.id)
  let newSelectedIds
  if (index === -1) {
    newSelectedIds = [...selectedIds.value, item.serviceId || item.id]
  } else {
    newSelectedIds = selectedIds.value.filter(id => id !== (item.serviceId || item.id))
  }
  selectedIds.value = newSelectedIds
  
  // 直接 emit，不通过 watch
  emit('update:modelValue', [...newSelectedIds])
  const selectedItems = offlineServices.value.filter(service => newSelectedIds.includes(service.serviceId || service.id))
  emit('change', selectedItems)
}
</script>

<style scoped>
.offline-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}

.offline-card {
  background: var(--card-bg, #fff);
  border-radius: 12px;
  padding: 12px 6px;
  cursor: pointer;
  transition: all 0.3s;
  position: relative;
  border: 2px solid var(--border);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 0;
}

.offline-card:hover {
  transform: translateY(-4px);
  border-color: var(--border-strong);
}

.offline-card-active {
  border-color: var(--color-primary);
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.05) 0%, rgba(118, 75, 162, 0.05) 100%);
}

.offline-icon-wrap {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.offline-icon {
  width: 26px;
  height: 26px;
}

.offline-info {
  width: 100%;
  min-width: 0;
}

.offline-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  display: block;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.selected-check {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  background: var(--gradient-primary);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
}

.selection-hint {
  text-align: center;
  font-size: 13px;
  color: var(--color-primary);
  padding: 12px;
  background: var(--bg-primary-soft);
  border-radius: 12px;
  margin-bottom: 16px;
}
</style>
