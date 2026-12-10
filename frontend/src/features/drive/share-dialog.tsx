import { useQuery } from '@tanstack/react-query'
import { Check, HelpCircle, LoaderCircle, Trash2, User as UserIcon, X } from 'lucide-react'
import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { queryKeys } from '@/app/query-keys'
import { Button } from '@/components/ui/button'
import type { ExplorerItem } from '@/features/drive/explorer-types'
import type { OperationNotice } from '@/features/drive/operation-feedback'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api/errors'
import { sharesApi } from '@/services/api/shares'
import { usersApi } from '@/services/api/users'
import type { SharePermission, User } from '@/types/api'

const PERMISSION_OPTIONS: Array<{ value: SharePermission; label: string }> = [
  { value: 'READ', label: 'Lector' },
  { value: 'EDIT', label: 'Editor' },
]

interface ShareDialogProps {
  item: ExplorerItem
  onClose: () => void
  onNotice: (notice: OperationNotice) => void
}

export function ShareDialog({ item, onClose, onNotice }: ShareDialogProps) {
  const name = item.kind === 'folder' ? item.folder.name : item.file.name
  const isFile = item.kind === 'file'
  const target = useMemo(
    () => (isFile ? { fileId: item.id } : { folderId: item.id }),
    [isFile, item.id],
  )

  const [username, setUsername] = useState('')
  const [permission, setPermission] = useState<SharePermission>('READ')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const {
    data: shares = [],
    isLoading: loadingShares,
    refetch: refetchShares,
  } = useQuery({
    queryKey: queryKeys.shares.target(isFile ? 'file' : 'folder', item.id),
    queryFn: ({ signal }) => sharesApi.list(target, signal),
  })

  const [suggestions, setSuggestions] = useState<User[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const searchTimeout = useRef<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function handleUsernameChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setUsername(value)
    setError(null)

    if (searchTimeout.current) window.clearTimeout(searchTimeout.current)

    const query = value.trim()
    if (!query) {
      setSuggestions([])
      setShowSuggestions(false)
      return
    }

    setLoadingSuggestions(true)
    searchTimeout.current = window.setTimeout(async () => {
      try {
        const results = await usersApi.search(query)
        setSuggestions(results)
        setShowSuggestions(results.length > 0)
      } catch {
        setSuggestions([])
      } finally {
        setLoadingSuggestions(false)
      }
    }, 250)
  }

  function selectUser(user: User) {
    setUsername(user.username)
    setSuggestions([])
    setShowSuggestions(false)
    inputRef.current?.focus()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const targetUsername = username.trim()
    if (!targetUsername) return

    setSubmitting(true)
    setError(null)
    try {
      await sharesApi.create({
        username: targetUsername,
        permission,
        ...target,
      })
      onNotice({
        kind: 'success',
        message: `Acceso otorgado a "${targetUsername}" (${permission === 'EDIT' ? 'Editor' : 'Lector'}).`,
      })
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No fue posible compartir el elemento')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUpdateShare(shareId: string, nextPerm: SharePermission) {
    try {
      await sharesApi.update(shareId, nextPerm)
      await refetchShares()
      onNotice({ kind: 'success', message: 'Permiso actualizado correctamente.' })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No fue posible actualizar el permiso')
    }
  }

  async function handleRemoveShare(shareId: string, sharedUsername: string) {
    try {
      await sharesApi.remove(shareId)
      await refetchShares()
      onNotice({
        kind: 'success',
        message: `Se quitó el acceso a "${sharedUsername}".`,
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No fue posible quitar el acceso')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !submitting) onClose()
      }}
    >
      <div
        ref={containerRef}
        className="w-full max-w-[560px] rounded-[28px] border bg-card p-6 shadow-[0_8px_28px_rgba(60,64,67,0.3)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
      >
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 id="share-dialog-title" className="truncate text-xl font-normal text-foreground">
              Compartir &ldquo;{name}&rdquo;
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Comparte este {isFile ? 'archivo' : 'directorio'} con usuarios registrados mediante su nombre de usuario.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              title="Ayuda sobre uso compartido"
              aria-label="Ayuda"
            >
              <HelpCircle className="size-4" />
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-2 size-8 rounded-full"
              onClick={onClose}
              disabled={submitting}
              aria-label="Cerrar"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Formulario */}
        <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="relative rounded-2xl border-2 border-primary bg-background p-3 transition-colors">
            <label
              htmlFor="share-username-input"
              className="block text-xs font-medium text-primary"
            >
              Agrega personas por nombre de usuario
            </label>

            <div className="mt-1.5 flex items-center gap-2">
              <input
                ref={inputRef}
                id="share-username-input"
                type="text"
                placeholder="Nombre de usuario..."
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                value={username}
                onChange={handleUsernameChange}
                disabled={submitting}
                autoComplete="off"
              />

              {loadingSuggestions && (
                <LoaderCircle className="size-4 animate-spin text-muted-foreground" />
              )}

              {/* Selector de rol con estilo de Código 1 */}
              <PermissionSelect
                value={permission}
                onChange={setPermission}
                disabled={submitting}
                ariaLabel="Permiso a otorgar"
              />
            </div>

            {/* Menú flotante de autocompletado */}
            {showSuggestions && suggestions.length > 0 && (
              <div
                className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border bg-card py-1 shadow-lg"
                role="listbox"
              >
                {suggestions.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => selectUser(u)}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#7e57c2] text-xs font-medium uppercase text-white">
                      {u.username.charAt(0)}
                    </span>
                    <span className="truncate font-medium">{u.username}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive" role="alert">
              {error}
            </p>
          )}

          {/* Sección Personas con acceso */}
          <div className="pt-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Personas con acceso
            </h3>

            {/* Nota: se quitó overflow-y-auto o se debe cuidar que el menú no quede recortado si hay pocos elementos */}
            <div className="mt-2.5 space-y-2 pr-1">
              {/* Propietario */}
              <div className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/40">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#0b57d0] text-xs font-medium uppercase text-white">
                    <UserIcon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">Tú</p>
                    <p className="truncate text-xs text-muted-foreground">Propietario del elemento</p>
                  </div>
                </div>
                <span className="text-xs font-medium text-muted-foreground">Propietario</span>
              </div>

              {/* Lista de usuarios compartidos */}
              {loadingShares ? (
                <div className="flex items-center justify-center py-3">
                  <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                shares.map((share) => (
                  <div
                    key={share.id}
                    className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#7e57c2] text-xs font-medium uppercase text-white">
                        {share.username.charAt(0)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{share.username}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {share.permission === 'EDIT' ? 'Editor' : 'Lector'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <PermissionSelect
                        value={share.permission}
                        onChange={(nextPerm) => handleUpdateShare(share.id, nextPerm)}
                        ariaLabel={`Permiso de ${share.username}`}
                      />

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 rounded-full text-muted-foreground hover:text-destructive"
                        onClick={() => handleRemoveShare(share.id, share.username)}
                        title="Quitar acceso"
                        aria-label={`Quitar acceso a ${share.username}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Pie de diálogo */}
          <div className="flex items-center justify-end border-t pt-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                className="rounded-full text-xs font-medium text-primary"
                onClick={onClose}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="rounded-full px-6 text-xs font-medium"
                disabled={submitting || !username.trim()}
              >
                {submitting && <LoaderCircle className="size-3.5 animate-spin" />}
                {submitting ? 'Compartiendo…' : 'Compartir'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

// Menú desplegable con el mismo estilo visual y accesible del FilterMenu (Código 1)
function PermissionSelect({
  value,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  value: SharePermission
  onChange: (value: SharePermission) => void
  disabled?: boolean
  ariaLabel: string
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const selected =
    PERMISSION_OPTIONS.find((option) => option.value === value) ?? PERMISSION_OPTIONS[0]

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]')
    const initial =
      menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items?.[0]
    initial?.focus()
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation() // Evita cerrar el modal completo al cerrar solo el menú
      setOpen(false)
      triggerRef.current?.focus()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [],
    )
    const index = items.indexOf(document.activeElement as HTMLElement)
    const next =
      event.key === 'ArrowDown'
        ? (index + 1) % items.length
        : (index - 1 + items.length) % items.length
    items[next]?.focus()
  }

  function choose(next: SharePermission) {
    setOpen(false)
    if (next !== value) onChange(next)
    triggerRef.current?.focus()
  }

  return (
    <div ref={rootRef} className="relative shrink-0" onKeyDown={handleKeyDown}>
      <div className="flex h-9 items-center rounded-lg border border-[#747775] bg-card text-sm transition-colors hover:bg-muted dark:border-border">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          className="flex h-full items-center gap-2 rounded-lg px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
          onClick={() => setOpen((current) => !current)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`${ariaLabel}: ${selected.label}`}
        >
          <span>{selected.label}</span>
          <svg viewBox="0 0 10 5" className="ml-1 h-1.5 w-2.5 fill-current" aria-hidden="true">
            <path d="M0 0h10L5 5z" />
          </svg>
        </button>
      </div>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={ariaLabel}
          className="absolute right-0 top-11 z-40 min-w-44 overflow-y-auto rounded-lg border bg-card py-2 shadow-[0_4px_16px_rgba(60,64,67,0.28)]"
        >
          {PERMISSION_OPTIONS.map((option) => {
            const active = option.value === value
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={cn(
                  'flex h-11 w-full items-center gap-4 px-5 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:bg-muted',
                  active && 'bg-accent/60',
                )}
                onClick={() => choose(option.value)}
              >
                <span className="flex-1">{option.label}</span>
                {active && <Check className="size-4 shrink-0" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}