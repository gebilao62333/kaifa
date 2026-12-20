import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TrendChart from '../src/components/TrendChart.vue'

const labels = ['11-01', '11-02', '11-03']

describe('TrendChart', () => {
  it('renders an empty hint when there is no data', () => {
    const wrapper = mount(TrendChart, { props: { labels: [], values: [] } })
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.text()).toContain('暂无数据')
  })

  it('renders one bar per value in bar mode', () => {
    const wrapper = mount(TrendChart, {
      props: { labels, values: [1, 0, 3], type: 'bar', seriesName: '新增用户' }
    })
    const bars = wrapper.findAll('rect').filter((node) => node.attributes('fill') === '#1890ff')
    expect(wrapper.find('svg').exists()).toBe(true)
    expect(bars).toHaveLength(3)
  })

  it('renders line dots and formats currency tooltip in line mode', async () => {
    const wrapper = mount(TrendChart, {
      props: { labels, values: [10, 20, 30], type: 'line', color: '#52c41a', seriesName: '收入', valuePrefix: '¥' }
    })
    expect(wrapper.findAll('circle')).toHaveLength(3)

    const slots = wrapper.findAll('rect').filter((node) => node.attributes('fill') === 'transparent')
    await slots[1].trigger('mouseenter')
    expect(wrapper.text()).toContain('11-02')
    expect(wrapper.text()).toContain('收入：¥20')
  })
})
