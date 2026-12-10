import { Check, Download, Eye, Folder, FolderOpen, Grid2X2, List, Pencil, RefreshCw, Share2, Trash2, UserPlus, X } from 'lucide-react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { type DragEvent, type KeyboardEvent, type MouseEvent, useMemo, useState } from 'react'
import { queryKeys } from '@/app/query-keys'
import { Button } from '@/components/ui/button'
import { DeleteDialog } from '@/features/drive/delete-dialog'
import { FileTypeIcon } from '@/features/drive/file-type-icon'
import { formatBytes, formatDate, statusLabels } from '@/features/drive/drive-utils'
import { useDriveOperations } from '@/features/drive/drive-operations'
import { DEFAULT_SORT, nextSort, sortItems, type SortKey, type SortState } from '@/features/drive/explorer-sort'
import type { ExplorerItem } from '@/features/drive/explorer-types'
import { FilePreviewDialog } from '@/features/drive/file-preview-dialog'
import { FileThumbnail } from '@/features/drive/file-thumbnail'
import { FilterBar } from '@/features/drive/filter-bar'
import { matchesFilters, type FilterState, type ModifiedFilter, type PeopleFilter, type TypeFilter } from '@/features/drive/filter-model'
import { ItemActionsMenu, type ItemAction } from '@/features/drive/item-actions-menu'
import { NameDialog } from '@/features/drive/name-dialog'
import type { OperationNotice } from '@/features/drive/operation-feedback'
import { ShareDialog } from '@/features/drive/share-dialog'
import { SortHeader } from '@/features/drive/sort-header'
import { useExplorerSelection } from '@/features/drive/use-explorer-selection'
import { DROP_FOLDER_ID, DROP_FOLDER_NAME, DROP_SURFACE } from '@/features/uploads/upload-drop-zone'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api/errors'
import { filesApi } from '@/services/api/files'
import type { AccessLevel, FileProcessingStatus } from '@/types/api'

type ViewMode = 'grid' | 'list'
const VIEW_KEY = 'clon-drive.explorer-view'

function initialView(): ViewMode {
  return window.localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'list'
}

interface DriveExplorerProps {
  items: ExplorerItem[]
  isFetching: boolean
  onRefresh: () => void
  onOpenFolder: (id: string) => void
  onNotice: (notice: OperationNotice) => void
  sharedView?: boolean
  /** Carpeta sobre la que se están arrastrando archivos (resaltada). */
  dropTargetId?: string | null
}

export function DriveExplorer({ items, isFetching, onRefresh, onOpenFolder, onNotice, sharedView = false, dropTargetId = null }: DriveExplorerProps) {
  const [view, setViewState] = useState<ViewMode>(initialView)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>('all')
  const [modifiedFilter, setModifiedFilter] = useState<ModifiedFilter>('all')
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT)
  const [renameTarget, setRenameTarget] = useState<ExplorerItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ExplorerItem | null>(null)
  const [shareTarget, setShareTarget] = useState<ExplorerItem | null>(null)
  const [previewTarget, setPreviewTarget] = useState<Extract<ExplorerItem, { kind: 'file' }> | null>(null)
  const filteredItems = useMemo(
    () => sortItems(items.filter((item) => matchesFilters(item, { typeFilter, peopleFilter, modifiedFilter })), sort),
    [items, typeFilter, peopleFilter, modifiedFilter, sort],
  )
  const { selected, select, clear } = useExplorerSelection(filteredItems.map((item) => item.id))
  const operations = useDriveOperations()
  const selectedItem = selected.size === 1 ? filteredItems.find((item) => selected.has(item.id)) : undefined

  function setView(next: ViewMode) {
    setViewState(next)
    window.localStorage.setItem(VIEW_KEY, next)
  }

  function selectItem(item: ExplorerItem, event: MouseEvent | KeyboardEvent) {
    select(item.id, { ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey })
  }

  function handleKey(event: KeyboardEvent, item: ExplorerItem) {
    if (event.key === 'Enter' && item.kind === 'folder') {
      event.preventDefault()
      onOpenFolder(item.id)
    } else if (event.key === 'Enter' && item.kind === 'file' && item.file.status === 'READY') {
      event.preventDefault()
      setPreviewTarget(item)
    } else if (event.key === ' ') {
      event.preventDefault()
      selectItem(item, event)
    }
  }

  function handleAction(action: ItemAction, item: ExplorerItem) {
    if (action === 'open' && item.kind === 'folder') onOpenFolder(item.id)
    if (action === 'rename') { operations.renameItem.reset(); setRenameTarget(item) }
    if (action === 'delete') { operations.removeItem.reset(); setDeleteTarget(item) }
    if (action === 'share') setShareTarget(item)
    if (action === 'preview' && item.kind === 'file') setPreviewTarget(item)
    if (action === 'download' && item.kind === 'file') {
      operations.downloadFile.mutateAsync(item)
        .then((filename) => onNotice({ kind: 'success', message: `Descarga iniciada: ${filename}` }))
        .catch((error: unknown) => onNotice({ kind: 'error', message: error instanceof ApiError ? error.message : 'No fue posible descargar el archivo.' }))
    }
  }

  async function rename(name: string) {
    if (!renameTarget) return
    if (name === itemName(renameTarget)) { setRenameTarget(null); return }
    try {
      await operations.renameItem.mutateAsync({ item: renameTarget, name })
      setRenameTarget(null)
      clear()
      onNotice({ kind: 'success', message: 'Nombre actualizado correctamente.' })
    } catch { /* el diálogo presenta el error */ }
  }

  async function remove() {
    if (!deleteTarget) return
    try {
      await operations.removeItem.mutateAsync(deleteTarget)
      const kind = deleteTarget.kind
      setDeleteTarget(null)
      clear()
      onNotice({ kind: 'success', message: `${kind === 'folder' ? 'Carpeta' : 'Archivo'} eliminado correctamente.` })
    } catch { /* el diálogo presenta el error */ }
  }

  const viewProps: ViewProps = { items: filteredItems, selected, onSelect: selectItem, onKeyDown: handleKey, onOpenFolder, onAction: handleAction, sharedView, dropTargetId, sort, onSort: (key) => setSort((current) => nextSort(current, key)) }
  const filters = {
    typeFilter,
    peopleFilter,
    modifiedFilter,
    setTypeFilter: (value: TypeFilter) => { clear(); setTypeFilter(value) },
    setPeopleFilter: (value: PeopleFilter) => { clear(); setPeopleFilter(value) },
    setModifiedFilter: (value: ModifiedFilter) => { clear(); setModifiedFilter(value) },
  }
  return <div className="flex flex-1 flex-col">
    <ExplorerToolbar view={view} setView={setView} selected={selected} selectedItem={selectedItem} clear={clear} isFetching={isFetching} onRefresh={onRefresh} onAction={handleAction} filters={filters} />
    {filteredItems.length === 0
      ? <div className="grid min-h-40 place-items-center text-center"><div><p className="font-medium">No hay elementos que coincidan</p><p className="mt-1 text-sm text-muted-foreground">Prueba con otros filtros.</p></div></div>
      : <div className={cn(DROP_SURFACE, 'flex-1')}>{view === 'grid' ? <GridView {...viewProps} /> : <ListView {...viewProps} />}</div>}
    {renameTarget && <NameDialog title="Cambiar nombre" description={`Edita el nombre del ${renameTarget.kind === 'folder' ? 'directorio' : 'archivo'}.`} initialName={itemName(renameTarget)} submitLabel="Guardar" pending={operations.renameItem.isPending} serverError={operations.renameItem.error instanceof ApiError ? operations.renameItem.error.message : null} onClose={() => setRenameTarget(null)} onValueChange={() => operations.renameItem.reset()} onSubmit={rename} />}
    {deleteTarget && <DeleteDialog item={deleteTarget} pending={operations.removeItem.isPending} error={operations.removeItem.error instanceof ApiError ? operations.removeItem.error.message : null} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} />}
    {previewTarget && <FilePreviewDialog file={previewTarget.file} onClose={() => setPreviewTarget(null)} onDownload={() => handleAction('download', previewTarget)} />}
    {shareTarget && <ShareDialog item={shareTarget} onClose={() => setShareTarget(null)} onNotice={onNotice} />}
  </div>
}

function ExplorerToolbar({ view, setView, selected, selectedItem, clear, isFetching, onRefresh, onAction, filters }: { view: ViewMode; setView: (view: ViewMode) => void; selected: Set<string>; selectedItem?: ExplorerItem; clear: () => void; isFetching: boolean; onRefresh: () => void; onAction: (action: ItemAction, item: ExplorerItem) => void; filters: FilterState }) {
  if (selected.size > 0) {
    const canEdit = selectedItem && selectedItem.access !== 'READ'
    const canShare = selectedItem && selectedItem.access === 'OWNER'
    const canDownload = selectedItem?.kind === 'file' && selectedItem.file.status === 'READY'
    return <div className="mb-4">
      <div className="flex min-h-11 items-center gap-1 rounded-full bg-secondary px-2 text-sm" aria-live="polite">
        <Button variant="ghost" size="icon" className="size-9 rounded-full" onClick={clear} aria-label="Limpiar selección"><X className="size-[18px]" /></Button>
        <span className="mr-2 font-medium">{selected.size} seleccionado{selected.size === 1 ? '' : 's'}</span>
        {selectedItem?.kind === 'folder' && <ToolbarAction label="Abrir carpeta" icon={FolderOpen} onClick={() => onAction('open', selectedItem)} />}
        {canDownload && <ToolbarAction label="Vista previa" icon={Eye} onClick={() => onAction('preview', selectedItem)} />}
        {canDownload && <ToolbarAction label="Descargar" icon={Download} onClick={() => onAction('download', selectedItem)} />}
        {canShare && <ToolbarAction label="Compartir" icon={UserPlus} onClick={() => onAction('share', selectedItem)} />}
        {canEdit && <ToolbarAction label="Cambiar nombre" icon={Pencil} onClick={() => onAction('rename', selectedItem)} />}
        {canEdit && <ToolbarAction label="Eliminar" icon={Trash2} onClick={() => onAction('delete', selectedItem)} />}
      </div>
    </div>
  }

  return <div className="mb-4">
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
      <FilterBar filters={filters} />
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="rounded-full" onClick={onRefresh} disabled={isFetching} aria-label="Actualizar contenido"><RefreshCw className={cn('size-[18px]', isFetching && 'animate-spin')} /></Button>
        <div className="flex h-9 overflow-hidden rounded-full border border-[#747775] dark:border-border">
          <ViewButton active={view === 'list'} label="Vista de lista" onClick={() => setView('list')} icon={List} />
          <ViewButton active={view === 'grid'} label="Vista de cuadrícula" onClick={() => setView('grid')} icon={Grid2X2} last />
        </div>
      </div>
    </div>
  </div>
}

function ViewButton({ active, label, onClick, icon: Icon, last = false }: { active: boolean; label: string; onClick: () => void; icon: typeof List; last?: boolean }) {
  return <button className={cn('grid w-14 place-items-center transition-colors', !last && 'border-r border-[#747775] dark:border-border', active && 'bg-accent text-accent-foreground')} onClick={onClick} aria-label={label} aria-pressed={active}>{active ? <span className="flex items-center"><Check className="size-4" /><Icon className="size-4" /></span> : <Icon className="size-4" />}</button>
}

function ToolbarAction({ label, icon: Icon, onClick }: { label: string; icon: typeof Download; onClick: () => void }) {
  return <Button variant="ghost" size="icon" className="size-9 rounded-full" onClick={onClick} aria-label={label} title={label}><Icon className="size-[18px]" /></Button>
}

interface ViewProps {
  items: ExplorerItem[]
  selected: Set<string>
  onSelect: (item: ExplorerItem, event: MouseEvent | KeyboardEvent) => void
  onKeyDown: (event: KeyboardEvent, item: ExplorerItem) => void
  onOpenFolder: (id: string) => void
  onAction: (action: ItemAction, item: ExplorerItem) => void
  sharedView: boolean
  dropTargetId: string | null
  sort: SortState
  onSort: (key: SortKey) => void
}

// Un archivo que todavía se está procesando se muestra con transparencia
// hasta que queda listo; no lleva etiqueta de estado.
function isProcessing(item: ExplorerItem) {
  return item.kind === 'file' && (item.file.status === 'PENDING' || item.file.status === 'PROCESSING')
}

function GridView(props: ViewProps) {
  const folders = props.items.filter((item): item is Extract<ExplorerItem, { kind: 'folder' }> => item.kind === 'folder')
  const files = props.items.filter((item): item is Extract<ExplorerItem, { kind: 'file' }> => item.kind === 'file')
  return <div>
    <div className="mb-3 flex flex-wrap items-center gap-1 text-[#444746] dark:text-muted-foreground">
      <SortHeader label="Nombre" sortKey="name" sort={props.sort} onSort={props.onSort} />
      <SortHeader label="Fecha de modificación" sortKey="modified" sort={props.sort} onSort={props.onSort} />
    </div>
    <div className="space-y-8" role="listbox" aria-label="Contenido del directorio" aria-multiselectable="true">
      {folders.length > 0 && <section aria-label="Carpetas"><div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">{folders.map((item) => <FolderTile key={item.id} item={item} {...props} />)}</div></section>}
      {files.length > 0 && <section aria-label="Archivos"><div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))]">{files.map((item) => <FileCard key={item.id} item={item} {...props} />)}</div></section>}
    </div>
  </div>
}

function FolderTile({ item, selected, onSelect, onKeyDown, onOpenFolder, onAction, dropTargetId }: ViewProps & { item: Extract<ExplorerItem, { kind: 'folder' }> }) {
  const active = selected.has(item.id) || dropTargetId === item.id
  return <div {...dropProps(item)} role="option" aria-selected={active} tabIndex={0} onClick={(event) => onSelect(item, event)} onDoubleClick={() => onOpenFolder(item.id)} onKeyDown={(event) => onKeyDown(event, item)} className={cn('flex h-12 cursor-default select-none items-center gap-3 rounded-xl border border-transparent bg-secondary px-3 outline-none transition-colors hover:bg-[var(--drive-hover)] focus-visible:ring-2 focus-visible:ring-ring', active && 'border-primary bg-accent text-accent-foreground hover:bg-accent')}>
    <Folder className="size-5 shrink-0 fill-current  " /><span className="min-w-0 flex-1 truncate text-sm font-medium" title={item.folder.name}>{item.folder.name}</span>{item.ownerUsername && <Share2 className="size-4 shrink-0 text-muted-foreground" aria-label="Compartido" />}<ItemActionsMenu item={item} onAction={onAction} />
  </div>
}

function FileCard({ item, selected, onSelect, onKeyDown, onAction }: ViewProps & { item: Extract<ExplorerItem, { kind: 'file' }> }) {
  const active = selected.has(item.id)
  const queryClient = useQueryClient()
  return <div {...dragOutProps(item, queryClient)} role="option" aria-selected={active} aria-busy={isProcessing(item) || undefined} tabIndex={0} onClick={(event) => onSelect(item, event)} onDoubleClick={() => item.file.status === 'READY' && onAction('preview', item)} onKeyDown={(event) => onKeyDown(event, item)} className={cn('flex aspect-[4/5] min-h-56 cursor-default select-none flex-col overflow-hidden rounded-xl border border-transparent bg-secondary p-2 outline-none transition-[background-color,opacity] hover:bg-[var(--drive-hover)] focus-visible:ring-2 focus-visible:ring-ring', active && 'border-primary bg-accent hover:bg-accent', isProcessing(item) && 'opacity-40')}>
    <div className="flex h-10 items-center gap-2 px-1"><FileTypeIcon file={item.file} className="size-[18px] shrink-0" /><span className="min-w-0 flex-1 truncate text-sm font-medium" title={item.file.name}>{item.file.name}</span>{item.ownerUsername && <Share2 className="size-4 shrink-0 text-muted-foreground" aria-label="Compartido" />}<ItemActionsMenu item={item} onAction={onAction} /></div>
    <div className="min-h-0 flex-1"><FileThumbnail file={item.file} /></div>
    {item.file.status === 'FAILED' && <div className="px-1 pt-2"><FileStatus status={item.file.status} /></div>}
  </div>
}

// Vista de lista al estilo Google Drive: una sola tabla con las carpetas
// primero y los archivos debajo. Las columnas Nombre y Fecha de modificación
// son clicables para ordenar de forma ascendente o descendente.
function ListView({ items, selected, onSelect, onKeyDown, onOpenFolder, onAction, sharedView, dropTargetId, sort, onSort }: ViewProps) {
  const queryClient = useQueryClient()
  const columns = 'grid-cols-[minmax(0,2fr)_minmax(130px,0.8fr)_minmax(130px,0.8fr)_90px_48px] max-md:grid-cols-[minmax(0,1fr)_48px]'
  return <div>
    <div className={cn('grid min-h-12 items-center gap-4 border-b px-3 text-sm font-medium text-[#444746] dark:text-muted-foreground', columns)}>
      <SortHeader label="Nombre" sortKey="name" sort={sort} onSort={onSort} />
      <span className="max-md:hidden">{sharedView ? 'Compartido por' : 'Propietario'}</span>
      <div className="max-md:hidden"><SortHeader label="Fecha de modificación" sortKey="modified" sort={sort} onSort={onSort} /></div>
      <span className="max-md:hidden">Tamaño</span>
      <span />
    </div>
    <div role="listbox" aria-label="Contenido del directorio" aria-multiselectable="true">
      {items.map((item) => {
        const active = selected.has(item.id) || dropTargetId === item.id
        const owner = item.ownerUsername ?? (item.access === 'OWNER' ? 'yo' : '—')
        const date = item.kind === 'folder' ? item.folder.updatedAt : item.file.updatedAt
        return <div key={`${item.kind}-${item.id}`} {...dropProps(item)} {...dragOutProps(item, queryClient)} role="option" aria-selected={active} aria-busy={isProcessing(item) || undefined} tabIndex={0} onClick={(event) => onSelect(item, event)} onDoubleClick={() => item.kind === 'folder' ? onOpenFolder(item.id) : item.file.status === 'READY' && onAction('preview', item)} onKeyDown={(event) => onKeyDown(event, item)} className={cn('grid min-h-12 cursor-default select-none items-center gap-4 border-b px-3 text-sm outline-none transition-[background-color,opacity] hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', columns, active && 'bg-accent hover:bg-accent', isProcessing(item) && 'opacity-40')}>
          <div className="flex min-w-0 items-center gap-3">{item.kind === 'folder' ? <Folder className="size-[18px] shrink-0 fill-current" /> : <FileTypeIcon file={item.file} className="size-[18px] shrink-0" />}<span className="truncate font-medium" title={itemName(item)}>{itemName(item)}</span>{item.ownerUsername && <Share2 className="size-4 shrink-0 text-muted-foreground" />}{item.kind === 'file' && item.file.status === 'FAILED' && <FileStatus status={item.file.status} />}</div>
          <span className="flex min-w-0 items-center gap-2 text-muted-foreground max-md:hidden"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#7e57c2] text-[11px] font-medium uppercase text-white">{owner.charAt(0)}</span><span className="truncate">{owner}</span></span>
          <span className="text-muted-foreground max-md:hidden">{formatDate(date)}</span>
          <span className="text-muted-foreground max-md:hidden">{item.kind === 'file' ? formatBytes(item.file.size) : '—'}</span>
          <div className="justify-self-end"><ItemActionsMenu item={item} onAction={onAction} /></div>
        </div>
      })}
    </div>
  </div>
}

// Solo las carpetas propias aceptan archivos arrastrados (ver UploadDropZone).
function dropProps(item: ExplorerItem) {
  return item.kind === 'folder' && item.access === 'OWNER' && !item.ownerUsername ? { [DROP_FOLDER_ID]: item.id, [DROP_FOLDER_NAME]: item.folder.name } : {}
}

// Arrastrar un archivo fuera del navegador (por ejemplo al escritorio) lo
// descarga. Usa el formato "DownloadURL" de Chrome/Edge, que necesita una URL
// directa: se pide por adelantado la URL temporal de vista previa al pasar el
// mouse, porque al empezar a arrastrar ya no se puede esperar una respuesta.
// Chrome bloquea estas descargas si la URL es de otro origen, por eso se usa
// /api/… del mismo origen del frontend (Nginx y Vite lo reenvían al backend).
function dragOutProps(item: ExplorerItem, queryClient: QueryClient) {
  if (item.kind !== 'file' || item.file.status !== 'READY') return {}
  const key = [...queryKeys.files.detail(item.id), 'preview-path']
  const prefetch = () => void queryClient.prefetchQuery({ queryKey: key, queryFn: ({ signal }) => filesApi.previewPath(item.id, signal), staleTime: 10 * 60_000 })
  return {
    draggable: true,
    onPointerEnter: prefetch,
    onFocus: prefetch,
    onDragStart: (event: DragEvent<HTMLDivElement>) => {
      const path = queryClient.getQueryData<string>(key)
      if (!path) { event.preventDefault(); return }
      const url = `${window.location.origin}/api${path}`
      const name = item.file.name.replace(/:/g, '_')
      event.dataTransfer.effectAllowed = 'copy'
      event.dataTransfer.setData('DownloadURL', `${item.file.mimeType}:${name}:${url}`)
    },
  }
}

function itemName(item: ExplorerItem) { return item.kind === 'folder' ? item.folder.name : item.file.name }

export function AccessBadge({ access }: { access: AccessLevel }) {
  const label = access === 'OWNER' ? 'Propietario' : access === 'EDIT' ? 'Puede editar' : 'Solo lectura'
  return <span className="inline-flex whitespace-nowrap rounded-full bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">{label}</span>
}

export function FileStatus({ status }: { status: FileProcessingStatus }) {
  const tone = status === 'FAILED' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'
  return <span className={cn('inline-flex rounded-full px-2 py-1 text-[11px] font-medium', tone)}>{statusLabels[status]}</span>
}
