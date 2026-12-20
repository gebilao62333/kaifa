import { mount } from '@vue/test-utils'
import ImageSourceSheet from '@/components/ui/ImageSourceSheet.vue'
import { overlayCount } from '@/composables/useFullscreenOverlay'

describe('ImageSourceSheet 全屏遮罩计数', () => {
  beforeEach(() => {
    overlayCount.value = 0
  })

  it('打开时 overlayCount 0→1，关闭后 1→0（BottomNav 随之隐藏/恢复）', async () => {
    const wrapper = mount(ImageSourceSheet, {
      props: { modelValue: false },
      global: { stubs: { AppIcon: true } }
    })
    expect(overlayCount.value).toBe(0)

    await wrapper.setProps({ modelValue: true })
    expect(overlayCount.value).toBe(1)
    expect(wrapper.find('.image-source-sheet').exists()).toBe(true)

    await wrapper.find('.sheet-item.cancel').trigger('click')
    expect(wrapper.emitted('update:modelValue').at(-1)).toEqual([false])

    await wrapper.setProps({ modelValue: false })
    expect(overlayCount.value).toBe(0)
    expect(wrapper.find('.image-source-sheet').exists()).toBe(false)
  })

  it('选择照片来源时关闭并回传 camera / gallery', async () => {
    const wrapper = mount(ImageSourceSheet, {
      props: { modelValue: true },
      global: { stubs: { AppIcon: true } }
    })
    expect(overlayCount.value).toBe(1)

    await wrapper.findAll('.sheet-item')[1].trigger('click')
    expect(wrapper.emitted('update:modelValue').at(-1)).toEqual([false])
    expect(wrapper.emitted('gallery')).toHaveLength(1)

    await wrapper.setProps({ modelValue: false })
    expect(overlayCount.value).toBe(0)
  })
})
