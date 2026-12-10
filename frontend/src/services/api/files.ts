import { apiClient, baseURL } from '@/services/api/client'
import type { DriveFile, PreviewLink, UploadConflict } from '@/types/api'

export interface UploadOptions {
  folderId?: string
  /** Obligatorio si ya existe un archivo con el mismo nombre en la carpeta. */
  conflict?: UploadConflict
  signal?: AbortSignal
  onProgress?: (transferredBytes: number, totalBytes?: number) => void
}

export const filesApi = {
  async upload(file: File, options: UploadOptions = {}) {
    const form = new FormData()
    form.append('file', file)
    if (options.folderId) form.append('folderId', options.folderId)
    if (options.conflict) form.append('conflict', options.conflict)
    const { data } = await apiClient.post<DriveFile>('/files', form, {
      signal: options.signal,
      // Archivos grandes pueden tardar más que el timeout global de 30 s.
      timeout: 0,
      onUploadProgress: (event) => options.onProgress?.(event.loaded, event.total),
    })
    return data
  },
  /** De estos nombres, los que ya existen en la carpeta (para preguntar antes de subir). */
  async conflicts(names: string[], folderId?: string, signal?: AbortSignal) {
    const { data } = await apiClient.post<{ conflicts: string[] }>('/files/conflicts', { names, folderId }, { signal })
    return data.conflicts
  },
  async details(id: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<DriveFile & { access: 'OWNER' | 'EDIT' | 'READ' }>(`/files/${id}`, { signal })
    return data
  },
  async download(id: string, signal?: AbortSignal) {
    return apiClient.get<Blob>(`/files/${id}/download`, { responseType: 'blob', signal })
  },
  /** URL temporal (15 min) para mostrar el archivo en <video>, <audio> o <iframe>. */
  async previewUrl(id: string, signal?: AbortSignal) {
    return `${baseURL}${await filesApi.previewPath(id, signal)}`
  },
  /** Misma URL temporal, pero relativa (/files/:id/stream?token=…). */
  async previewPath(id: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<PreviewLink>(`/files/${id}/preview`, { signal })
    return data.url
  },
  async rename(id: string, name: string, signal?: AbortSignal) {
    const { data } = await apiClient.patch<DriveFile>(`/files/${id}`, { name }, { signal })
    return data
  },
  async remove(id: string, signal?: AbortSignal) { await apiClient.delete(`/files/${id}`, { signal }) },
  async cancel(id: string, signal?: AbortSignal) {
    const { data } = await apiClient.post<DriveFile>(`/files/${id}/cancel`, undefined, { signal })
    return data
  },
}
