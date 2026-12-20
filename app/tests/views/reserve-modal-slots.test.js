import { mount, flushPromises } from '@vue/test-utils'
import ReserveModal from '@/components/ReserveModal.vue'
import gamesService from '@/services/gamesService'

vi.mock('@/services/gamesService', () => ({
  default: { getCategories: vi.fn().mockResolvedValue({ data: { list: [] } }) }
}))

const TODAY = new Date().toISOString().slice(0, 10)
const TIME_SLOTS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00', '22:00', '23:00']

const companion = (bookedSlots) => ({
  id: 9,
  name: '搭子A',
  avatar: '',
  game: '王者荣耀',
  onlineService: true,
  offlineService: false,
  price: 90,
  bookedSlots
})

const mountModal = async (bookedSlots) => {
  const wrapper = mount(ReserveModal, {
    props: { visible: true, companion: companion(bookedSlots) },
    global: { stubs: { AppIcon: true, SafeImage: true } }
  })
  await flushPromises()
  return wrapper
}

describe('ReserveModal 已约时段', () => {
  it('被占用的整点置灰并标记「已约」，不可选择', async () => {
    const wrapper = await mountModal([{ date: TODAY, time: '10:00' }])

    const startSlots = wrapper.findAll('.time-slot-grid')[0].findAll('.time-slot')
    const booked = startSlots.filter(s => s.text().includes('10:00'))[0]
    expect(booked.classes()).toContain('disabled')
    expect(booked.find('.time-slot-tag').text()).toBe('已约')

    await booked.trigger('click')
    expect(booked.classes()).not.toContain('active')
    // 其余时段不受影响
    expect(startSlots.filter(s => s.text().includes('09:00'))[0].classes()).not.toContain('disabled')
  })

  it('当天全部时段被占满时展示空态并隐藏时段网格', async () => {
    const wrapper = await mountModal(TIME_SLOTS.map(time => ({ date: TODAY, time })))

    expect(wrapper.find('.time-empty').text()).toBe('当日已约满，请更换日期')
    expect(wrapper.findAll('.time-slot').length).toBe(0)
  })

  it('按后台服务分类渲染线上游戏，线下分类不混入', async () => {
    gamesService.getCategories.mockResolvedValueOnce({
      data: {
        list: [
          { gameId: 11, gameName: '后台新游戏', serviceType: 'online' },
          { gameId: 12, gameName: '后台线下服务', serviceType: 'offline' }
        ]
      }
    })
    const wrapper = await mountModal([])
    const names = wrapper.findAll('.game-item .game-name').map(node => node.text())

    expect(names).toEqual(['后台新游戏'])
  })
})
