// H5 端模板里的 <input type="file"> 会被 uni-app 编译成 uni-input 组件，
// 模板 ref 拿到的是组件实例而不是原生 DOM，直接调用 click() 会抛
// "fileInputRef.value?.click is not a function"。
// 这里在 H5 统一动态创建原生 input 触发选择，选完即移除。
export const openFilePicker = ({ accept = 'image/*', multiple = false, capture = '' } = {}, onChange) => {
  if (typeof document === 'undefined') return false
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.multiple = multiple
  if (capture) input.capture = capture
  input.style.display = 'none'
  input.addEventListener('change', (event) => {
    if (typeof onChange === 'function') onChange(event)
    input.remove()
  })
  document.body.appendChild(input)
  input.click()
  return true
}
