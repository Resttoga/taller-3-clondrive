import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import type { UploadConflict } from '@/types/api'

const OPTIONS: Array<{ value: UploadConflict; label: string }> = [
  { value: 'replace', label: 'Reemplazar archivo actual' },
  { value: 'keep-both', label: 'Mantener ambos archivos' },
]

// Modal "Opciones de subida": aparece cuando se sube un archivo cuyo nombre ya
// existe en la carpeta, igual que en Google Drive.
export function UploadConflictDialog({ name, onResolve }: { name: string; onResolve: (choice: UploadConflict | null) => void }) {
  const [choice, setChoice] = useState<UploadConflict>('replace')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onResolve(null) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onResolve])

  function submit(event: FormEvent) {
    event.preventDefault()
    onResolve(choice)
  }

  return <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4">
    <form className="w-full max-w-[560px] rounded-[28px] bg-card p-6 shadow-[0_8px_28px_rgba(60,64,67,0.3)] sm:p-7" role="dialog" aria-modal="true" aria-labelledby="upload-conflict-title" aria-describedby="upload-conflict-text" onSubmit={submit}>
      <h2 id="upload-conflict-title" className="text-2xl font-normal">Opciones de subida</h2>
      <p id="upload-conflict-text" className="mt-5 text-sm leading-6 text-foreground">
        <span className="break-all">{name}</span> ya está en esta ubicación. ¿Quieres reemplazar el archivo actual por la nueva versión o mantener ambos archivos? Si reemplazas el archivo, las opciones para compartir no cambiarán.
      </p>
      <fieldset className="mt-4">
        <legend className="sr-only">Qué hacer con el archivo existente</legend>
        {OPTIONS.map((option) => <label key={option.value} className="flex cursor-pointer items-center gap-4 rounded-full py-2.5 pl-2 pr-4 text-sm hover:bg-muted">
          <input type="radio" name="upload-conflict" value={option.value} checked={choice === option.value} onChange={() => setChoice(option.value)} autoFocus={option.value === 'replace'} className="size-5 shrink-0 cursor-pointer accent-[#0b57d0] dark:accent-[#a8c7fa]" />
          {option.label}
        </label>)}
      </fieldset>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="ghost" className="rounded-full px-5 text-primary hover:bg-primary/10 hover:text-primary" onClick={() => onResolve(null)}>Cancelar</Button>
        <Button type="submit" className="rounded-full px-6">Subir</Button>
      </div>
    </form>
  </div>
}
