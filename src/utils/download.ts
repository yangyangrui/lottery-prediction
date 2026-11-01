/**
 * 把文本下载到本机。
 * 文件头加 BOM，记事本按 UTF-8 打开中文不会乱码。
 */
export function downloadText(fileName: string, text: string) {
  const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}
