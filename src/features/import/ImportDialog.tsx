import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useRef, useState } from 'react'
import { usePreferences, useFxRates } from '../../context/PreferencesContext'
import { decodeCsv, downloadCsv, parseCsv } from '../../lib/csv'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import {
  defaultCurrency,
  detectFormat,
  FORMAT_LABELS,
  MAPPED_FIELDS,
  mapColumns,
  MAX_IMPORT_ROWS,
  needsMapping,
  rowsFromTable,
  templateCsv,
  type ColumnMap,
  type CsvFormat,
} from './csvFormats'
import { ImportPreview } from './ImportPreview'
import { loadCardFacts } from './importPrices'
import type { ImportRow } from './importRows'
import { itemFromMatch, type CardFacts, type ImportItem } from './importState'
import { matchRows } from './matchImport'
import { parseList } from './parseList'

const MAX_FILE_BYTES = 5 * 1024 * 1024

type Table = { headers: string[]; rows: string[][]; format: CsvFormat; map: ColumnMap; fileName: string }
type Step =
  | { id: 'input' }
  | { id: 'mapping' }
  | { id: 'matching'; label: string; done: number; total: number }
  | { id: 'preview'; items: ImportItem[]; facts: Map<string, CardFacts> }

export default function ImportDialog({ onClose, onOpenBinder }: { onClose: () => void; onOpenBinder: (binderId: string) => void }) {
  const { cardLang } = usePreferences()
  const fx = useFxRates()
  const [source, setSource] = useState<'csv' | 'text'>('csv')
  const [text, setText] = useState('')
  const [table, setTable] = useState<Table | null>(null)
  const [step, setStep] = useState<Step>({ id: 'input' })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [finished, setFinished] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const run = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)
  // Cerrar en la vista previa tira el trabajo de revisión: se pide confirmar.
  const unsaved = step.id === 'preview' && !finished

  useEffect(
    () => () => {
      run.current += 1
    },
    [],
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function close() {
    if (unsaved && !leaving) setLeaving(true)
    else onClose()
  }

  async function openFile(file: File) {
    setError(null)
    if (file.size > MAX_FILE_BYTES) return setError('El archivo pesa más de 5 MB. Divídelo en partes.')
    if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) return setError('Guarda la hoja como CSV y vuelve a elegirla.')
    try {
      const [headers = [], ...rows] = parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())))
      if (rows.length === 0) return setError('El archivo no tiene filas debajo de los encabezados.')
      if (rows.length > MAX_IMPORT_ROWS) return setError(`El archivo tiene ${rows.length} filas. El máximo por importación es ${MAX_IMPORT_ROWS}: divídelo en partes.`)
      const format = detectFormat(headers)
      const map = mapColumns(headers)
      const next = { headers, rows, format, map, fileName: file.name }
      setTable(next)
      if (needsMapping(headers, format, map)) setStep({ id: 'mapping' })
      else await match(rowsFromTable(rows, headers, map, format))
    } catch {
      setError('No pude leer ese archivo.')
    }
  }

  async function openText() {
    setError(null)
    const rows = parseList(text)
    if (rows.length === 0) return setError('Pega al menos una carta.')
    if (rows.length > MAX_IMPORT_ROWS) return setError(`Son ${rows.length} líneas. El máximo por importación es ${MAX_IMPORT_ROWS}.`)
    setTable(null)
    await match(rows)
  }

  async function match(rows: ImportRow[]) {
    const token = ++run.current
    const stale = () => token !== run.current
    setStep({ id: 'matching', label: 'Buscando cartas', done: 0, total: rows.length })
    try {
      const matches = await matchRows(rows, (done, total) => {
        if (!stale()) setStep({ id: 'matching', label: 'Buscando cartas', done, total })
      }, stale)
      if (stale()) return
      const items = matches.map(itemFromMatch)
      const suggested = items.flatMap((item) => (item.choiceId ? [{ cardId: item.choiceId, variant: item.row.variant }] : []))
      setStep({ id: 'matching', label: 'Revisando variantes y precios', done: rows.length, total: rows.length })
      // Sin precios la importación sigue: solo se pierde el aviso de variantes y el precio de hoy.
      const facts = await loadCardFacts(suggested).catch(() => new Map<string, CardFacts>())
      if (!stale()) setStep({ id: 'preview', items, facts })
    } catch (reason: unknown) {
      if (stale()) return
      setStep({ id: 'input' })
      setError(friendlyError(reason, 'No pude buscar las cartas.'))
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-3 sm:place-items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        className={`max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-4 text-paper shadow-lg ${step.id === 'preview' ? 'max-w-3xl' : 'max-w-lg'}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="import-title" className="font-display text-xl font-bold tracking-tight">
              Importar colección
            </h2>
            {table && step.id !== 'input' ? (
              <p className="mt-1 truncate text-xs text-muted tabular-nums">
                {FORMAT_LABELS[table.format]} · {table.rows.length === 1 ? '1 fila' : `${table.rows.length} filas`} · {table.fileName}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={close} disabled={saving} className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs text-muted disabled:opacity-50">
            {leaving && unsaved ? 'Salir sin importar' : 'Cerrar'}
          </button>
        </div>

        {step.id === 'input' ? (
          <>
            <div className="mt-4 inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Origen">
              {(
                [
                  ['csv', 'Archivo CSV'],
                  ['text', 'Pegar lista'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={source === id}
                  onClick={() => {
                    setSource(id)
                    setError(null)
                  }}
                  className={`min-h-10 rounded-full px-4 py-1.5 text-sm ${source === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {source === 'csv' ? (
              <div
                className="mt-4 rounded-xl border border-dashed border-line bg-subtle px-4 py-8 text-center"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const file = event.dataTransfer.files[0]
                  if (file) void openFile(file)
                }}
              >
                <p className="text-sm text-muted">Collectr, PriceCharting, TCGplayer o tu propio Excel guardado como CSV.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" onClick={() => fileRef.current?.click()} className={PRIMARY_BUTTON}>
                    Elegir archivo
                  </button>
                  <button type="button" onClick={() => downloadCsv(templateCsv(), 'plantilla-kardexia')} className={SECONDARY_BUTTON}>
                    Descargar plantilla CSV
                  </button>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv"
                  aria-label="Archivo CSV"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void openFile(file)
                  }}
                />
              </div>
            ) : (
              <form
                className="mt-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void openText()
                }}
              >
                <label className="text-xs text-muted" htmlFor="import-text">
                  Una carta por línea
                </label>
                <textarea
                  id="import-text"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  rows={9}
                  spellCheck={false}
                  placeholder={'2 Pikachu 173/210\nCharizard ex - 151 - 199/165\nUmbreon VMAX 215/203 x1'}
                  className={`${CONTROL} py-2 text-base!`}
                />
                <button type="submit" disabled={!text.trim()} className={`${PRIMARY_BUTTON} mt-3 w-full`}>
                  Buscar cartas
                </button>
              </form>
            )}
          </>
        ) : null}

        {step.id === 'mapping' && table ? (
          <form
            className="mt-4"
            onSubmit={(event) => {
              event.preventDefault()
              void match(rowsFromTable(table.rows, table.headers, table.map, table.format))
            }}
          >
            <p className="text-sm text-muted">Indica qué trae cada columna. Lo que dejes en blanco no se importa.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {MAPPED_FIELDS.map(([field, label]) => (
                <label key={field} className="min-w-0 text-xs text-muted">
                  {label}
                  <select
                    value={table.map[field] ?? ''}
                    onChange={(event) => {
                      const map = { ...table.map }
                      if (event.target.value === '') delete map[field]
                      else map[field] = Number(event.target.value)
                      setTable({ ...table, map })
                    }}
                    className={`${CONTROL} h-10`}
                  >
                    <option value="">—</option>
                    {table.headers.map((header, index) => (
                      <option key={index} value={index}>
                        {header.trim() || `Columna ${index + 1}`}
                        {table.rows[0]?.[index]?.trim() ? ` (${table.rows[0][index]!.trim().slice(0, 24)})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setStep({ id: 'input' })} className={SECONDARY_BUTTON}>
                Atrás
              </button>
              <button type="submit" disabled={table.map.name == null} className={`${PRIMARY_BUTTON} flex-1`}>
                Continuar
              </button>
            </div>
          </form>
        ) : null}

        {step.id === 'matching' ? <Progress label={step.label} done={step.done} total={step.total} /> : null}

        {step.id === 'preview' ? (
          <ImportPreview
            initialItems={step.items}
            initialFacts={step.facts}
            headers={table?.headers ?? null}
            defaultCurrency={defaultCurrency(table?.format ?? 'generic')}
            defaultLanguage={cardLang === 'EN' ? 'EN' : 'ES-LATAM'}
            fx={fx}
            onSaving={setSaving}
            onFinished={setFinished}
            onOpenBinder={onOpenBinder}
          />
        ) : null}

        {error ? (
          <p role="alert" className="mt-3 text-sm text-alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  )
}

export function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div className="mt-6 mb-2" role="status">
      <p className="flex justify-between gap-3 text-sm text-muted">
        <span>{label}…</span>
        <span className="tabular-nums">
          {done} / {total}
        </span>
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-lime transition-[width]" style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  )
}
