import { request } from '../common/common'
import { uploadFile } from './uploadService'

const PAGE_SIZE = 12

export const albumService = {
  // albumName 显式传入时按相册名筛选（空串 = 未分组），缺省返回全部
  async getPhotos(page = 1, albumName) {
    const params = { page, pageSize: PAGE_SIZE }
    if (albumName !== undefined && albumName !== null) params.albumName = albumName
    return request('/api/album/photos', 'GET', params)
  },

  // 相册名分组列表（筛选 chips 数据源）
  async getAlbumNames() {
    return request('/api/album/names', 'GET')
  },

  // 删除相册名分组：purge=true 连分组内照片一起删除，false 仅移出分组
  async deleteAlbumName(name, purge = false) {
    return request('/api/album/name/delete', 'POST', { name, purge })
  },

  // U-13：他人主页公开相册
  async getUserPhotos(userId, page = 1) {
    return request(`/api/album/user/${userId}`, 'GET', { page, pageSize: PAGE_SIZE })
  },

  // 前端直传 COS：先拿到真实访问 URL，再交给后端登记入库（只存 URL，不占服务器带宽）
  async uploadPhoto(file, description = '', privacy = 'public', password = '', price = 0, albumName = '') {
    const result = await uploadFile(file, 'image')
    const url = result?.data?.url
    if (!url) {
      throw new Error('上传失败，未获取到文件地址')
    }
    return request('/api/album/upload', 'POST', {
      url,
      description,
      privacy,
      password,
      price: String(price),
      albumName: String(albumName || '').trim()
    })
  },

  async deletePhoto(id) {
    return request('/api/album/delete', 'POST', { id })
  },

  async likePhoto(id) {
    return request('/api/album/like', 'POST', { id })
  }
}
