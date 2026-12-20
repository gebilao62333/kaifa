import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { games, demand, toast, router } = vi.hoisted(() => ({
  games: { getCategories: vi.fn() },
  demand: { createDemand: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  router: { back: vi.fn(), push: vi.fn(), replace: vi.fn() }
}))

vi.mock('@/services/gamesService', () => ({ default: games }))
vi.mock('@/services/demandService', () => ({ demandService: demand }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/publish-demand', meta: {} })
}))

import PublishDemand from '@/pages/PublishDemand.vue'

const mountPage = async () => {
  const wrapper = mount(PublishDemand, { global: { stubs: { AppIcon: true } } })
  await flushPromises()
  return wrapper
}

const gameNames = (wrapper) => wrapper.findAll('.game-item').map(n => n.find('.game-name').text())

describe('PublishDemand 选择游戏（后台服务分类）', () => {
  beforeEach(() => {
    games.getCategories.mockReset()
    demand.createDemand.mockReset()
  })

  it('按后台分类渲染线上游戏，未收录的新服务也能显示', async () => {
    games.getCategories.mockResolvedValue({
      data: {
        list: [
          { gameId: 1, gameName: '王者荣耀', serviceType: 'online' },
          { gameId: 2, gameName: '后台新游戏', serviceType: 'online' },
          { gameId: 3, gameName: '后台线下服务', serviceType: 'offline' }
        ]
      }
    })

    const wrapper = await mountPage()
    expect(gameNames(wrapper)).toEqual(['王者荣耀', '后台新游戏'])
  })

  it('切到线下后只展示线下分类，并自动选中首个可用项', async () => {
    games.getCategories.mockResolvedValue({
      data: { list: [{ gameId: 3, gameName: '后台线下服务', serviceType: 'offline' }] }
    })

    const wrapper = await mountPage()
    await wrapper.findAll('.type-item')[1].trigger('click')

    expect(gameNames(wrapper)).toEqual(['后台线下服务'])
    expect(wrapper.findAll('.game-item.active')).toHaveLength(1)
  })
})
