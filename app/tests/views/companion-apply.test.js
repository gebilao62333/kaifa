import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { games, region, upload, perm, audio } = vi.hoisted(() => ({
  games: { getApplyStatus: vi.fn(), applyCompanion: vi.fn() },
  region: { getProvinces: vi.fn() },
  upload: { uploadFile: vi.fn() },
  perm: { requestMicrophonePermission: vi.fn(), getPermissionGuideSteps: vi.fn(() => []) },
  audio: { startRecord: vi.fn(), stopRecord: vi.fn(), cancelRecord: vi.fn() }
}))

vi.mock('@/services/gamesService', () => ({ default: games }))
vi.mock('@/services/regionService', () => ({ default: region }))
vi.mock('@/services/uploadService', () => ({ uploadFile: upload.uploadFile }))
vi.mock('@/services/audioRecorder', () => ({ default: audio }))
vi.mock('@/composables/usePermissions', () => ({ usePermissions: () => perm }))

// 子组件在别处已有独立用例；这里只验证父页面的数据收集、提交与审核状态展示
const OnlineCompanionStub = {
  name: 'OnlineCompanion',
  props: ['modelValue', 'statusMap'],
  emits: ['update:modelValue', 'change'],
  template: '<div class="online-companion-stub"></div>'
}
const OfflineCompanionStub = {
  name: 'OfflineCompanion',
  props: ['modelValue'],
  emits: ['update:modelValue', 'change'],
  template: '<div class="offline-companion-stub"></div>'
}
const ApplyFormStub = {
  name: 'OnlineApplyForm',
  props: ['modelValue'],
  emits: ['submit', 'openPicker', 'imageUpload', 'toggleRecording', 'deleteAudio', 'toggleAudioPlay'],
  template: '<div class="apply-form-stub"></div>'
}

import CompanionApply from '@/pages/CompanionApply.vue'

const mountPage = () => mount(CompanionApply, {
  global: {
    stubs: {
      OnlineCompanion: OnlineCompanionStub,
      OfflineCompanion: OfflineCompanionStub,
      OnlineApplyForm: ApplyFormStub,
      OfflineApplyForm: ApplyFormStub
    }
  }
})

const acceptOnlineAgreements = async (wrapper) => {
  // 协议勾选框是自定义 view（uni-app H5 下原生 checkbox 不可用），点击切换
  for (const id of ['online-register-agreement', 'online-privacy-agreement', 'online-minor-agreement']) {
    await wrapper.find('#' + id).trigger('click')
  }
}

const openOnlineApplyModal = async (wrapper) => {
  await acceptOnlineAgreements(wrapper)
  const companion = wrapper.findComponent(OnlineCompanionStub)
  companion.vm.$emit('update:modelValue', [9])
  companion.vm.$emit('change', [{ gameId: 5, name: '王者荣耀', tags: ['温柔'], category: 'online' }])
  await flushPromises()
  await wrapper.find('.confirm-btn').trigger('click')
  await flushPromises()
}

const openOfflineApplyModal = async (wrapper) => {
  await acceptOnlineAgreements(wrapper)
  const companion = wrapper.findComponent(OfflineCompanionStub)
  companion.vm.$emit('update:modelValue', [201])
  companion.vm.$emit('change', [{ serviceId: 201, id: 201, name: '逛街陪伴', tags: ['逛街'], category: 'offline' }])
  await flushPromises()
  await wrapper.find('.confirm-btn').trigger('click')
  await flushPromises()
}

const openBothApplyModal = async (wrapper) => {
  await acceptOnlineAgreements(wrapper)
  const online = wrapper.findComponent(OnlineCompanionStub)
  const offline = wrapper.findComponent(OfflineCompanionStub)
  online.vm.$emit('update:modelValue', [9])
  online.vm.$emit('change', [{ gameId: 5, name: '王者荣耀', tags: ['温柔'], category: 'online' }])
  offline.vm.$emit('update:modelValue', [201])
  offline.vm.$emit('change', [{ serviceId: 201, id: 201, name: '逛街陪伴', tags: ['逛街'], category: 'offline' }])
  await flushPromises()
  await wrapper.find('.confirm-btn').trigger('click')
  await flushPromises()
}

describe('CompanionApply 入驻 5 字段与审核状态（P1-9）', () => {
  beforeEach(() => {
    games.getApplyStatus.mockReset().mockResolvedValue({ data: { status: 0 } })
    games.applyCompanion.mockReset().mockResolvedValue({ data: {} })
    region.getProvinces.mockReset().mockResolvedValue({ code: 200, data: [] })
    perm.requestMicrophonePermission.mockReset()
    perm.getPermissionGuideSteps.mockReset().mockReturnValue([])
    audio.cancelRecord.mockReset()
  })

  it('线上审核状态映射到服务卡片：审核中/已开通锁定，暂停/驳回不锁定', async () => {
    const cases = [
      { status: 1, map: { 5: 1 } },
      { status: 2, map: { 5: 2 } },
      // 3=已暂停、0=不通过 不在申请页锁定卡片（后者由「我的服务」页承担展示）
      { status: 3, map: {} },
      { status: 0, map: {} }
    ]
    for (const item of cases) {
      games.getApplyStatus.mockImplementation((type) => Promise.resolve({
        data: type === 'online'
          ? { status: item.status, hasApplied: true, gameId: 5 }
          : { status: 0, hasApplied: false }
      }))
      const wrapper = mountPage()
      await flushPromises()
      expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual(item.map)
      wrapper.unmount()
    }
  })

  it('未提交过申请的业务不锁定任何服务卡片', async () => {
    games.getApplyStatus.mockResolvedValue({ data: { status: 0, hasApplied: false } })
    const wrapper = mountPage()
    await flushPromises()
    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({})
    expect(wrapper.find('.apply-status-bar').exists()).toBe(false)
    wrapper.unmount()
  })

  it('线上/线下状态并行查询，线上状态只影响线上服务卡片', async () => {
    games.getApplyStatus.mockImplementation((type) => Promise.resolve({
      data: type === 'offline'
        ? { status: 1, hasApplied: true, gameId: 6, serviceType: 'offline' }
        : { status: 2, hasApplied: true, gameId: 5, serviceType: 'online' }
    }))
    const wrapper = mountPage()
    await flushPromises()

    // 两类业务都必须查询，避免只刷新其中一类
    expect(games.getApplyStatus).toHaveBeenCalledWith('online')
    expect(games.getApplyStatus).toHaveBeenCalledWith('offline')
    // 线下 gameId 6 不应混入线上卡片的锁定映射
    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({ 5: 2 })
    wrapper.unmount()
  })

  it('审核中的业务以卡片角标 1 传递，页面不再渲染独立状态条', async () => {
    games.getApplyStatus.mockImplementation((type) => Promise.resolve({
      data: type === 'online'
        ? { status: 1, hasApplied: true, gameId: 5, serviceType: 'online' }
        : { status: 0, hasApplied: false }
    }))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({ 5: 1 })
    // 审核态由服务卡片自身角标展示，申请页只保留「业务暂停」提示条
    expect(wrapper.find('.apply-status-bar').exists()).toBe(false)
    wrapper.unmount()
  })

  it('被驳回时不锁定服务卡片，驳回原因由「我的服务」页承担展示', async () => {
    games.getApplyStatus.mockImplementation((type) => Promise.resolve({
      data: type === 'online'
        ? { status: 0, hasApplied: true, gameId: 5, rejectReason: '资料截图不清晰' }
        : { status: 0, hasApplied: false }
    }))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({})
    expect(wrapper.find('.apply-status-bar').exists()).toBe(false)
    wrapper.unmount()
  })

  it('审核状态接口失败时静默隐藏，不影响页面渲染', async () => {
    games.getApplyStatus.mockRejectedValue(new Error('status down'))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({})
    expect(wrapper.find('.apply-status-bar').exists()).toBe(false)
    expect(wrapper.findAll('.service-tabs')).toHaveLength(1)
    wrapper.unmount()
  })

  it('提交申请时把表单已收集的 5 个入驻字段一并提交', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await openOnlineApplyModal(wrapper)

    const form = wrapper.findComponent(ApplyFormStub)
    const model = form.props('modelValue')
    Object.assign(model, {
      skillIntro: '五年王者，节奏型打野',
      price: '30',
      city: 'shanghai',
      level: 'professional',
      zone: 'china-east',
      position: 'jungle',
      playType: 'carry'
    })
    form.vm.$emit('submit')
    await flushPromises()

    expect(games.applyCompanion).toHaveBeenCalledTimes(1)
    expect(games.applyCompanion).toHaveBeenCalledWith(expect.objectContaining({
      gameId: 5,
      serviceType: 'online',
      city: 'shanghai',
      skillLevel: 'professional',
      zone: 'china-east',
      position: 'jungle',
      playType: 'carry'
    }))
  })

  it('提交成功后刷新审核状态', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await openOnlineApplyModal(wrapper)
    games.getApplyStatus.mockClear()

    const form = wrapper.findComponent(ApplyFormStub)
    Object.assign(form.props('modelValue'), { skillIntro: 'x', price: '30' })
    form.vm.$emit('submit')
    await flushPromises()

    // 线上/线下双业务并行查询：提交成功后两类状态一起刷新
    expect(games.getApplyStatus).toHaveBeenCalledTimes(2)
  })

  it('仅选线上搭子：提交单条 online 申请并清空选择', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await openOnlineApplyModal(wrapper)

    const form = wrapper.findComponent(ApplyFormStub)
    Object.assign(form.props('modelValue'), { skillIntro: 'x', price: '30' })
    form.vm.$emit('submit')
    await flushPromises()

    expect(games.applyCompanion).toHaveBeenCalledTimes(1)
    expect(games.applyCompanion).toHaveBeenCalledWith(expect.objectContaining({
      gameId: 5,
      serviceType: 'online'
    }))
    // 弹窗已关闭，选择被清空
    expect(wrapper.find('.modal-overlay').exists()).toBe(false)
    expect(wrapper.find('.apply-actions').exists()).toBe(false)
  })

  it('仅选线下搭子：提交单条 offline 申请并清空选择', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await openOfflineApplyModal(wrapper)

    const form = wrapper.findComponent(ApplyFormStub)
    Object.assign(form.props('modelValue'), { skillIntro: 'x', price: '60' })
    form.vm.$emit('submit')
    await flushPromises()

    expect(games.applyCompanion).toHaveBeenCalledTimes(1)
    expect(games.applyCompanion).toHaveBeenCalledWith(expect.objectContaining({
      gameId: 201,
      serviceType: 'offline',
      price: 60
    }))
    expect(wrapper.find('.modal-overlay').exists()).toBe(false)
    expect(wrapper.find('.apply-actions').exists()).toBe(false)
  })

  it('同时选线上+线下：一次表单提交两条独立申请', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await openBothApplyModal(wrapper)

    // 双类型提示文案展示
    expect(wrapper.find('.apply-summary').text()).toContain('已选线上 1 项 + 线下 1 项')

    const form = wrapper.findComponent(ApplyFormStub)
    Object.assign(form.props('modelValue'), {
      skillIntro: '全能搭子',
      price: '50',
      city: 'shanghai'
    })
    form.vm.$emit('submit')
    await flushPromises()

    // 一次表单循环提交 2 次，分别带 online/offline serviceType
    expect(games.applyCompanion).toHaveBeenCalledTimes(2)
    const calls = games.applyCompanion.mock.calls.map(c => c[0])
    const onlineCall = calls.find(p => p.serviceType === 'online')
    const offlineCall = calls.find(p => p.serviceType === 'offline')
    expect(onlineCall).toBeTruthy()
    expect(onlineCall).toMatchObject({ gameId: 5, price: 50, description: '全能搭子', city: 'shanghai' })
    expect(offlineCall).toBeTruthy()
    expect(offlineCall).toMatchObject({ gameId: 201, price: 50, description: '全能搭子', city: 'shanghai' })

    // 全部成功后清空选择并关闭弹窗
    expect(wrapper.find('.modal-overlay').exists()).toBe(false)
    expect(wrapper.find('.apply-actions').exists()).toBe(false)
  })

  it('同类型多条档案：list 中审核中/已开通的 gameId 逐条映射到服务卡片', async () => {
    games.getApplyStatus.mockImplementation((type) => Promise.resolve({
      data: type === 'online'
        ? {
            status: 2, hasApplied: true,
            list: [
              { id: 1, status: 2, gameId: 1, gameName: '王者荣耀', serviceType: 'online' },
              { id: 2, status: 1, gameId: 2, gameName: '英雄联盟', serviceType: 'online' },
              // 已暂停不锁定卡片，避免阻断重新申请
              { id: 3, status: 3, gameId: 3, gameName: '和平精英', serviceType: 'online' }
            ]
          }
        : { status: 0, hasApplied: false, list: [] }
    }))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({ 1: 2, 2: 1 })
    wrapper.unmount()
  })

  it('缺少 gameId 的旧版状态不产生卡片锁定，不影响页面渲染', async () => {
    games.getApplyStatus.mockImplementation((type) => Promise.resolve({
      data: type === 'online'
        ? { status: 1, hasApplied: true, serviceType: 'online' }
        : { status: 0, hasApplied: false }
    }))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({})
    expect(wrapper.findAll('.service-tabs')).toHaveLength(1)
    wrapper.unmount()
  })

  it('已开通状态只用于卡片角标，不再额外渲染价格/开通时间状态条', async () => {
    games.getApplyStatus.mockImplementation((type) => Promise.resolve({
      data: type === 'online'
        ? { status: 2, hasApplied: true, gameId: 5, price: 30, approveTime: '2026-10-24 10:00:00', serviceType: 'online' }
        : { status: 0, hasApplied: false }
    }))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findComponent(OnlineCompanionStub).props('statusMap')).toEqual({ 5: 2 })
    expect(wrapper.find('.apply-status-info').exists()).toBe(false)
    expect(wrapper.find('.apply-status-bar').exists()).toBe(false)
    wrapper.unmount()
  })

  it('同时选时部分失败：保留选择供重试，未关弹窗', async () => {
    games.applyCompanion
      .mockResolvedValueOnce({ data: {} })
      .mockRejectedValueOnce(new Error('重复申请'))

    const wrapper = mountPage()
    await flushPromises()
    await openBothApplyModal(wrapper)

    const form = wrapper.findComponent(ApplyFormStub)
    Object.assign(form.props('modelValue'), { skillIntro: 'x', price: '30' })
    form.vm.$emit('submit')
    await flushPromises()

    expect(games.applyCompanion).toHaveBeenCalledTimes(2)
    // 部分失败：弹窗未关闭，选择未清空，提示含失败原因
    expect(wrapper.find('.modal-overlay').exists()).toBe(true)
    expect(wrapper.find('.apply-actions').exists()).toBe(true)
    expect(wrapper.find('.toast-overlay').text()).toContain('重复申请')
  })
})
