import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { auth, toast, router, region, upload, media } = vi.hoisted(() => ({
  auth: { getUserInfo: vi.fn(), updateUserInfo: vi.fn(), getRealNameStatus: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  router: { back: vi.fn(), push: vi.fn() },
  region: { getProvinces: vi.fn(), getCities: vi.fn(), getDistricts: vi.fn() },
  upload: vi.fn(),
  media: { chooseImages: vi.fn() }
}))

vi.mock('@/services/authService', () => ({ default: auth }))
vi.mock('@/services/regionService', () => ({ default: region }))
vi.mock('@/services/uploadService', () => ({ uploadFile: upload }))
vi.mock('@/services/mediaPicker', () => ({ chooseImages: media.chooseImages }))
vi.mock('@/common/platform', () => ({ isApp: false }))
vi.mock('@/common/route', () => ({ useRouter: () => router }))
vi.mock('@/composables/useToast', () => ({ toast }))

import EditProfile from '@/pages/EditProfile.vue'

const FULL_EXTRA = {
  birthday: '1999-01-02',
  height: 172,
  weight: 60,
  age: 30,
  profession: '工程师',
  hobbies: ['游戏', '音乐'],
  games: ['王者荣耀'],
  slogans: ['真诚交友', '一起上分'],
  price: 88,
  wechat: 'wx_abc',
  email: 'a@b.com',
  bgImage: 'https://cdn.example.com/bg.png',
  tags: [1, 2, 3]
}

const userInfo = (profileExtra) => ({
  code: 200,
  data: {
    nickname: '老王',
    avatar: 'https://cdn.example.com/avatar.png',
    sex: 1,
    city: '杭州',
    dec: '这个人的签名',
    profileExtra
  }
})

const mountPage = async () => {
  // picker-view 是 uni 组件，测试环境用 stub 消除 "Failed to resolve component" 噪声
  const wrapper = mount(EditProfile, {
    global: { stubs: { 'picker-view': true, 'picker-view-column': true } }
  })
  await flushPromises()
  return wrapper
}

describe('EditProfile 实名认证状态', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    region.getProvinces.mockResolvedValue({ code: 200, data: [] })
    auth.updateUserInfo.mockResolvedValue({ code: 200 })
    auth.getUserInfo.mockResolvedValue(userInfo(null))
  })

  it('已认证（status=2）显示已认证，不再展示去认证', async () => {
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 2, enabled: true } })
    const wrapper = await mountPage()

    expect(wrapper.find('.verify-status').text()).toContain('已认证')
    expect(wrapper.find('.verify-btn').exists()).toBe(false)
  })

  it('审核中（status=1）显示审核中且不可再提交', async () => {
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 1, enabled: true } })
    const wrapper = await mountPage()

    expect(wrapper.find('.verify-status').text()).toContain('审核中')
    expect(wrapper.find('.verify-btn').exists()).toBe(false)
  })

  it('管理后台关闭实名认证时隐藏该行，保留 VIP 行', async () => {
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 0, enabled: false } })
    const wrapper = await mountPage()

    expect(wrapper.find('.verify-status').exists()).toBe(false)
    expect(wrapper.find('.vip-status').exists()).toBe(true)
  })
})

describe('EditProfile 扩展资料回填（P2-7）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    region.getProvinces.mockResolvedValue({ code: 200, data: [] })
    auth.updateUserInfo.mockResolvedValue({ code: 200 })
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 0, enabled: true } })
  })

  it('回填 profileExtra 的生日/身高/体重/年龄/职业/爱好/擅长游戏/微信/邮箱/背景图/标签', async () => {
    auth.getUserInfo.mockResolvedValue(userInfo(FULL_EXTRA))
    const wrapper = await mountPage()

    expect(wrapper.find('input[placeholder="请输入昵称"]').element.value).toBe('老王')
    expect(wrapper.find('.date-value').text()).toBe('1999-01-02')
    expect(wrapper.find('input[placeholder="170"]').element.value).toBe('172')
    expect(wrapper.find('input[placeholder="60"]').element.value).toBe('60')
    expect(wrapper.find('input[placeholder="25"]').element.value).toBe('30')
    expect(wrapper.find('input[placeholder="请输入职业"]').element.value).toBe('工程师')
    expect(wrapper.find('input[placeholder="请输入微信号"]').element.value).toBe('wx_abc')
    expect(wrapper.find('input[type="email"]').element.value).toBe('a@b.com')

    // hobbyOptions 里「音乐」重复出现一次，渲染会命中两个节点，这里按唯一值断言
    expect([...new Set(wrapper.findAll('.hobby-tag.active').map((n) => n.text()))]).toEqual(['游戏', '音乐'])
    expect(wrapper.findAll('.game-tag.active').map((n) => n.text())).toEqual(['王者荣耀'])
    expect(wrapper.findAll('.slogan-tag.active').map((n) => n.text())).toEqual(['真诚交友', '一起上分'])
    expect(wrapper.findAll('.tag-item.selected')).toHaveLength(3)
    expect(wrapper.find('.bg-preview').attributes('style')).toContain('https://cdn.example.com/bg.png')
  })

  it('保存时把扩展字段作为 profileExtra 一起提交，且保留基础字段逻辑', async () => {
    auth.getUserInfo.mockResolvedValue(userInfo(FULL_EXTRA))
    const wrapper = await mountPage()

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(auth.updateUserInfo).toHaveBeenCalledTimes(1)
    const payload = auth.updateUserInfo.mock.calls[0][0]
    expect(payload).toMatchObject({ nickname: '老王', sex: 1, city: '杭州', dec: '这个人的签名' })
    // 编辑资料页已移除「搭子价格」入口：不再提交 price，服务端按「只合并显式字段」保留旧值
    const { price, ...expectedExtra } = FULL_EXTRA
    expect(payload.profileExtra).toEqual(expectedExtra)
    expect(payload.profileExtra).not.toHaveProperty('price')
    expect(router.back).toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalled()
  })

  it('数组/数字/空值异常时安全降级，不崩溃也不把脏数据写进表单', async () => {
    auth.getUserInfo.mockResolvedValue(userInfo({
      birthday: 19990102,
      height: 'abc',
      weight: 'abc',
      age: 'abc',
      profession: null,
      hobbies: '游戏',
      games: null,
      slogans: '真诚交友',
      wechat: null,
      email: null,
      bgImage: undefined,
      tags: '1,2'
    }))
    const wrapper = await mountPage()

    expect(wrapper.find('.date-value').text()).toBe('请选择生日')
    expect(wrapper.find('input[placeholder="170"]').element.value).toBe('')
    expect(wrapper.find('input[placeholder="60"]').element.value).toBe('')
    expect(wrapper.find('input[placeholder="25"]').element.value).toBe('')
    expect(wrapper.find('input[placeholder="请输入职业"]').element.value).toBe('')
    expect(wrapper.find('input[placeholder="请输入微信号"]').element.value).toBe('')
    expect(wrapper.find('input[type="email"]').element.value).toBe('')
    expect(wrapper.findAll('.hobby-tag.active')).toHaveLength(0)
    expect(wrapper.findAll('.game-tag.active')).toHaveLength(0)
    expect(wrapper.findAll('.slogan-tag.active')).toHaveLength(0)
    expect(wrapper.findAll('.tag-item.selected')).toHaveLength(0)
  })

  it('profileExtra 缺失时不报错，页面仍可正常打开', async () => {
    auth.getUserInfo.mockResolvedValue(userInfo(undefined))
    const wrapper = await mountPage()
    expect(wrapper.find('input[placeholder="请输入昵称"]').element.value).toBe('老王')
    expect(wrapper.find('.date-value').text()).toBe('请选择生日')
  })

  it('清空身高后按 null 提交，支持用户删除已填内容', async () => {
    auth.getUserInfo.mockResolvedValue(userInfo(FULL_EXTRA))
    const wrapper = await mountPage()

    await wrapper.find('input[placeholder="170"]').setValue('')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    const payload = auth.updateUserInfo.mock.calls[0][0]
    expect(payload.profileExtra.height).toBeNull()
    expect(payload.profileExtra.tags).toEqual([1, 2, 3])
  })
})

describe('EditProfile 自定义爱好', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    region.getProvinces.mockResolvedValue({ code: 200, data: [] })
    auth.updateUserInfo.mockResolvedValue({ code: 200 })
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 0, enabled: true } })
    auth.getUserInfo.mockResolvedValue(userInfo(null))
  })

  const addHobby = async (wrapper, name) => {
    await wrapper.find('.hobby-tag.add').trigger('click')
    await flushPromises()
    await wrapper.find('.add-tag-input').setValue(name)
    await wrapper.find('.center-modal-action.primary').trigger('click')
    await flushPromises()
  }

  it('兴趣爱好的「+ 添加」在最后一个，新增后自动选中', async () => {
    const wrapper = await mountPage()
    const tags = wrapper.findAll('.hobby-tag')
    expect(tags[tags.length - 1].classes()).toContain('add')
    expect(tags[tags.length - 1].text()).toBe('+ 添加')

    await addHobby(wrapper, '钓鱼')

    expect(wrapper.find('.center-modal').exists()).toBe(false)
    expect(wrapper.findAll('.hobby-tag').map((n) => n.text())).toContain('钓鱼')
    expect(wrapper.findAll('.hobby-tag.active').map((n) => n.text())).toContain('钓鱼')
  })

  it('自定义爱好随 profileExtra 一起保存', async () => {
    auth.getUserInfo.mockResolvedValue(userInfo(FULL_EXTRA))
    const wrapper = await mountPage()
    await addHobby(wrapper, '钓鱼')

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(auth.updateUserInfo.mock.calls[0][0].profileExtra.hobbies).toEqual(['游戏', '音乐', '钓鱼'])
  })
})

describe('EditProfile 交友口号', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    region.getProvinces.mockResolvedValue({ code: 200, data: [] })
    auth.updateUserInfo.mockResolvedValue({ code: 200 })
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 0, enabled: true } })
    auth.getUserInfo.mockResolvedValue(userInfo(null))
  })

  it('点选口号可多选/取消，再点取消选中', async () => {
    const wrapper = await mountPage()

    await wrapper.findAll('.slogan-tag').find((n) => n.text() === '真诚交友').trigger('click')
    await wrapper.findAll('.slogan-tag').find((n) => n.text() === '一起上分').trigger('click')
    expect(wrapper.findAll('.slogan-tag.active').map((n) => n.text())).toEqual(['真诚交友', '一起上分'])

    await wrapper.findAll('.slogan-tag').find((n) => n.text() === '真诚交友').trigger('click')
    expect(wrapper.findAll('.slogan-tag.active').map((n) => n.text())).toEqual(['一起上分'])
  })

  it('口号的「+ 添加」支持最长 12 字，新增后自动选中并随 profileExtra 保存', async () => {
    const wrapper = await mountPage()

    await wrapper.find('.slogan-tag.add').trigger('click')
    await flushPromises()
    expect(wrapper.find('.add-tag-input').attributes('maxlength')).toBe('12')

    await wrapper.find('.add-tag-input').setValue('有趣的灵魂万里挑一')
    await wrapper.find('.center-modal-action.primary').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.slogan-tag.active').map((n) => n.text())).toContain('有趣的灵魂万里挑一')

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
    expect(auth.updateUserInfo.mock.calls[0][0].profileExtra.slogans).toEqual(['有趣的灵魂万里挑一'])
  })
})

describe('EditProfile 自定义标签', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    region.getProvinces.mockResolvedValue({ code: 200, data: [] })
    auth.updateUserInfo.mockResolvedValue({ code: 200 })
    auth.getRealNameStatus.mockResolvedValue({ data: { status: 0, enabled: true } })
    auth.getUserInfo.mockResolvedValue(userInfo(null))
  })

  const addTag = async (wrapper, name) => {
    await wrapper.find('.tag-item.add').trigger('click')
    await flushPromises()
    await wrapper.find('.add-tag-input').setValue(name)
    await wrapper.find('.center-modal-action.primary').trigger('click')
    await flushPromises()
  }

  it('个人标签的「+ 添加」在最后一个，新增后自动选中并本地持久化', async () => {
    const wrapper = await mountPage()
    const items = wrapper.findAll('.tag-item')
    expect(items[items.length - 1].classes()).toContain('add')
    expect(items[items.length - 1].text()).toBe('+ 添加')

    await wrapper.find('.tag-item.add').trigger('click')
    await flushPromises()
    expect(wrapper.find('.center-modal-title').text()).toBe('添加标签')

    await wrapper.find('.add-tag-input').setValue('幽默风趣')
    await wrapper.find('.center-modal-action.primary').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.tag-item').map((n) => n.text())).toContain('幽默风趣')
    expect(wrapper.findAll('.tag-item.selected').map((n) => n.text())).toEqual(['幽默风趣'])
    expect(JSON.parse(localStorage.getItem('kaifa_custom_tags'))).toEqual([{ id: 1001, name: '幽默风趣' }])
  })

  it('自定义标签重新打开页面后仍展示，可再次点击取消选中', async () => {
    const first = await mountPage()
    await addTag(first, '钓鱼')
    first.unmount()

    // 服务端只存标签 id：刷新后由本地映射还原名称并回填选中状态
    auth.getUserInfo.mockResolvedValue(userInfo({ tags: [1001] }))
    const second = await mountPage()
    expect(second.findAll('.tag-item').map((n) => n.text())).toContain('钓鱼')
    expect(second.findAll('.tag-item.selected').map((n) => n.text())).toEqual(['钓鱼'])

    await second.findAll('.tag-item').find((n) => n.text() === '钓鱼').trigger('click')
    expect(second.findAll('.tag-item.selected')).toHaveLength(0)
  })

  it('标签选择不再限制数量，可全选并保存', async () => {
    const wrapper = await mountPage()
    const items = wrapper.findAll('.tag-item:not(.add)')
    for (const item of items) await item.trigger('click')
    await addTag(wrapper, '钓鱼')

    expect(wrapper.findAll('.tag-item.selected')).toHaveLength(items.length + 1)

    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()

    expect(toast.error).not.toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalled()
    expect(auth.updateUserInfo.mock.calls[0][0].profileExtra.tags).toHaveLength(items.length + 1)
  })
})
