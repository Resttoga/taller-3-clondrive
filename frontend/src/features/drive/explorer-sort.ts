import type { ExplorerItem } from '@/features/drive/explorer-types'

export type SortKey = 'name' | 'modified'
export type SortDirection = 'asc' | 'desc'
export interface SortState { key: SortKey; direction: SortDirection }

// Al abrir una carpeta siempre se ordena por nombre, de la A a la Z.
export const DEFAULT_SORT: SortState = { key: 'name', direction: 'asc' }

// Como en Google Drive: la fecha parte con lo más reciente primero.
export function nextSort(current: SortState, key: SortKey): SortState {
  if (current.key === key) return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  return { key, direction: key === 'modified' ? 'desc' : 'asc' }
}

const itemName = (item: ExplorerItem) => item.kind === 'folder' ? item.folder.name : item.file.name
const itemTime = (item: ExplorerItem) => {
  const time = Date.parse(item.kind === 'folder' ? item.folder.updatedAt : item.file.updatedAt)
  return Number.isFinite(time) ? time : 0
}
const compareNames = (a: ExplorerItem, b: ExplorerItem) => itemName(a).localeCompare(itemName(b), 'es', { numeric: true, sensitivity: 'base' })

// Las carpetas siempre van primero; dentro de cada grupo se aplica el orden elegido.
export function sortItems(items: ExplorerItem[], sort: SortState): ExplorerItem[] {
  const factor = sort.direction === 'asc' ? 1 : -1
  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
    const byKey = sort.key === 'name' ? compareNames(a, b) : itemTime(a) - itemTime(b)
    return byKey !== 0 ? byKey * factor : compareNames(a, b)
  })
}

// Texto de ayuda: describe lo que ocurrirá al hacer clic.
export function sortTitle(sort: SortState, key: SortKey) {
  const active = sort.key === key
  if (key === 'name') return active && sort.direction === 'asc' ? 'Ordenar de la Z a la A' : 'Ordenar de la A a la Z'
  return active && sort.direction === 'desc' ? 'Ordenar de más antiguo a más reciente' : 'Ordenar de más reciente a más antiguo'
}
