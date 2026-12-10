import type { DriveFile } from '@/types/api'

export type FileCategory = 'pdf' | 'word' | 'sheet' | 'slides' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'text' | 'other'

const CODE_EXTENSIONS = ['js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'php', 'rb', 'sh', 'html', 'css', 'json', 'xml', 'yml', 'yaml', 'sql']

export function fileCategory(file: Pick<DriveFile, 'name' | 'mimeType'>): FileCategory {
  const mime = file.mimeType.toLowerCase()
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (mime === 'application/pdf' || extension === 'pdf') return 'pdf'
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'raw', 'bmp', 'svg', 'heic'].includes(extension)) return 'image'
  if (mime.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(extension)) return 'video'
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(extension)) return 'audio'
  if (mime.includes('presentation') || mime.includes('powerpoint') || ['ppt', 'pptx', 'odp', 'key'].includes(extension)) return 'slides'
  if (mime.includes('sheet') || mime.includes('excel') || mime.includes('csv') || ['xls', 'xlsx', 'ods', 'csv'].includes(extension)) return 'sheet'
  if (mime.includes('word') || mime.includes('opendocument.text') || ['doc', 'docx', 'odt', 'rtf'].includes(extension)) return 'word'
  if (mime.includes('zip') || mime.includes('compressed') || mime.includes('tar') || ['zip', 'rar', '7z', 'tar', 'gz'].includes(extension)) return 'archive'
  if (CODE_EXTENSIONS.includes(extension)) return 'code'
  if (mime.startsWith('text/') || ['txt', 'md', 'log'].includes(extension)) return 'text'
  return 'other'
}
