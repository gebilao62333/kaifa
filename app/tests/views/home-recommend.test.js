import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import HomeRecommend from '@/components/HomeRecommend.vue'

const buildItem = (over = {}) => ({
  userId: 1,
  nickName: '小美',
  avatar: '',
  tags: [],
  ...over
})

describe('HomeRecommend 在线状态标签', () => {
  it('在线显示绿色「在线」，离线与字段缺失显示黑灰「离线」', () => {
    const wrapper = mount(HomeRecommend, {
      props: {
        companions: [
          buildItem({ userId: 1, online: true }),
          buildItem({ userId: 2, online: false }),
          buildItem({ userId: 3 })
        ],
        loadingCompanions: false
      }
    })

    const status = wrapper.findAll('.status-text')
    expect(status.map((node) => node.text())).toEqual(['在线', '离线', '离线'])

    const boxes = wrapper.findAll('.online-status')
    expect(boxes[0].classes()).toContain('online')
    expect(boxes[1].classes()).toContain('offline')
    expect(boxes[2].classes()).toContain('offline')
  })
})
