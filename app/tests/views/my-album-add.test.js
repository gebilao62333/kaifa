import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { album, auth, toast, router } = vi.hoisted(() => ({
  album: { getPhotos: vi.fn(), getAlbumNames: vi.fn(), deleteAlbumName: vi.fn(), deletePhoto: vi.fn() },
  auth: { isLoggedIn: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  router: { back: vi.fn(), push: vi.fn() }
}))

vi.mock('@/services/albumService', () => ({ albumService: album }))
vi.mock('@/common/common', () => ({ isLoggedIn: auth.isLoggedIn }))
vi.mock('@/composables/useToast', () => ({ toast }))
vi.mock('@/common/route', () => ({
  useRouter: () => router,
  useRoute: () => ({ query: {}, params: {}, path: '/my-album', meta: {} })
}))
// 添加照片走文件选择，测试里不触发真实文件对话框
vi.mock('@/utils/filePicker', () => ({ openFilePicker: vi.fn() }))
vi.mock('@/services/mediaPicker', () => ({ chooseImages: vi.fn() }))

import MyAlbum from '@/pages/MyAlbum.vue'
import { confirmState, settleConfirm } from '@/composables/useConfirm'

const mountPage = async () => {
  const wrapper = mount(MyAlbum)
  await flushPromises()
  return wrapper
}

describe('MyAlbum 添加照片弹层', () => {
  beforeEach(() => {
    album.getPhotos.mockReset().mockResolvedValue({ data: { list: [], total: 0 } })
    album.getAlbumNames.mockReset().mockResolvedValue({ code: 200, data: [] })
    album.deleteAlbumName.mockReset().mockResolvedValue({ code: 200, data: { affected: 2, purged: false } })
    auth.isLoggedIn.mockReset().mockReturnValue(true)
    toast.success.mockReset()
    toast.error.mockReset()
    router.push.mockReset()
  })

  it('未登录点「+」不打开弹层，跳转登录页', async () => {
    auth.isLoggedIn.mockReturnValue(false)
    const wrapper = await mountPage()

    await wrapper.find('.add-btn').trigger('click')
    await flushPromises()

    expect(router.push).toHaveBeenCalledWith('/login')
    expect(wrapper.find('.modal').exists()).toBe(false)
  })

  it('已登录点「+」打开添加照片弹层，未选图时确定不可用', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.add-btn').trigger('click')
    await flushPromises()

    const modal = wrapper.find('.modal')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('添加照片')
    expect(wrapper.find('.modal-btn.confirm').attributes('disabled')).toBeDefined()
  })

  it('点取消关闭弹层', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.add-btn').trigger('click')
    await flushPromises()
    await wrapper.find('.modal-btn.cancel').trigger('click')
    await flushPromises()

    expect(wrapper.find('.modal').exists()).toBe(false)
  })

  it('挂载时加载相册名并渲染分组筛选 chips，点 chip 按相册名筛选', async () => {
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 2 }] })
    const wrapper = await mountPage()

    const chips = wrapper.findAll('.filter-chip')
    expect(chips.length).toBe(3)
    expect(chips.map(c => c.text()).join('|')).toContain('旅行 2')

    await chips[2].trigger('click')
    await flushPromises()

    expect(album.getPhotos).toHaveBeenLastCalledWith(1, '旅行')
  })

  it('无相册名时不渲染筛选 chips', async () => {
    const wrapper = await mountPage()
    expect(wrapper.find('.filter-chip').exists()).toBe(false)
  })

  it('点 chip 的 × 弹出确认，选「仅删除分组」调接口并刷新', async () => {
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 2 }] })
    const wrapper = await mountPage()

    await wrapper.find('.chip-del').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('删除分组「旅行」')

    const btns = wrapper.findAll('.modal-btn')
    const moveOutBtn = btns.find(b => b.text() === '仅删除分组')
    await moveOutBtn.trigger('click')
    await flushPromises()

    expect(album.deleteAlbumName).toHaveBeenCalledWith('旅行', false)
    expect(toast.success).toHaveBeenCalledWith('已移出分组')
    expect(album.getPhotos).toHaveBeenLastCalledWith(1, undefined)
  })

  it('选「删除分组及照片」带 purge=true', async () => {
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 2 }] })
    const wrapper = await mountPage()

    await wrapper.find('.chip-del').trigger('click')
    await flushPromises()
    const dangerBtn = wrapper.findAll('.modal-btn').find(b => b.text() === '删除分组及照片')
    await dangerBtn.trigger('click')
    await flushPromises()

    expect(album.deleteAlbumName).toHaveBeenCalledWith('旅行', true)
    expect(toast.success).toHaveBeenCalledWith('分组及照片已删除')
  })
})

describe('MyAlbum 全部视图相册封面墙', () => {
  const mockCoverData = () => {
    album.getPhotos.mockResolvedValue({
      code: 200,
      data: {
        list: [
          { id: 1, url: 'a.jpg', albumName: '旅行', likeCount: 0 },
          { id: 2, url: 'b.jpg', albumName: '旅行', likeCount: 0 },
          { id: 3, url: 'c.jpg', albumName: '', likeCount: 0 }
        ],
        total: 3
      }
    })
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 2, cover: 'b.jpg' }] })
  }

  beforeEach(() => {
    album.getPhotos.mockReset().mockResolvedValue({ data: { list: [], total: 0 } })
    album.getAlbumNames.mockReset().mockResolvedValue({ code: 200, data: [] })
    album.deleteAlbumName.mockReset().mockResolvedValue({ code: 200, data: { affected: 2, purged: false } })
    album.deletePhoto.mockReset().mockResolvedValue({ code: 200 })
    auth.isLoggedIn.mockReset().mockReturnValue(true)
    toast.success.mockReset()
    toast.error.mockReset()
    router.push.mockReset()
  })

  it('打开页面默认展示封面卡（命名分组 + 未分组），不平铺照片', async () => {
    mockCoverData()
    const wrapper = await mountPage()

    const covers = wrapper.findAll('.cover-item')
    expect(covers.length).toBe(2)
    expect(covers[0].text()).toContain('旅行')
    expect(covers[0].text()).toContain('2 张')
    expect(covers[1].text()).toContain('未分组')
    expect(covers[1].text()).toContain('1 张')
    // 全部视图不再平铺照片网格
    expect(wrapper.find('.album-grid').exists()).toBe(false)
  })

  it('无未分组照片时不渲染未分组封面卡', async () => {
    album.getPhotos.mockResolvedValue({
      code: 200,
      data: { list: [{ id: 1, url: 'a.jpg', albumName: '旅行', likeCount: 0 }], total: 1 }
    })
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 1, cover: 'a.jpg' }] })
    const wrapper = await mountPage()

    const covers = wrapper.findAll('.cover-item')
    expect(covers.length).toBe(1)
    expect(covers[0].text()).not.toContain('未分组')
  })

  it('点封面卡进入对应分组并拉取该组照片', async () => {
    mockCoverData()
    const wrapper = await mountPage()

    album.getPhotos.mockResolvedValue({
      code: 200,
      data: { list: [{ id: 1, url: 'a.jpg', albumName: '旅行', likeCount: 0 }], total: 1 }
    })
    await wrapper.findAll('.cover-item')[0].trigger('click')
    await flushPromises()

    expect(album.getPhotos).toHaveBeenLastCalledWith(1, '旅行')
    // 分组内平铺照片，封面墙消失
    expect(wrapper.find('.album-grid').exists()).toBe(true)
    expect(wrapper.find('.cover-grid').exists()).toBe(false)
  })

  it('分组内点「全部」chip 返回封面墙', async () => {
    mockCoverData()
    const wrapper = await mountPage()

    await wrapper.findAll('.cover-item')[0].trigger('click')
    await flushPromises()
    album.getPhotos.mockClear()
    mockCoverData()

    const allChip = wrapper.findAll('.filter-chip').find(c => c.text() === '全部')
    await allChip.trigger('click')
    await flushPromises()

    expect(album.getPhotos).toHaveBeenLastCalledWith(1, undefined)
    expect(wrapper.find('.cover-grid').exists()).toBe(true)
    expect(wrapper.find('.album-grid').exists()).toBe(false)
  })

  it('照片右上角删除按钮：确认后调接口并移除该照片', async () => {
    album.getPhotos.mockResolvedValue({
      code: 200,
      data: { list: [{ id: 1, url: 'a.jpg', albumName: '旅行', likeCount: 0 }], total: 1 }
    })
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 1, cover: 'a.jpg' }] })
    const wrapper = await mountPage()

    // 进入「旅行」分组后平铺照片，点击删除按钮
    await wrapper.findAll('.cover-item')[0].trigger('click')
    await flushPromises()
    await wrapper.find('.photo-del').trigger('click')
    await flushPromises()

    // 走站内确认弹层，不再弹原生 window.confirm
    expect(confirmState.visible).toBe(true)
    settleConfirm(true)
    await flushPromises()

    expect(album.deletePhoto).toHaveBeenCalledWith(1)
    expect(wrapper.find('.photo-item').exists()).toBe(false)
  })

  it('取消确认时不发起删除请求', async () => {
    album.getPhotos.mockResolvedValue({
      code: 200,
      data: { list: [{ id: 1, url: 'a.jpg', albumName: '旅行', likeCount: 0 }], total: 1 }
    })
    album.getAlbumNames.mockResolvedValue({ code: 200, data: [{ name: '旅行', count: 1, cover: 'a.jpg' }] })
    const wrapper = await mountPage()

    await wrapper.findAll('.cover-item')[0].trigger('click')
    await flushPromises()
    await wrapper.find('.photo-del').trigger('click')
    await flushPromises()

    expect(confirmState.visible).toBe(true)
    settleConfirm(false)
    await flushPromises()

    expect(album.deletePhoto).not.toHaveBeenCalled()
    expect(wrapper.find('.photo-item').exists()).toBe(true)
  })
})
