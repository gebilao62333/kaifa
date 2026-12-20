<template>
  <PageLayout>
    <template #nav>
      <NavBar title="在线客服" />
    </template>

    <view class="content">
      <section class="greeting-card">
        <view class="greeting-icon"><AppIcon name="hand" :size="32" style="color: #fff" /></view>
        <view class="greeting-text">您好，请问有什么可以帮您的？</view>
      </section>

      <SectionPanel title="客服人员">
        <StateBlock v-if="supportLoading" state="loading" loading-text="加载客服列表..." />
        <view v-else-if="agentList.length === 0" class="agent-empty">
          <AppIcon class="agent-empty-icon" name="headphones" :size="28" />
          <text class="agent-empty-text">在线客服暂未配置，请拨打客服热线或留言反馈</text>
        </view>
        <view v-else class="agent-list">
          <view class="agent-item" v-for="agent in agentList" :key="agent.id" role="button" @click="startChat(agent)">
            <view class="agent-avatar-wrapper">
              <SafeImage mode="aspectFill" class="agent-avatar" :src="agent.avatar" :fallback="agent.name || '客服'" lazy />
              <text class="agent-status" :class="{ online: agent.online }"></text>
            </view>
            <view class="agent-info">
              <view class="agent-name-row">
                <text class="agent-name">{{ agent.name }}</text>
                <text class="agent-role" :class="agent.role">{{ agent.role === 'senior' ? '资深客服' : '客服' }}</text>
              </view>
              <view class="agent-desc">{{ agent.online ? '在线 · 随时为您服务' : '离线 · 可留言' }}</view>
            </view>
            <text class="agent-status-text" :class="{ online: agent.online }">{{ agent.online ? '在线' : '离线' }}</text>
          </view>
        </view>
      </SectionPanel>

      <ListCard title="其他渠道">
        <ListRow label="客服热线" :value="hotline" icon="phone" arrow clickable @click="callPhone" />
      </ListCard>

      <SectionPanel title="常见问题">
        <view class="faq-list">
          <view class="faq-item" v-for="(item, index) in faqList" :key="index" role="button" @click="toggleFaq(index)">
            <view class="faq-header">
              <text class="faq-question">{{ item.question }}</text>
              <AppIcon
                name="chevron-right"
                :size="18"
                class="faq-arrow"
                :class="{ expanded: item.expanded }"
              />
            </view>
            <view class="faq-body" v-show="item.expanded">
              <view class="faq-answer">{{ item.answer }}</view>
            </view>
          </view>
        </view>
      </SectionPanel>
    </view>
  </PageLayout>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from '@/common/route'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import SectionPanel from '../components/ui/SectionPanel.vue'
import ListCard from '../components/ui/ListCard.vue'
import ListRow from '../components/ui/ListRow.vue'
import StateBlock from '../components/ui/StateBlock.vue'
import { toast } from '../composables/useToast'
import { DEFAULT_AVATAR } from '../common/constants'
import homeService from '../services/homeService'
import AppIcon from '@/components/AppIcon.vue'
import SafeImage from '../components/SafeImage.vue'

const router = useRouter()

// 客服账号必须来自服务端配置（/api/config/support 读 CUSTOMER_SERVICE_USER_IDS），
// 此前硬编码 1001-1005 是不存在的用户，点进去必然会话加载失败。
const agentList = ref([])
const supportLoading = ref(true)
const hotline = ref('400-888-8888')

const loadSupport = async () => {
  supportLoading.value = true
  try {
    const res = await homeService.getSupport()
    const data = res && res.data
    const agents = data && Array.isArray(data.agents) ? data.agents : []
    agentList.value = agents
      .filter((a) => a && Number(a.userId) > 0)
      .map((a, index) => ({
        id: Number(a.userId) || index,
        userId: Number(a.userId),
        name: a.nickname || '客服',
        avatar: a.avatar || DEFAULT_AVATAR,
        online: true,
        role: index === 0 ? 'senior' : 'normal'
      }))
  } catch (e) {
    agentList.value = []
  } finally {
    supportLoading.value = false
  }
}

const loadPlatformConfig = async () => {
  try {
    const res = await homeService.getConfig()
    const data = res && res.data
    if (data && data.hotline) hotline.value = data.hotline
  } catch (e) { /* 保留默认热线 */ }
}

const faqList = ref([
  {
    question: '如何充值金币？',
    answer: '进入"我的"页面，点击"我的余额"进入钱包，选择充值金额即可完成充值。充值支持微信扫码支付与卡密充值。',
    expanded: false
  },
  {
    question: '如何申请退款？',
    answer: '如对服务不满意，可在订单完成后48小时内联系客服申请退款。客服会在1-3个工作日内为您处理。',
    expanded: false
  },
  {
    question: '提现多久到账？',
    answer: '提现申请提交后，平台会在1-3个工作日内处理到账。如遇节假日顺延，请耐心等待。',
    expanded: false
  },
  {
    question: '如何联系搭子？',
    answer: '下单成功后，在"我的订单"中找到对应订单，点击"联系搭子"即可与搭子进行在线沟通。',
    expanded: false
  },
  {
    question: '服务时间是什么时候？',
    answer: '在线客服服务时间为每天 9:00-22:00。非服务时间可留言，客服将在次日优先处理。',
    expanded: false
  }
])

const toggleFaq = (index) => {
  faqList.value[index].expanded = !faqList.value[index].expanded
}

const startChat = (agent) => {
  router.push(`/chat-room/${agent.userId}`)
}

const callPhone = () => {
  toast.info(`客服热线：${hotline.value}\n服务时间：9:00-22:00`)
}

onMounted(() => {
  loadSupport()
  loadPlatformConfig()
})
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.greeting-card {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  background: var(--gradient-primary);
  border-radius: var(--card-radius, 12px);
  padding: var(--space-md);
  box-shadow: var(--shadow-primary-btn);
}

.greeting-text {
  font-size: var(--font-lg);
  color: #fff;
  line-height: 1.5;
}

.agent-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-xs);
  padding: var(--space-lg) 0;
}

.agent-empty-icon {
  color: var(--text-hint);
}

.agent-empty-text {
  font-size: var(--font-sm);
  color: var(--text-muted);
  text-align: center;
}

.agent-list {
  display: flex;
  flex-direction: column;
}

.agent-item {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  padding: var(--space-sm) 0;
  border-bottom: 1px solid var(--divider);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

.agent-item:last-child {
  border-bottom: none;
}

.agent-item:active {
  background-color: var(--surface-sunken, #f7f8fa);
}

.agent-avatar-wrapper {
  position: relative;
  width: 48px;
  height: 48px;
  flex: none;
}

.agent-avatar {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: cover;
}

.agent-status {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--text-hint);
  border: 2.5px solid var(--surface, #fff);
}

.agent-status.online {
  background: var(--color-online);
  box-shadow: 0 0 6px rgba(52, 199, 89, 0.5);
}

.agent-info {
  flex: 1;
  min-width: 0;
}

.agent-name-row {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  margin-bottom: var(--space-2xs);
}

.agent-name {
  font-size: var(--font-lg);
  font-weight: 600;
  color: var(--text-primary);
}

.agent-role {
  flex: none;
  font-size: var(--font-xs);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
  background: var(--surface-sunken, #f2f3f7);
  color: var(--text-muted);
}

.agent-role.senior {
  background: var(--bg-primary-soft);
  color: var(--color-primary);
}

.agent-desc {
  font-size: var(--font-sm);
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agent-status-text {
  flex: none;
  font-size: var(--font-xs);
  font-weight: 500;
  color: var(--text-muted);
}

.agent-status-text.online {
  color: var(--color-online);
}

.faq-list {
  display: flex;
  flex-direction: column;
}

.faq-item {
  /* 常见问题整行热区 44px */
  min-height: 44px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: var(--space-xs) 0;
  border-bottom: 1px solid var(--divider);
  cursor: pointer;
  touch-action: manipulation;
}

.faq-item:last-child {
  border-bottom: none;
}

.faq-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.faq-question {
  font-size: var(--font-base);
  color: var(--text-primary);
  flex: 1;
  min-width: 0;
}

.faq-arrow {
  flex: none;
  color: var(--text-hint);
  transition: transform var(--duration-base) var(--ease-standard);
}

.faq-arrow.expanded {
  transform: rotate(90deg);
}

.faq-body {
  padding-top: var(--space-xs);
}

.faq-answer {
  font-size: var(--font-sm);
  color: var(--text-secondary);
  line-height: 1.8;
  background: var(--surface-sunken, #f7f8fa);
  padding: var(--space-sm) var(--space-md);
  border-radius: var(--radius-md);
}

/* 桌面端跟随首页通栏基准：横向留白归零（移动端保持 12px） */
/* #ifdef H5 */
@media (min-width: 768px) {
  .content {
    padding: var(--space-sm) 0 0;
  }
}
/* #endif */
</style>
