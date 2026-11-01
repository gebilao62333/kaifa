import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'

import StateBlock from '@/components/ui/StateBlock.vue'

describe('StateBlock 三态与整页空态', () => {
  it('默认三态按 state 渲染对应文案', () => {
    expect(mount(StateBlock, { props: { state: 'loading', loadingText: '加载中...' } }).text()).toContain('加载中')
    expect(mount(StateBlock, { props: { state: 'empty', emptyText: '暂无数据' } }).text()).toContain('暂无数据')
    expect(mount(StateBlock, { props: { state: 'error', errorText: '加载失败' } }).text()).toContain('加载失败')
  })

  it('默认不撑开，避免在列表中间被拉成半屏空白', () => {
    const wrapper = mount(StateBlock, { props: { state: 'empty' } })
    expect(wrapper.find('.state-block--fill').exists()).toBe(false)
  })

  it('fill 为真时挂上整页空态类与垂直居中容器', () => {
    const wrapper = mount(StateBlock, { props: { state: 'empty', fill: true } })
    expect(wrapper.find('.state-block.state-block--fill').exists()).toBe(true)
    expect(wrapper.find('.empty-state').exists()).toBe(true)
  })

  it('错误态透出重试事件', async () => {
    const wrapper = mount(StateBlock, { props: { state: 'error' } })
    await wrapper.find('.retry-btn').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })
})
