import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { FileText } from 'lucide-react'
import { plural } from '../../lib/plural'
import { useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import { useFormatMoney } from '../../context/PreferencesContext'
import type { CatalogSet } from '../../services/sets'
import type { ChecklistFilter, ChecklistMode, ChecklistTemplate } from './checklistPdf'
import type { SetEntry } from './setEntries'

export function SetChecklistModal({
  open,
  set,
  title,
  entries,
  masterSet,
  releaseDate,
  ownedKeys,
  language,
  canSync,
  onClose,
}: {
  open: boolean
  set: CatalogSet
  title: string
  entries: SetEntry[]
  masterSet: boolean
  releaseDate: string | null
  ownedKeys: Set<string>
  language: CardLanguage
  canSync: boolean
  onClose: () => void
}) {
  const money = useFormatMoney()
  const [template, setTemplate] = useState<ChecklistTemplate>('checklist')
  const [mode, setMode] = useState<ChecklistMode>('blank')
  const [filter, setFilter] = useState<ChecklistFilter>('todas')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const synced = mode === 'synced' && canSync

  async function download() {
    setBusy(true)
    setError(null)
    setProgress({ done: 0, total: entries.length })
    try {
      const { downloadSetChecklist } = await import('./checklistPdf')
      await downloadSetChecklist({
        set,
        title,
        entries,
        masterSet,
        releaseDate,
        ownedKeys,
        money,
        language,
        template,
        mode: synced ? 'synced' : 'blank',
        filter: synced ? filter : 'todas',
        onProgress: (done, total) => setProgress({ done, total }),
      })
      onClose()
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude generar el PDF.'))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-3 sm:place-items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checklist-title"
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-4 text-paper shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="checklist-title" className="font-display text-xl font-bold tracking-tight">
              Checklist PDF
            </h2>
            <p className="mt-1 text-xs text-muted">
              {title} · {language}
              {masterSet ? ` · Master Set, ${plural(entries.length, 'variante')}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full border border-line px-3 py-1 text-xs text-muted">
            Cerrar
          </button>
        </div>

        <fieldset className="mt-4">
          <legend className="text-xs font-semibold text-muted">Plantilla</legend>
          <div className="mt-2 grid gap-2">
            <Choice
              active={template === 'checklist'}
              title="Checklist compacto"
              detail={masterSet ? 'Hasta 20 variantes por hoja (4×5), una casilla cada una' : 'Hasta 20 cartas por hoja (4×5), con casilla y precio por variante'}
              onClick={() => setTemplate('checklist')}
            />
            <Choice
              active={template === 'binder'}
              title="Plantilla de Binder"
              detail={masterSet ? 'Hasta 9 variantes por hoja (3×3), como una mica' : 'Hasta 9 cartas por hoja (3×3), como una mica'}
              onClick={() => setTemplate('binder')}
            />
          </div>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="text-xs font-semibold text-muted">Modo</legend>
          <div className="mt-2 grid gap-2">
            <Choice active={mode === 'blank'} title="En blanco" detail="Todas las cartas listas para tachar a mano" onClick={() => setMode('blank')} />
            <Choice
              active={mode === 'synced'}
              disabled={!canSync}
              title="Sincronizado con mi carpeta"
              detail={canSync ? 'Las que ya tienes salen a color y con ✓' : 'Inicia sesión y abre una carpeta activa'}
              onClick={() => {
                if (canSync) setMode('synced')
              }}
            />
          </div>
        </fieldset>

        {synced ? (
          <fieldset className="mt-4">
            <legend className="text-xs font-semibold text-muted">Filtro</legend>
            <div className="mt-2 flex gap-2">
              <Pill active={filter === 'todas'} onClick={() => setFilter('todas')}>
                Todas las cartas
              </Pill>
              <Pill active={filter === 'faltantes'} onClick={() => setFilter('faltantes')}>
                Solo faltantes
              </Pill>
            </div>
          </fieldset>
        ) : null}

        {progress ? (
          <div className="mt-4" role="status">
            <p className="text-xs text-muted">
              Preparando imágenes {progress.done}/{progress.total}...
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle">
              <div
                className="h-full rounded-full bg-lime transition-[width]"
                style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
              />
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="mt-3 text-xs text-alert" role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="button"
          disabled={busy || entries.length === 0}
          onClick={() => void download()}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-lime px-4 py-2.5 text-sm font-semibold text-accent-fg disabled:opacity-60"
        >
          <FileText size={16} aria-hidden />
          {busy ? 'Generando…' : 'Descargar PDF'}
        </button>
      </div>
    </div>
  )
}

function Choice({
  active,
  disabled,
  title,
  detail,
  onClick,
}: {
  active: boolean
  disabled?: boolean
  title: string
  detail: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-left ${active ? 'border-lime bg-subtle' : 'border-line bg-raised'} ${disabled ? 'opacity-50' : ''}`}
    >
      <span className="block text-sm font-semibold text-paper">{title}</span>
      <span className="mt-0.5 block text-[11px] text-muted">{detail}</span>
    </button>
  )
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-[11px] ${active ? 'border-lime bg-lime font-semibold text-accent-fg' : 'border-line text-paper'}`}
    >
      {children}
    </button>
  )
}
