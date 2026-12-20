<template>
  <PageLayout>
    <template #nav>
      <NavBar title="关于我们" />
    </template>

    <view class="content">
      <section class="logo-card">
        <view class="logo-icon"><AppIcon name="gamepad" :size="56" /></view>
        <view class="app-name">eu搭子</view>
        <view class="app-version">版本 1.0.0</view>
      </section>

      <ListCard>
        <ListRow label="用户协议" arrow clickable @click="showPage('user')" />
        <ListRow label="隐私政策" arrow clickable @click="showPage('privacy')" />
        <ListRow label="版本更新" arrow>
          <template #value>
            <text class="menu-tag">已是最新</text>
          </template>
        </ListRow>
        <ListRow label="给我们评分" arrow />
        <ListRow label="联系客服" arrow clickable @click="showContact" />
      </ListCard>

      <ListCard title="公司信息">
        <ListRow label="公司名称" value="北京多客科技有限公司" />
        <ListRow label="成立时间" value="2023年" />
        <ListRow label="官方网站" value="www.eudazi.com" />
      </ListCard>

      <view class="copyright">
        Copyright © 2023-2024 多客科技
        <br />
        All Rights Reserved
      </view>
    </view>

    <CenterModal
      :model-value="showModal"
      :title="modalTitle"
      :teleport="false"
      overlay-class="modal"
      @update:model-value="!$event && closeModal()"
    >
      <view class="modal-text" v-if="modalType === 'contact'">
        <view>客服热线：400-888-8888</view>
        <view>服务时间：9:00-21:00</view>
        <view>客服邮箱：service@eudazi.com</view>
      </view>
      <view class="modal-text" v-else>
        <view>欢迎使用 eu搭子平台。</view>
        <view>在使用我们的服务前，请仔细阅读并理解本协议的全部内容。</view>
        <view>我们将严格保护用户的个人信息安全。</view>
        <view>更多详细内容请查看完整协议文档。</view>
      </view>
    </CenterModal>
  </PageLayout>
</template>

<script setup>
import { ref } from 'vue'
import PageLayout from '../components/PageLayout.vue'
import NavBar from '../components/ui/NavBar.vue'
import ListCard from '../components/ui/ListCard.vue'
import ListRow from '../components/ui/ListRow.vue'
import CenterModal from '../components/ui/CenterModal.vue'
import AppIcon from '@/components/AppIcon.vue'

const showModal = ref(false)
const modalTitle = ref('')
const modalType = ref('')

const showPage = (type) => {
  modalType.value = type
  modalTitle.value = type === 'user' ? '用户协议' : '隐私政策'
  showModal.value = true
}

const showContact = () => {
  modalType.value = 'contact'
  modalTitle.value = '联系客服'
  showModal.value = true
}

const closeModal = () => {
  showModal.value = false
}
</script>

<style scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding: var(--space-sm) 0 0;
}

.logo-card {
  background: var(--card-bg, #fff);
  border-radius: var(--card-radius);
  padding: var(--space-xl) var(--space-lg);
  text-align: center;
  border: 1px solid var(--border);
}

.logo-icon {
  color: var(--color-primary);
  margin-bottom: var(--space-sm);
  display: flex;
  justify-content: center;
}

.app-name {
  font-size: var(--font-2xl);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: var(--space-2xs);
}

.app-version {
  font-size: var(--font-sm);
  color: var(--text-muted);
}

.menu-tag {
  font-size: var(--font-xs);
  color: var(--color-success);
  background: var(--color-success-soft);
  padding: 2px var(--space-xs);
  border-radius: var(--radius-pill);
}

.copyright {
  text-align: center;
  font-size: var(--font-xs);
  color: var(--text-hint);
  line-height: 1.8;
  padding-bottom: var(--space-sm);
}

/* 弹层容器/标题由 CenterModal 提供，这里只留协议/联系方式正文样式 */
.modal-text view {
  font-size: var(--font-base);
  color: var(--text-secondary);
  line-height: 1.8;
  margin-bottom: var(--space-sm);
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
