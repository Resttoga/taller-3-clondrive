import { Check, Folder, UserRound, Users, X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { CategoryIcon } from '@/features/drive/file-type-icon'
import type { FilterState, ModifiedFilter, PeopleFilter, TypeFilter } from '@/features/drive/filter-model'
import { cn } from '@/lib/utils'

interface Option<T extends string> { value: T; label: string; icon?: ReactNode }

const ICON = 'size-5'
const TYPE_OPTIONS: Array<Option<Exclude<TypeFilter, 'all'>>> = [
  { value: 'folder', label: 'Carpetas', icon: <Folder className={cn(ICON, 'fill-current text-[#5f6368] dark:text-muted-foreground')} /> },
  { value: 'document', label: 'Documentos', icon: <CategoryIcon category="word" className={ICON} /> },
  { value: 'sheet', label: 'Hojas de cálculo', icon: <CategoryIcon category="sheet" className={ICON} /> },
  { value: 'slides', label: 'Presentaciones', icon: <CategoryIcon category="slides" className={ICON} /> },
  { value: 'pdf', label: 'PDF', icon: <CategoryIcon category="pdf" className={ICON} /> },
  { value: 'image', label: 'Imágenes', icon: <CategoryIcon category="image" className={ICON} /> },
  { value: 'video', label: 'Videos', icon: <CategoryIcon category="video" className={ICON} /> },
  { value: 'audio', label: 'Audio', icon: <CategoryIcon category="audio" className={ICON} /> },
  { value: 'archive', label: 'Archivos comprimidos', icon: <CategoryIcon category="archive" className={ICON} /> },
  { value: 'other', label: 'Otros', icon: <CategoryIcon category="other" className={ICON} /> },
]
const PEOPLE_OPTIONS: Array<Option<Exclude<PeopleFilter, 'all'>>> = [
  { value: 'owned', label: 'Propios', icon: <UserRound className={cn(ICON, 'text-[#5f6368] dark:text-muted-foreground')} /> },
  { value: 'shared', label: 'Compartidos', icon: <Users className={cn(ICON, 'text-[#5f6368] dark:text-muted-foreground')} /> },
]
const MODIFIED_OPTIONS: Array<Option<Exclude<ModifiedFilter, 'all'>>> = [
  { value: '7', label: 'Últimos 7 días' },
  { value: '30', label: 'Últimos 30 días' },
]

export function FilterBar({ filters }: { filters: FilterState }) {
  return <div className="flex max-w-full flex-wrap gap-2" aria-label="Filtros del explorador">
    <FilterMenu label="Tipo" value={filters.typeFilter} options={TYPE_OPTIONS} onChange={filters.setTypeFilter} />
    <FilterMenu label="Personas" value={filters.peopleFilter} options={PEOPLE_OPTIONS} onChange={filters.setPeopleFilter} />
    <FilterMenu label="Modificado" value={filters.modifiedFilter} options={MODIFIED_OPTIONS} onChange={filters.setModifiedFilter} />
  </div>
}

// Botón con menú desplegable al estilo Google Drive. Con un filtro activo el
// botón muestra la opción elegida y una "x" para quitarlo.
function FilterMenu<T extends string>({ label, value, options, onChange }: { label: string; value: T | 'all'; options: Array<Option<T>>; onChange: (value: T | 'all') => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selected = options.find((option) => option.value === value)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', closeOutside)
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]')
    const initial = menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items?.[0]
    initial?.focus()
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); triggerRef.current?.focus(); return }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])
    const index = items.indexOf(document.activeElement as HTMLElement)
    const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length
    items[next]?.focus()
  }

  function choose(next: T) {
    setOpen(false)
    onChange(next)
    triggerRef.current?.focus()
  }

  return <div ref={rootRef} className="relative shrink-0" onKeyDown={handleKeyDown}>
    <div className={cn('flex h-9 items-center rounded-lg border text-sm transition-colors', selected ? 'border-transparent bg-accent text-accent-foreground' : 'border-[#747775] bg-card hover:bg-muted dark:border-border')}>
      <button ref={triggerRef} type="button" className={cn('flex h-full items-center gap-2 rounded-lg pl-3 outline-none focus-visible:ring-2 focus-visible:ring-ring', selected ? 'pr-1' : 'pr-3')} onClick={() => setOpen((current) => !current)} aria-haspopup="menu" aria-expanded={open} aria-label={selected ? `${label}: ${selected.label}` : label}>
        {selected?.icon}
        <span>{selected ? selected.label : label}</span>
        {!selected && <svg viewBox="0 0 10 5" className="ml-1 h-1.5 w-2.5 fill-current" aria-hidden="true"><path d="M0 0h10L5 5z" /></svg>}
      </button>
      {selected && <button type="button" className="mr-1 grid size-7 place-items-center rounded-full outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/10" onClick={() => onChange('all')} aria-label={`Quitar filtro de ${label.toLowerCase()}`}><X className="size-4" /></button>}
    </div>
    {open && <div ref={menuRef} role="menu" aria-label={label} className="absolute left-0 top-11 z-40 max-h-[22rem] min-w-60 overflow-y-auto rounded-lg border bg-card py-2 shadow-[0_4px_16px_rgba(60,64,67,0.28)]">
      {options.map((option) => {
        const active = option.value === value
        return <button key={option.value} type="button" role="menuitemradio" aria-checked={active} className={cn('flex h-11 w-full items-center gap-4 px-5 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:bg-muted', active && 'bg-accent/60')} onClick={() => choose(option.value)}>
          {option.icon && <span className="grid size-5 shrink-0 place-items-center">{option.icon}</span>}
          <span className="flex-1">{option.label}</span>
          {active && <Check className="size-4 shrink-0" />}
        </button>
      })}
    </div>}
  </div>
}
