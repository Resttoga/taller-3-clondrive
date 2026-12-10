import { AlignLeft, Archive, Code, File, FileText, Image, Music, Play, Presentation, Sheet, type LucideIcon } from 'lucide-react'
import { fileCategory, type FileCategory } from '@/features/drive/file-category'
import { cn } from '@/lib/utils'
import type { DriveFile } from '@/types/api'

// Ícono por tipo de archivo: un cuadrado de color con un símbolo blanco,
// para distinguir de un vistazo PDF, Word, Excel, PowerPoint, etc.
interface IconStyle { label: string; color: string; Glyph: LucideIcon }

const STYLES: Record<FileCategory, IconStyle> = {
  pdf: { label: 'PDF', color: '#d93025', Glyph: FileText },
  word: { label: 'Documento de Word', color: '#1a73e8', Glyph: AlignLeft },
  sheet: { label: 'Hoja de cálculo', color: '#188038', Glyph: Sheet },
  slides: { label: 'Presentación', color: '#e37400', Glyph: Presentation },
  image: { label: 'Imagen', color: '#8430ce', Glyph: Image },
  video: { label: 'Video', color: '#c5221f', Glyph: Play },
  audio: { label: 'Audio', color: '#007b83', Glyph: Music },
  archive: { label: 'Archivo comprimido', color: '#795548', Glyph: Archive },
  code: { label: 'Código', color: '#3c4043', Glyph: Code },
  text: { label: 'Texto', color: '#5f6368', Glyph: AlignLeft },
  other: { label: 'Archivo', color: '#80868b', Glyph: File },
}

export function FileTypeIcon({ file, className }: { file: Pick<DriveFile, 'name' | 'mimeType'>; className?: string }) {
  return <CategoryIcon category={fileCategory(file)} className={className} />
}

export function CategoryIcon({ category, className }: { category: FileCategory; className?: string }) {
  const { label, color, Glyph } = STYLES[category]
  return <span role="img" aria-label={label} title={label} className={cn('inline-grid shrink-0 place-items-center rounded-[22%]', className)} style={{ backgroundColor: color }}>
    <Glyph className="size-[66%] text-white" strokeWidth={2.5} aria-hidden="true" />
  </span>
}
