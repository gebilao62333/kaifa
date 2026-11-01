import { api } from '../common/config'
import { goLogin } from '../common/route'
import { validateParams, request } from '../common/common'
import { STORAGE_KEYS } from '../common/constants'
import { isApp } from '../common/platform'
import { resolveMediaUrl } from '../utils/mediaUrl'

// 后端正返回相对路径（/uploads/xxx）时，App 端需补成绝对域名，否则图片/视频无法加载
const normalizeUploadResult = (result) => {
  if (result && result.data && typeof result.data.url === 'string') {
    result.data.url = resolveMediaUrl(result.data.url)
  }
  return result
}

const DEFAULT_TIMEOUT = 60000
const API_ORIGIN = import.meta.env.VITE_API_ORIGIN || ''
const withOrigin = (path) => (API_ORIGIN ? API_ORIGIN.replace(/\/$/, '') + (path.startsWith('/') ? path : '/' + path) : path)

// App 端（uni.chooseImage/chooseVideo 的临时文件）通常只有 path，没有 name；
// 因此扩展名统一从 name → path 回落，保证 COS 直传 Content-Type 与中转校验可用。
const getExt = (file) => {
  const name = file?.name || file?.path || file?.tempFilePath || ''
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.substring(idx).toLowerCase() : ''
}

// 客户端上传校验规则：与后端 multer/业务限制保持一致，提前拦截明显不合法的文件，
// 避免浪费用户流量与带宽。type 为 image/audio/video（audio 含录音 blob）。
const MB = 1024 * 1024
const FILE_RULES = {
  image: {
    label: '图片',
    maxSize: 10 * MB,
    extensions: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'],
    mimePrefix: 'image/'
  },
  video: {
    label: '视频',
    maxSize: 100 * MB,
    extensions: ['.mp4', '.mov', '.m4v', '.webm', '.avi', '.mkv'],
    mimePrefix: 'video/'
  },
  audio: {
    label: '音频',
    maxSize: 10 * MB,
    extensions: ['.mp3', '.wav', '.aac', '.m4a', '.ogg', '.webm'],
    mimePrefix: 'audio/'
  }
}

export const validateFile = (file, type = 'image') => {
  const rule = FILE_RULES[type] || FILE_RULES.image

  if (!file || typeof file.size !== 'number') {
    throw new Error('文件无效，请重新选择')
  }
  if (file.size === 0) {
    throw new Error('文件内容为空，请重新选择')
  }
  if (file.size > rule.maxSize) {
    const current = (file.size / MB).toFixed(1)
    throw new Error(`${rule.label}大小不能超过 ${Math.round(rule.maxSize / MB)}MB，当前 ${current}MB`)
  }

  // 录音场景（MediaRecorder 生成的 webm）可能没有扩展名，扩展名与 MIME 满足其一即可
  const ext = getExt(file)
  const mime = (file.type || '').toLowerCase()
  const extOk = rule.extensions.includes(ext)
  const mimeOk = mime.startsWith(rule.mimePrefix)
  if (!extOk && !mimeOk) {
    throw new Error(`${rule.label}格式不支持，仅支持 ${rule.extensions.join(' / ')}`)
  }
  return true
}

const getToken = async (type, ext) => {
  const res = await request(
    api + '/upload/token?type=' + encodeURIComponent(type) + '&ext=' + encodeURIComponent(ext),
    'GET', {}, {}, DEFAULT_TIMEOUT, { requireLogin: true }
  )
  if (!res || (res.code !== 200 && res.code !== 0) || !res.data) {
    throw new Error((res && res.message) || '获取上传凭证失败')
  }
  // COS 未配置时后端返回 enabled:false（200），此时跳过直传直接回退，不再抛错刷控制台
  if (res.data.enabled === false) return null
  return res.data
}

// 使用预签名 URL 直传 COS（绕过后端中转，节省服务器带宽）
const directUploadToCos = (uploadInfo, file, onProgress) => {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.timeout = DEFAULT_TIMEOUT

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(uploadInfo.accessUrl)
      } else {
        reject(new Error(`直传COS失败 (${xhr.status})`))
      }
    }

    xhr.onerror = () => reject(new Error('网络连接失败'))
    xhr.ontimeout = () => reject(new Error('上传超时，请检查网络'))

    xhr.open('PUT', uploadInfo.url)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.send(file)
  })
}

// 直传完成后把访问 URL 回传给后端登记（只存 URL 索引）
const registerUpload = async (url, type) => {
  await request(api + '/upload/register', 'POST', { url, type }, {}, DEFAULT_TIMEOUT, { requireLogin: true })
}

// 兜底：仍走原后端中转接口（COS 未配置或直传失败时）
const BACKEND_FIELD_MAP = {
  image: 'image',
  audio: 'audio',
  video: 'video'
}

const uploadViaAppBackend = (file, type, onProgress) => {
  const fieldName = BACKEND_FIELD_MAP[type] || 'image'
  const endpoint = type === 'audio' ? '/api/upload/audio' : type === 'video' ? '/api/upload/video' : '/api/upload/image'
  const token = (() => {
    try {
      return uni.getStorageSync(STORAGE_KEYS.TOKEN) || localStorage.getItem(STORAGE_KEYS.TOKEN) || ''
    } catch (e) { return '' }
  })()
  const filePath = file.path || file.tempFilePath || file
  return new Promise((resolve, reject) => {
    const task = uni.uploadFile({
      url: withOrigin(endpoint),
      filePath,
      name: fieldName,
      formData: type ? { type } : {},
      header: token ? { Authorization: 'Bearer ' + token } : {},
      success: (res) => {
        const statusCode = Number(res.statusCode || 200)
        if (statusCode === 401) {
          try { uni.removeStorageSync(STORAGE_KEYS.TOKEN) } catch (e) { /* 忽略 */ }
          try { localStorage.removeItem(STORAGE_KEYS.TOKEN) } catch (e) { /* 忽略 */ }
          goLogin()
          reject(new Error('登录已过期，请重新登录'))
          return
        }
        let data = res.data
        if (typeof data === 'string') {
          try { data = JSON.parse(data) } catch (e) { reject(new Error('解析响应失败')); return }
        }
        if (!data || typeof data !== 'object') { reject(new Error('解析响应失败')); return }
        if (data.code === 200 || data.code === 0) resolve(normalizeUploadResult(data))
        else reject(new Error(data.message || '上传失败'))
      },
      fail: (err) => reject(new Error((err && err.errMsg) || '网络连接失败'))
    })
    if (task && typeof task.onProgressUpdate === 'function' && onProgress) {
      task.onProgressUpdate((e) => onProgress(e.progress))
    }
  })
}

// App 端只能走 uni.uploadFile（WebView 拿不到可 PUT 的 File 对象）；
// H5 端保留 XHR + FormData。用运行时 isApp 判断而不是条件编译，
// 这样单元测试可以直接覆盖两条分支。
const uploadViaBackend = (file, type, onProgress) => {
  if (isApp) return uploadViaAppBackend(file, type, onProgress)
  // 后端 multer 按 image/audio/video 区分字段名，字段名必须与路由一致
  const fieldName = BACKEND_FIELD_MAP[type] || 'image'
  const formData = new FormData()
  formData.append(fieldName, file)
  if (type) formData.append('type', type)

  const token = localStorage.getItem(STORAGE_KEYS.TOKEN)
  const headers = {}
  if (token) headers['Authorization'] = `Bearer ${token}`

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.timeout = DEFAULT_TIMEOUT

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status === 200) {
        try {
          const result = JSON.parse(xhr.responseText)
          if (result.code === 200) {
            resolve(normalizeUploadResult(result))
          } else {
            reject(new Error(result.message || '上传失败'))
          }
        } catch (e) {
          reject(new Error('解析响应失败'))
        }
      } else if (xhr.status === 401) {
        localStorage.removeItem(STORAGE_KEYS.TOKEN)
        goLogin()
        reject(new Error('登录已过期，请重新登录'))
      } else {
        reject(new Error(`上传失败 (${xhr.status})`))
      }
    }

    xhr.onerror = () => reject(new Error('网络连接失败'))
    xhr.ontimeout = () => reject(new Error('上传超时，请检查网络'))

    // 后端仅提供 image/audio/video 三个中转端点，其余类型统一按 image 处理
    const uploadEndpoint = type === 'audio' ? '/api/upload/audio' :
                           type === 'video' ? '/api/upload/video' : '/api/upload/image'
    const fullEndpoint = withOrigin(uploadEndpoint)

    xhr.open('POST', fullEndpoint)
    // 强制 UTF-8 解码响应，防止后端返回缺少 charset 导致中文乱码
    xhr.overrideMimeType('application/json; charset=utf-8')
    Object.keys(headers).forEach(key => xhr.setRequestHeader(key, headers[key]))
    xhr.send(formData)
  })
}

export const uploadFile = async (file, type = 'image', onProgress = null) => {
  validateParams({ file }, {
    file: { required: true, label: '文件', type: 'object' }
  })

  // 上传前做大小与类型校验，不符合规则时抛出明确错误
  validateFile(file, type)

  // H5 优先前端直传 COS；App 没有可 PUT 的 File（只有临时路径），
  // 直传必然失败还会多打一次 /upload/token，因此直接走后端中转。
  if (!isApp) {
    try {
      const uploadInfo = await getToken(type, getExt(file))
      if (!uploadInfo) {
        // COS 未配置，直接回退后端中转，不抛错不刷控制台
        return await uploadViaBackend(file, type, onProgress)
      }
      const accessUrl = await directUploadToCos(uploadInfo, file, onProgress)
      await registerUpload(accessUrl, type)
      return {
        code: 200,
        data: { url: accessUrl, key: uploadInfo.key, filename: uploadInfo.filename },
        message: '上传成功'
      }
    } catch (err) {
      // 仅真实直传失败（网络/CORS）时打印诊断信息；COS 未配置已在前面静默回退
      console.warn('[上传] 直传COS失败，回退后端中转:', err.message)
    }
  }
  return await uploadViaBackend(file, type, onProgress)
}

export const uploadImage = (file, onProgress) => {
  return uploadFile(file, 'image', onProgress)
}

export const uploadAudio = (file, onProgress) => {
  return uploadFile(file, 'audio', onProgress)
}

export const uploadVideo = (file, onProgress) => {
  return uploadFile(file, 'video', onProgress)
}

const uploadService = {
  uploadFile,
  uploadImage,
  uploadAudio,
  uploadVideo
}

export default uploadService
