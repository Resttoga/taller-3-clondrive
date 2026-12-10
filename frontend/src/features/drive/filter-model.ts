import { fileCategory } from '@/features/drive/file-category'
import type { ExplorerItem } from '@/features/drive/explorer-types'

export type TypeFilter = 'all' | 'folder' | 'document' | 'sheet' | 'slides' | 'pdf' | 'image' | 'video' | 'audio' | 'archive' | 'other'
export type PeopleFilter = 'all' | 'owned' | 'shared'
export type ModifiedFilter = 'all' | '7' | '30'

export interface FilterState {
  typeFilter: TypeFilter
  peopleFilter: PeopleFilter
  modifiedFilter: ModifiedFilter
  setTypeFilter: (value: TypeFilter) => void
  setPeopleFilter: (value: PeopleFilter) => void
  setModifiedFilter: (value: ModifiedFilter) => void
}

export function matchesFilters(item: ExplorerItem, { typeFilter, peopleFilter, modifiedFilter }: Pick<FilterState, 'typeFilter' | 'peopleFilter' | 'modifiedFilter'>) {
  if (typeFilter !== 'all' && itemType(item) !== typeFilter) return false
  if (peopleFilter === 'owned' && item.access !== 'OWNER') return false
  if (peopleFilter === 'shared' && item.access === 'OWNER' && !item.ownerUsername) return false
  if (modifiedFilter !== 'all') {
    const value = item.kind === 'folder' ? item.folder.updatedAt : item.file.updatedAt
    const timestamp = new Date(value).getTime()
    if (!Number.isFinite(timestamp) || Date.now() - timestamp > Number(modifiedFilter) * 24 * 60 * 60 * 1000) return false
  }
  return true
}

function itemType(item: ExplorerItem): Exclude<TypeFilter, 'all'> {
  if (item.kind === 'folder') return 'folder'
  const category = fileCategory(item.file)
  if (category === 'word' || category === 'text') return 'document'
  if (category === 'code' || category === 'other') return 'other'
  return category
}
