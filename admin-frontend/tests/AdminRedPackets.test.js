import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { svc, toast, ui, askConfirm } = vi.hoisted(() => ({
  svc: { getRedPackets: vi.fn(), deleteRedPacket: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
  askConfirm: vi.fn(() => Promise.resolve(true)),
  ui: {
    page: { value: 1 },
    pageSize: { value: 20 },
    total: { value: 0 },
    totalPages: { value: 1 },
    formatTime: (t) => String(t || '')
  }
}))

vi.mock('../src/services/adminService', () => ({ default: svc }))
vi.mock('../src/composables/useToast', () => ({ useToast: () => toast }))
vi.mock('../src/composables/useAdminApi', () => ({ useAdminApi: () => ui }))
vi.mock('../src/composables/useConfirm', () => ({ askConfirm }))

import AdminRedPackets from '../src/views/admin/AdminRedPackets.vue'

const packet = {
  id: 7,
  packetNo: 'PK202610220001',
  senderId: 1,
  senderNickname: '发送人',
  type: 'lucky',
  totalNum: 2,
  totalAmount: 2,
  remainNum: 0,
  remainAmount: 0,
  claimedNum: 2,
  claimedAmount: 2,
  expireTime: 0,
  status: 1,
  createTime: 1790000000
}

describe('AdminRedPackets.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    askConfirm.mockResolvedValue(true)
    svc.getRedPackets.mockResolvedValue({
      code: 200,
      data: { list: [packet], pagination: { total: 1 } }
    })
  })

  it('加载并渲染红包记录', async () => {
    const wrapper = mount(AdminRedPackets)
    await flushPromises()

    expect(svc.getRedPackets).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      packetNo: undefined,
      senderId: undefined,
      status: ''
    })
    expect(wrapper.text()).toContain('PK202610220001')
    expect(wrapper.text()).toContain('拼手气')
    expect(wrapper.text()).toContain('已领完')
    expect(wrapper.text()).toContain('2/2')
  })

  it('删除确认后调用接口并刷新列表', async () => {
    svc.deleteRedPacket.mockResolvedValue({ code: 200, data: {} })
    const wrapper = mount(AdminRedPackets)
    await flushPromises()

    await wrapper.find('.btn.danger').trigger('click')
    await flushPromises()

    expect(askConfirm).toHaveBeenCalled()
    expect(svc.deleteRedPacket).toHaveBeenCalledWith(7, false)
    expect(toast.success).toHaveBeenCalled()
    expect(svc.getRedPackets).toHaveBeenCalledTimes(2)
  })

  it('删除失败提示错误', async () => {
    svc.deleteRedPacket.mockRejectedValue(new Error('网络错误'))
    const wrapper = mount(AdminRedPackets)
    await flushPromises()

    await wrapper.find('.btn.danger').trigger('click')
    await flushPromises()

    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('网络错误'))
  })
})
