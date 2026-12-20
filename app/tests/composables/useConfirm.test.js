import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { confirm, promptConfirm, confirmState, settleConfirm } from '@/composables/useConfirm'

const mountDialog = () => mount(ConfirmDialog, { global: { stubs: { teleport: true } } })

describe('useConfirm / ConfirmDialog', () => {
  it('confirm 点确认回传 true，点取消回传 false', async () => {
    const okPromise = confirm({ title: '删除照片', content: '确定要删除这张照片吗？', danger: true })
    const wrapper = mountDialog()
    await nextTick()

    expect(wrapper.find('.confirm-title').text()).toBe('删除照片')
    expect(wrapper.find('.confirm-content').text()).toBe('确定要删除这张照片吗？')
    expect(wrapper.find('.confirm-btn.confirm').classes()).toContain('danger')

    await wrapper.find('.confirm-btn.confirm').trigger('click')
    await expect(okPromise).resolves.toBe(true)
    expect(confirmState.visible).toBe(false)

    const cancelPromise = confirm({ content: '确定取消？' })
    await nextTick()
    await wrapper.find('.confirm-btn.cancel').trigger('click')
    await expect(cancelPromise).resolves.toBe(false)
  })

  it('点遮罩等同取消，不触发确认', async () => {
    const p = confirm({ content: '确定取消？' })
    const wrapper = mountDialog()
    await nextTick()

    await wrapper.find('.confirm-overlay').trigger('click')
    await expect(p).resolves.toBe(false)
  })

  it('promptConfirm 确认返回输入值，取消返回 null', async () => {
    const p = promptConfirm({ title: '申诉原因', placeholder: '请描述具体问题', maxlength: 100 })
    const wrapper = mountDialog()
    await nextTick()

    expect(wrapper.find('.confirm-input').exists()).toBe(true)
    await wrapper.find('.confirm-input').setValue('服务态度问题')
    await wrapper.find('.confirm-btn.confirm').trigger('click')
    await expect(p).resolves.toBe('服务态度问题')

    const cancel = promptConfirm({ title: '拒绝预约', placeholder: '可留空' })
    await nextTick()
    await wrapper.find('.confirm-btn.cancel').trigger('click')
    await expect(cancel).resolves.toBeNull()
  })

  it('promptConfirm 支持默认值与常用原因胶囊', async () => {
    const p = promptConfirm({
      title: '拒绝预约',
      defaultValue: '临时有事',
      quickReasons: ['时间冲突', '临时有事', '不在接单范围']
    })
    const wrapper = mountDialog()
    await nextTick()

    expect(confirmState.inputValue).toBe('临时有事')
    const chips = wrapper.findAll('.confirm-chip')
    expect(chips).toHaveLength(3)
    expect(chips[1].classes()).toContain('active')

    await chips[0].trigger('click')
    expect(confirmState.inputValue).toBe('时间冲突')
    await wrapper.find('.confirm-btn.confirm').trigger('click')
    await expect(p).resolves.toBe('时间冲突')
  })

  it('确认弹窗未结算时再次打开，上一轮按取消结算', async () => {
    const first = confirm({ content: '第一轮' })
    const second = promptConfirm({ content: '第二轮' })
    await expect(first).resolves.toBe(false)

    settleConfirm(true)
    await expect(second).resolves.toBe('')
    await flushPromises()
  })
})
