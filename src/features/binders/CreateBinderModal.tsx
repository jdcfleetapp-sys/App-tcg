import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useMemo, useState } from 'react'
import { plural } from '../../lib/plural'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { CONDITIONS } from '../../lib/conditions'
import { createNamedBinder, refreshActiveBinderCards, removeActiveBinder } from '../../context/activeBinder'
import { usePreferences } from '../../context/PreferencesContext'
import { FREE_BINDER_LIMIT, insertBinderCards } from '../../services/binders'
import { usePlanLimit } from '../subscription/useSubscription'
import { listSetSeries, type CatalogSet } from '../../services/sets'
import { matchesSearchQuery } from '../../services/tcgdex'
import { PUBLIC_BINDER_NOTE } from './BinderVisibility'
import { buildSetBinderCards, suggestedSetBinderName, type SetBinderMode } from './binderFromSet'

type CreateMode = 'empty' | SetBinderMode

export function CreateBinderModal({
  open,
  binderCount,
  onClose,
  onCreated,
}: {
  open: boolean
  binderCount: number
  onClose: () => void
  onCreated: (binderId: string) => void
}) {
  const { cardLang } = usePreferences()
  const [mode, setMode] = useState<CreateMode>('empty')
  const [name, setName] = useState('')
  const [nameTouched, setNameTouched] = useState(false)
  const [isPublic, setIsPublic] = useState(false)
  const [language, setLanguage] = useState<CardLanguage>(cardLang)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [query, setQuery] = useState('')
  const [sets, setSets] = useState<CatalogSet[]>([])
  const [setId, setSetId] = useState('')
  const [loadingSets, setLoadingSets] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selected = sets.find((set) => set.id === setId) ?? null
  const limit = usePlanLimit(FREE_BINDER_LIMIT)
  const atCap = binderCount >= limit

  useEffect(() => {
    if (!open) return
    setMode('empty')
    setName('')
    setNameTouched(false)
    setIsPublic(false)
    setLanguage(cardLang)
    setCondition('NM')
    setQuery('')
    setSetId('')
    setBusy(false)
    setProgress(null)
    setError(null)
  }, [open, cardLang])

  useEffect(() => {
    if (!open || mode === 'empty') return
    let active = true
    setLoadingSets(true)
    void listSetSeries()
      .then((series) => {
        if (!active) return
        setSets(series.flatMap((item) => item.sets))
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(friendlyError(reason, 'No pude cargar las expansiones.'))
      })
      .finally(() => {
        if (active) setLoadingSets(false)
      })
    return () => {
      active = false
    }
  }, [open, mode])

  useEffect(() => {
    if (!selected || mode === 'empty' || nameTouched) return
    setName(suggestedSetBinderName(selected, mode, language))
  }, [selected, mode, language, nameTouched])

  useEffect(() => {
    if (!open || busy) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  const shownSets = useMemo(() => {
    const next = query.trim()
      ? sets.filter((set) => matchesSearchQuery(query, [set.nameLatam, set.nameEn, set.id]))
      : sets
    return next.slice(0, 40)
  }, [sets, query])

  if (!open) return null

  async function submit() {
    if (atCap) {
      setError(`Llegaste al máximo de ${limit} carpetas en la cuenta gratuita.`)
      return
    }
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Escribe un nombre para la carpeta.')
      return
    }
    if (mode !== 'empty' && !selected) {
      setError('Elige una expansión.')
      return
    }
    setBusy(true)
    setError(null)
    setProgress(mode === 'empty' ? 'Creando carpeta…' : 'Creando carpeta…')
    let createdId: string | null = null
    try {
      const created = await createNamedBinder(trimmed, isPublic)
      createdId = created.id
      if (mode !== 'empty' && selected) {
        const rows = await buildSetBinderCards({
          binderId: created.id,
          set: selected,
          mode,
          language,
          condition,
          onProgress: (label, done, total) => setProgress(`${label} ${done}/${total}…`),
        })
        await insertBinderCards(rows, (done, total) => {
          setProgress(`Cargando cartas ${done}/${total}…`)
        })
        await refreshActiveBinderCards()
      }
      onCreated(created.id)
      onClose()
    } catch (reason: unknown) {
      if (createdId && mode !== 'empty') {
        try {
          await removeActiveBinder(createdId)
        } catch {
          // La carpeta vacía queda visible si no se pudo borrar.
        }
      }
      setError(friendlyError(reason, 'No pude crear la carpeta.'))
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
        aria-labelledby="create-binder-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4 text-paper shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="create-binder-title" className="font-display text-xl font-bold tracking-tight">
              Nueva carpeta
            </h2>
            <p className="mt-1 text-xs text-muted tabular-nums">
              {Number.isFinite(limit) ? `${binderCount} / ${limit} carpetas` : plural(binderCount, 'carpeta')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-full border border-line px-3 py-1 text-xs text-muted"
          >
            Cerrar
          </button>
        </div>

        {atCap ? (
          <p className="mt-4 rounded-xl border border-line bg-subtle px-3 py-3 text-sm">
            Llegaste al máximo de {limit} carpetas en la cuenta gratuita.
          </p>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {(
                [
                  ['empty', 'Vacía'],
                  ['base', 'Base Set'],
                  ['master', 'Master Set'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  disabled={busy}
                  onClick={() => {
                    setMode(id)
                    setNameTouched(false)
                    setError(null)
                  }}
                  className={`rounded-full px-2 py-2 text-sm ${
                    mode === id ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode !== 'empty' ? (
              <div className="mt-4">
                <label className="text-xs font-semibold text-muted" htmlFor="binder-set-search">
                  Expansión
                </label>
                <input
                  id="binder-set-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar expansión"
                  disabled={busy}
                  className="mt-2 w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base text-paper outline-none"
                />
                {loadingSets ? <p className="mt-2 text-xs text-muted">Cargando expansiones…</p> : null}
                <ul className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-line">
                  {shownSets.map((set) => (
                    <li key={set.id} className="border-b border-line last:border-b-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setSetId(set.id)
                          setNameTouched(false)
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${
                          set.id === setId ? 'bg-subtle font-semibold' : ''
                        }`}
                      >
                        <span className="min-w-0 truncate">{language === 'EN' ? set.nameEn : set.nameLatam}</span>
                        <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
                          {mode === 'base' ? (set.cardCountOfficial ?? '—') : (set.cardCountTotal ?? '—')}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <label className="mt-4 block text-xs font-semibold text-muted" htmlFor="binder-create-name">
              Nombre
            </label>
            <input
              id="binder-create-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setNameTouched(true)
              }}
              maxLength={80}
              disabled={busy}
              placeholder={mode === 'empty' ? 'Nombre de la carpeta' : 'Nombre sugerido'}
              className="mt-2 w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base text-paper outline-none"
            />

            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
              <span className="min-w-0">
                <span className="block text-sm">{isPublic ? 'Pública (compartible)' : 'Privada'}</span>
                <span id="binder-visibility-hint" className="mt-0.5 block text-xs text-muted">
                  {isPublic ? PUBLIC_BINDER_NOTE : 'Solo tú la ves. Puedes cambiarlo después.'}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isPublic}
                aria-label="Carpeta pública"
                aria-describedby="binder-visibility-hint"
                disabled={busy}
                onClick={() => setIsPublic((current) => !current)}
                className={`relative h-7 w-12 shrink-0 rounded-full ${isPublic ? 'bg-lime' : 'bg-line'}`}
              >
                <span
                  className={`absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow ${isPublic ? 'right-0.5' : 'left-0.5'}`}
                />
              </button>
            </div>

            {mode !== 'empty' ? (
              <>
                <p className="mt-4 text-xs font-semibold text-muted">Idioma</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(['ES-LATAM', 'EN'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={language === item}
                      disabled={busy}
                      onClick={() => setLanguage(item)}
                      className={`rounded-full py-2 font-mono text-[12px] ${
                        language === item ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-xs font-semibold text-muted">Condición</p>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {CONDITIONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={condition === item}
                      disabled={busy}
                      onClick={() => setCondition(item)}
                      className={`rounded-full py-2 font-mono text-[12px] ${
                        condition === item ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {progress ? <p className="mt-4 font-mono text-xs text-muted tabular-nums">{progress}</p> : null}
            {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className="mt-4 w-full rounded-full bg-lime py-3 font-display text-base font-semibold text-accent-fg disabled:opacity-60"
            >
              {busy ? 'Creando…' : 'Crear carpeta'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
