<template>
  <div class="settings-page">
    <div class="settings-card">
      <h3>基本设置</h3>
      <div class="form-grid">
        <label>站点名称: <input v-model="settings.siteName" /></label>
        <label>站点描述: <input v-model="settings.siteDescription" /></label>
        <label>联系电话: <input v-model="settings.contactPhone" /></label>
        <label>联系邮箱: <input v-model="settings.contactEmail" /></label>
      </div>
    </div>
    <div class="settings-card">
      <h3>充值设置</h3>
      <div class="form-grid">
        <label>新用户初始余额: <input v-model.number="settings.userInitBalance" type="number" /></label>
        <label>最低提现金额: <input v-model.number="settings.withdrawMinAmount" type="number" /></label>
        <label>提现手续费率(%): <input v-model.number="settings.withdrawFeeRate" type="number" step="0.01" /></label>
      </div>
    </div>
    <div class="settings-card">
      <h3>功能开关</h3>
      <div class="switch-grid">
        <label class="switch-item">
          <span>注册功能</span>
          <div class="switch-toggle" :class="{ active: settings.registerEnabled }" @click="settings.registerEnabled = !settings.registerEnabled"></div>
        </label>
        <label class="switch-item">
          <span>礼物功能</span>
          <div class="switch-toggle" :class="{ active: settings.giftEnabled }" @click="settings.giftEnabled = !settings.giftEnabled"></div>
        </label>
        <label class="switch-item">
          <span>语音通话</span>
          <div class="switch-toggle" :class="{ active: settings.voiceChatEnabled }" @click="settings.voiceChatEnabled = !settings.voiceChatEnabled"></div>
        </label>
        <label class="switch-item">
          <span>视频通话</span>
          <div class="switch-toggle" :class="{ active: settings.videoChatEnabled }" @click="settings.videoChatEnabled = !settings.videoChatEnabled"></div>
        </label>
        <label class="switch-item">
          <span>分享功能</span>
          <div class="switch-toggle" :class="{ active: settings.shareEnabled }" @click="settings.shareEnabled = !settings.shareEnabled"></div>
        </label>
        <label class="switch-item">
          <span>支付宝支付</span>
          <div class="switch-toggle" :class="{ active: settings.alipayEnabled }" @click="settings.alipayEnabled = !settings.alipayEnabled"></div>
        </label>
        <label class="switch-item">
          <span>微信支付</span>
          <div class="switch-toggle" :class="{ active: settings.wechatPayEnabled }" @click="settings.wechatPayEnabled = !settings.wechatPayEnabled"></div>
        </label>
      </div>
      <p class="form-hint">关闭后用户端充值页隐藏对应支付方式，后端也会拒绝该方式的支付请求；卡密充值不受影响。</p>
    </div>
    <div class="settings-card">
      <h3>实名认证</h3>
      <div class="switch-grid">
        <label class="switch-item">
          <span>开启实名认证</span>
          <div class="switch-toggle" :class="{ active: settings.realNameEnabled }" @click="settings.realNameEnabled = !settings.realNameEnabled"></div>
        </label>
        <label class="switch-item">
          <span>自动通过认证</span>
          <div class="switch-toggle" :class="{ active: settings.realNameAutoApprove }" @click="settings.realNameAutoApprove = !settings.realNameAutoApprove"></div>
        </label>
      </div>
      <p class="form-hint">关闭「开启实名认证」后用户端隐藏认证入口，后端同步拒绝提交请求；开启「自动通过认证」后提交即认证成功，无需人工审核（已认证记录可在「实名审核」中筛选「已认证」查看）。</p>
    </div>
    <div class="settings-card">
      <h3>登录方式</h3>
      <div class="switch-grid">
        <label class="switch-item">
          <span>微信登录</span>
          <div class="switch-toggle" :class="{ active: settings.wechatLoginEnabled }" @click="settings.wechatLoginEnabled = !settings.wechatLoginEnabled"></div>
        </label>
        <label class="switch-item">
          <span>QQ 登录</span>
          <div class="switch-toggle" :class="{ active: settings.qqLoginEnabled }" @click="settings.qqLoginEnabled = !settings.qqLoginEnabled"></div>
        </label>
      </div>
      <p class="form-hint">关闭后用户端登录页隐藏对应「第三方登录」按钮，后端同步拒绝该方式登录；两项都关闭时整块「其他登录方式」不再展示。</p>
    </div>
    <div class="settings-card" v-if="settings.shareEnabled">
      <h3>分享奖励设置</h3>
      <div class="switch-grid">
        <label class="switch-item">
          <span>开启分享奖励</span>
          <div class="switch-toggle" :class="{ active: settings.shareRewardEnabled }" @click="settings.shareRewardEnabled = !settings.shareRewardEnabled"></div>
        </label>
      </div>
      <div class="form-grid" v-if="settings.shareRewardEnabled">
        <label>每次分享奖励金额: <input v-model.number="settings.shareRewardAmount" type="number" step="0.01" min="0" /></label>
      </div>
    </div>
    <div class="settings-card">
      <h3>分账设置</h3>
      <div class="form-grid">
        <label>搭子订单搭子分成(%): <input v-model.number="orderCommissionPercent" type="number" step="1" min="0" max="100" /></label>
        <label>预约完成搭子分成(%): <input v-model.number="reserveCommissionPercent" type="number" step="1" min="0" max="100" /></label>
        <label>礼物收礼方分成(%): <input v-model.number="giftCommissionPercent" type="number" step="1" min="0" max="100" /></label>
        <label>通话搭子分成(%): <input v-model.number="callCommissionPercent" type="number" step="1" min="0" max="100" /></label>
        <label>付费内容发送方分成(%): <input v-model.number="mediaCommissionPercent" type="number" step="1" min="0" max="100" /></label>
      </div>
      <p class="form-hint">搭子所得占订单/预约金额的百分比，礼物所得占礼物金额的百分比，通话与付费内容按对应所得金额计算，其余归平台。订单默认 70%，预约默认 100%（全额给搭子），礼物/通话/付费内容默认 70%。</p>
    </div>
    <div class="settings-card">
      <h3>推荐热门收费</h3>
      <div class="form-grid">
        <label>首页推荐（金币/小时）: <input v-model.number="boostPrices.recommend" type="number" step="1" min="1" /></label>
        <label>交友推荐（金币/小时）: <input v-model.number="boostPrices.friend" type="number" step="1" min="1" /></label>
        <label>线下推荐（金币/小时）: <input v-model.number="boostPrices.offline" type="number" step="1" min="1" /></label>
        <label>线上推荐（金币/小时）: <input v-model.number="boostPrices.online" type="number" step="1" min="1" /></label>
      </div>
      <p class="form-hint">用户端「推荐热门」按场景选择 1~12 小时，总价 = 每小时单价 × 小时数，确认后从金币余额扣除；购买期间用户卡片置顶对应推荐位。</p>
    </div>
    <button class="btn-primary save-btn" @click="saveSettings">保存设置</button>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import adminService from '../../services/adminService'
import { useToast } from '../../composables/useToast'
import { rateToPercent, percentToRate } from '../../common/common'
const toast = useToast()

const settings = ref({
  siteName: 'eu搭子', siteDescription: '专业游戏搭子平台',
  contactPhone: '400-888-8888', contactEmail: 'admin@eudazi.com',
  userInitBalance: 0, withdrawMinAmount: 50, withdrawFeeRate: 0.02,
  registerEnabled: true, giftEnabled: true,
  realNameEnabled: true, realNameAutoApprove: false,
  voiceChatEnabled: false, videoChatEnabled: false,
  shareEnabled: true, shareRewardEnabled: false, shareRewardAmount: 0,
  wechatLoginEnabled: true, qqLoginEnabled: true,
  alipayEnabled: true, wechatPayEnabled: true
})

// 分账比例以百分比(%)单独维护，保存时换算为后端使用的 0~1 小数
const orderCommissionPercent = ref(70)
const reserveCommissionPercent = ref(100)
const giftCommissionPercent = ref(70)
const callCommissionPercent = ref(70)
const mediaCommissionPercent = ref(70)

// 推荐热门每小时金币单价（与后端 recommendBoostService 默认值保持一致）
const DEFAULT_BOOST_PRICES = { recommend: 10, friend: 8, offline: 10, online: 6 }
const boostPrices = ref({ ...DEFAULT_BOOST_PRICES })

const loadSettings = async () => {
  try {
    const res = await adminService.getSystemSettings()
    if (res.code === 200 || res.code === 0) {
      const data = { ...(res.data || {}) }
      if (data.order_commission_rate !== undefined) {
        orderCommissionPercent.value = rateToPercent(data.order_commission_rate)
      }
      if (data.reserve_commission_rate !== undefined) {
        reserveCommissionPercent.value = rateToPercent(data.reserve_commission_rate)
      }
      if (data.gift_commission_rate !== undefined) {
        giftCommissionPercent.value = rateToPercent(data.gift_commission_rate)
      }
      if (data.call_commission_rate !== undefined) {
        callCommissionPercent.value = rateToPercent(data.call_commission_rate)
      }
      if (data.media_income_rate !== undefined) {
        mediaCommissionPercent.value = rateToPercent(data.media_income_rate)
      }
      // 推荐热门单价以 JSON 字符串存储，单独解析，避免以字符串原值回写
      if (data.recommend_boost_hour_prices !== undefined) {
        try {
          const parsed = typeof data.recommend_boost_hour_prices === 'string'
            ? JSON.parse(data.recommend_boost_hour_prices)
            : data.recommend_boost_hour_prices
          boostPrices.value = { ...DEFAULT_BOOST_PRICES, ...(parsed || {}) }
        } catch (e) {
          boostPrices.value = { ...DEFAULT_BOOST_PRICES }
        }
      }
      // 分账比例与推荐热门单价不进通用设置对象，避免以原值回写
      delete data.order_commission_rate
      delete data.reserve_commission_rate
      delete data.gift_commission_rate
      delete data.call_commission_rate
      delete data.media_income_rate
      delete data.recommend_boost_hour_prices
      settings.value = { ...settings.value, ...data }
    }
  } catch (e) { toast.error('加载设置失败: ' + (e.message || '网络错误')) }
}

const saveSettings = async () => {
  const op = Number(orderCommissionPercent.value)
  const rp = Number(reserveCommissionPercent.value)
  const gp = Number(giftCommissionPercent.value)
  const cp = Number(callCommissionPercent.value)
  const mp = Number(mediaCommissionPercent.value)
  if (!(op >= 0 && op <= 100) || !(rp >= 0 && rp <= 100) || !(gp >= 0 && gp <= 100) ||
    !(cp >= 0 && cp <= 100) || !(mp >= 0 && mp <= 100)) {
    toast.error('分成比例需在 0~100 之间')
    return
  }
  // 推荐热门单价必须为大于 0 的数字，避免 0 元上热门或写入脏值
  const prices = {}
  for (const key of Object.keys(DEFAULT_BOOST_PRICES)) {
    const value = Number(boostPrices.value[key])
    if (!Number.isFinite(value) || value <= 0) {
      toast.error('推荐热门每小时金币需大于 0')
      return
    }
    prices[key] = value
  }
  try {
    const res = await adminService.updateSystemSettings({
      ...settings.value,
      order_commission_rate: percentToRate(op),
      reserve_commission_rate: percentToRate(rp),
      gift_commission_rate: percentToRate(gp),
      call_commission_rate: percentToRate(cp),
      media_income_rate: percentToRate(mp),
      recommend_boost_hour_prices: JSON.stringify(prices)
    })
    if (res.code === 200 || res.code === 0) {
      toast.success('设置保存成功')
    } else {
      toast.error(res.message || '保存失败')
    }
  } catch (e) { toast.error('保存失败: ' + (e.message || '网络错误')) }
}

onMounted(loadSettings)
</script>

<style scoped>
.settings-page { max-width: 600px; }
.settings-card { background: #fff; border-radius: 8px; padding: 20px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
.settings-card h3 { font-size: 15px; color: #333; margin-bottom: 12px; }
.form-grid { display: grid; gap: 12px; }
.form-grid label { display: flex; flex-direction: column; font-size: 13px; color: #666; gap: 4px; }
.form-grid input { padding: 8px; border: 1px solid #d9d9d9; border-radius: 4px; }
.form-hint { margin-top: 8px; font-size: 12px; color: #999; line-height: 1.5; }
.switch-grid { display: grid; gap: 12px; }
.switch-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; font-size: 14px; cursor: pointer; }
.switch-toggle { width: 44px; height: 22px; background: #ccc; border-radius: 11px; position: relative; transition: background 0.2s; }
.switch-toggle::after { content: ''; position: absolute; width: 18px; height: 18px; background: #fff; border-radius: 50%; top: 2px; left: 2px; transition: left 0.2s; }
.switch-toggle.active { background: #1890ff; }
.switch-toggle.active::after { left: 24px; }
.btn-primary { padding: 10px 24px; background: #1890ff; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 14px; }
.save-btn { margin-top: 8px; }
</style>
