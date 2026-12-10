import { ArrowDown, ArrowUp } from 'lucide-react'
import { sortTitle, type SortKey, type SortState } from '@/features/drive/explorer-sort'
import { cn } from '@/lib/utils'

// Encabezado de columna clicable. La columna activa muestra la flecha dentro de
// un círculo celeste (↑ ascendente, ↓ descendente); las demás la muestran al pasar el mouse.
export function SortHeader({ label, sortKey, sort, onSort }: { label: string; sortKey: SortKey; sort: SortState; onSort: (key: SortKey) => void }) {
  const active = sort.key === sortKey
  const Arrow = active && sort.direction === 'desc' ? ArrowDown : ArrowUp
  return <button type="button" onClick={() => onSort(sortKey)} title={sortTitle(sort, sortKey)} aria-label={`${label}. ${sortTitle(sort, sortKey)}`} className="group -ml-2 flex h-9 w-fit max-w-full items-center gap-2 rounded-md px-2 text-left text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <span className="truncate">{label}</span>
    <span className={cn('grid size-6 shrink-0 place-items-center rounded-full transition-opacity', active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}><Arrow className="size-4" /></span>
  </button>
}
