<template>
  <view>
    <view class="game-grid">
      <view 
        class="game-card" 
        v-for="game in onlineGames" 
        :key="game.id" 
        :class="{ 'game-card-active': selectedIds.includes(game.id), 'game-card-disabled': !!statusMap[game.id] }"
        @click="handleSelect(game)"
      >
        <view class="game-icon-wrap" :style="{ background: game.bgColor }">
          <AppIcon :name="game.icon" :size="28" class="game-icon" style="color:#fff" />
        </view>
        <view class="game-info">
          <text class="game-name">{{ game.name }}</text>
        </view>
        <view v-if="selectedIds.includes(game.id)" class="selected-check"><AppIcon name="check" :size="14" /></view>
        <!-- 已申请的服务不可重复申请：审核中/已开通分别角标提示 -->
        <view
          v-else-if="statusMap[game.id]"
          :class="['approved-badge', { 'pending-badge': statusMap[game.id] === 1 }]"
        >{{ statusMap[game.id] === 2 ? '已开通' : '审核中' }}</view>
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
  modelValue: { type: Array, default: () => [] },
  // 已申请服务的卡片状态：{ gameId: 1|2 }，1=审核中 2=已开通，这些卡片置灰且不可再选
  statusMap: { type: Object, default: () => ({}) }
})

const selectedIds = ref([...props.modelValue])

watch(() => props.modelValue, (newVal) => {
  // 只有当值真正不同时才更新，避免递归
  if (JSON.stringify(newVal) !== JSON.stringify(selectedIds.value)) {
    selectedIds.value = [...newVal]
  }
}, { deep: true })

// 游戏列表改为从后端拉取，确保 game.id 是真实的 game_id（此前硬编码 id 与数据库不一致）
const BADGE_COLORS = [
  'var(--gradient-primary)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)'
]

const onlineGames = ref([])

const loadGames = async () => {
  try {
    const res = await gamesService.getCategories()
    // 「线下服务」是线下目录的载体 game，不应混进线上游戏列表
    onlineGames.value = (res.data || [])
      .filter(g => g.gameName !== '线下服务')
      .map((g, i) => ({
        id: g.gameId,
        name: g.gameName,
        icon: 'gamepad',
        bgColor: BADGE_COLORS[i % BADGE_COLORS.length]
      }))
  } catch (e) {
    onlineGames.value = []
  }
}

onMounted(loadGames)

const handleSelect = (game) => {
  // 审核中/已开通的服务禁止再选（不可取消也不可重复申请）
  if (props.statusMap[game.id]) return
  const index = selectedIds.value.findIndex(id => id === game.id)
  let newSelectedIds
  if (index === -1) {
    newSelectedIds = [...selectedIds.value, game.id]
  } else {
    newSelectedIds = selectedIds.value.filter(id => id !== game.id)
  }
  selectedIds.value = newSelectedIds
  
  // 直接 emit，不通过 watch
  emit('update:modelValue', [...newSelectedIds])
  const selectedItems = onlineGames.value.filter(service => newSelectedIds.includes(service.id))
  emit('change', selectedItems)
}
</script>

<style scoped>
.game-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}

.game-card {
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

.game-card:hover {
  transform: translateY(-4px);
  border-color: var(--border-strong);
}

.game-card-active {
  border-color: var(--color-primary);
  background: linear-gradient(135deg, rgba(102, 126, 234, 0.05) 0%, rgba(118, 75, 162, 0.05) 100%);
}

/* 已开通：置灰 + 禁点，hover 不再浮起 */
.game-card-disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.game-card-disabled:hover {
  transform: none;
}

.approved-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  font-size: 12px;
  line-height: 1;
  color: var(--text-secondary);
  background: rgba(0, 0, 0, 0.06);
  border-radius: 8px;
  padding: 4px 6px;
}

/* 审核中角标用警示色，与「已开通」灰角标区分 */
.pending-badge {
  color: var(--color-warning);
  background: var(--color-warning-soft);
}

.game-icon-wrap {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.game-icon {
  width: 26px;
  height: 26px;
}

.game-info {
  width: 100%;
  min-width: 0;
}

.game-name {
  font-size: 13px;
  font-weight: 400;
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
