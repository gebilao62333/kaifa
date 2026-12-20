import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { service, toast, router } = vi.hoisted(() => ({
  service: { getOptions: vi.fn(), create: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), show: vi.fn() },
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn() }
}))

vi.mock('@/services/recommendBoostService', () => ({ default: service, ...service }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ path: '/recommend-hot', query: {}, meta: {} })
}))

import RecommendHot from '@/pages/RecommendHot.vue'

const optionsPayload = () => ({
  data: {
    scenes: [
      {
        scene: 'recommend', label: '首页推荐', perHourCoins: 10,
        durations: [{ hours: 1, coins: 10 }, { hours: 2, coins: 20 }, { hours: 12, coins: 120 }]
      },
      {
        scene: 'friend', label: '交友推荐', perHourCoins: 8,
        durations: [{ hours: 1, coins: 8 }, { hours: 2, coins: 16 }, { hours: 12, coins: 96 }]
      },
      {
        scene: 'offline', label: '线下推荐', perHourCoins: 10,
        durations: [{ hours: 1, coins: 10 }, { hours: 2, coins: 20 }, { hours: 12, coins: 120 }]
      },
      {
        scene: 'online', label: '线上推荐', perHourCoins: 6,
        durations: [{ hours: 1, coins: 6 }, { hours: 2, coins: 12 }, { hours: 12, coins: 72 }]
      }
    ],
    currencyUnit: '金币',
    balance: 100,
    activeBoosts: []
  }
})

const mountPage = async () => {
  const wrapper = mount(RecommendHot)
  await flushPromises()
  return wrapper
}

describe('RecommendHot 推荐热门购买页', () => {
  beforeEach(() => {
    service.getOptions.mockReset().mockResolvedValue(optionsPayload())
    service.create.mockReset().mockResolvedValue({ data: { orderNo: 'DK1', coins: 10 } })
    toast.success.mockReset()
    toast.error.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('渲染 4 个场景与每小时金币提示，默认选中首页推荐的 1 小时', async () => {
    const wrapper = await mountPage()

    const tiles = wrapper.findAll('.scene-tile')
    expect(tiles).toHaveLength(4)
    expect(wrapper.text()).toContain('首页推荐')
    expect(wrapper.text()).toContain('交友推荐')
    expect(wrapper.text()).toContain('线下推荐')
    expect(wrapper.text()).toContain('线上推荐')
    expect(tiles[0].text()).toContain('每小时 10 金币')
    expect(wrapper.find('.summary-total').text()).toContain('合计 10 金币')
    expect(wrapper.text()).toContain('当前金币')
    expect(wrapper.text()).toContain('100')
  })

  it('切换场景与时长后，合计金额按服务端档位价格更新', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('.scene-tile')[1].trigger('click')
    await wrapper.findAll('.duration-chip')[1].trigger('click')
    await flushPromises()

    expect(wrapper.find('.summary-rate').text()).toContain('每小时 8 金币')
    expect(wrapper.find('.summary-total').text()).toContain('合计 16 金币')
  })

  it('确认上热门按所选场景与时长调用接口，成功后刷新数据', async () => {
    const wrapper = await mountPage()
    service.getOptions.mockClear()

    await wrapper.find('.submit-btn').trigger('click')
    await flushPromises()

    expect(service.create).toHaveBeenCalledWith({ scene: 'recommend', hours: 1 })
    expect(toast.success).toHaveBeenCalled()
    // 成功后重新拉取余额与进行中记录
    expect(service.getOptions).toHaveBeenCalled()
  })

  it('余额不足时拦截提交并提示充值', async () => {
    const payload = optionsPayload()
    payload.data.balance = 5
    service.getOptions.mockResolvedValue(payload)
    const wrapper = await mountPage()

    await wrapper.find('.submit-btn').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith('金币不足，请先充值')
    expect(service.create).not.toHaveBeenCalled()
  })

  it('存在进行中的上热门时展示场景与剩余时间', async () => {
    const payload = optionsPayload()
    payload.data.activeBoosts = [{
      id: 1, scene: 'friend', sceneLabel: '交友推荐', hours: 2, coins: 16, remainSeconds: 3660
    }]
    service.getOptions.mockResolvedValue(payload)
    const wrapper = await mountPage()

    expect(wrapper.text()).toContain('进行中的热门')
    expect(wrapper.text()).toContain('交友推荐')
    expect(wrapper.text()).toContain('剩余 1小时1分')
  })
})
