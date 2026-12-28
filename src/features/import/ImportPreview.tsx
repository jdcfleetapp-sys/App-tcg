import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useMemo, useRef, useState } from 'react'
import { createNamedBinder, reloadActiveBinder, useActiveBinder } from '../../context/activeBinder'
import type { CardLanguage } from '../../engine/priceEngine'
import { useFormatMoney } from '../../context/PreferencesContext'
import { downloadCsv } from '../../lib/csv'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { VariantPicker } from '../../components/VariantPicker'
import { FREE_BINDER_LIMIT, listBinderCards } from '../../services/binders'
import { resolveVariantId, variantLabel } from '../../services/cardVariants'
import { formatRate, type FxRates } from '../../services/fx'
import { CardImage } from '../search/CardImage'
import { usePlanLimit } from '../subscription/useSubscription'
import { Progress } from './ImportDialog'
import { buildImportPlan, runImportPlan, type DuplicateMode, type ImportPlan } from './importPlan'
import { loadCardFacts } from './importPrices'
import type { PaidCurrency } from './importRows'
import {
  chosenHit,
  copyOf,
  doubtsOf,
  groupOf,
  missingReason,
  pendingCsv,
  variantOf,
  type CardFacts,
  type ImportGroup,
  type ImportItem,
  type ImportOptions,
} from './importState'

const PAGE = 40
const NEW_BINDER = 'new'
const CURRENCIES: PaidCurrency[] = ['MXN', 'USD', 'EUR', 'ARS', 'CLP', 'COP', 'PEN']
const GROUPS: [ImportGroup, string][] = [
  ['ready', 'Listas'],
  ['confirm', 'Por confirmar'],
  ['missing', 'No encontradas'],
]

type Pending = { plan: ImportPlan; binderId: string; binderName: string; ids: Set<number>; copies: number; skipped: number }

export function ImportPreview({
  initialItems,
  initialFacts,
  headers,
  defaultCurrency,
  defaultLanguage,
  fx,
  onSaving,
  onFinished,
  onOpenBinder,
}: {
  initialItems: ImportItem[]
  initialFacts: Map<string, CardFacts>
  headers: string[] | null
  defaultCurrency: PaidCurrency
  defaultLanguage: CardLanguage
  fx: FxRates
  onSaving: (saving: boolean) => void
  onFinished: (finished: boolean) => void
  onOpenBinder: (binderId: string) => void
}) {
  const store = useActiveBinder()
  const money = useFormatMoney()
  const limit = usePlanLimit(FREE_BINDER_LIMIT)
  const atCap = store.binders.length >= limit
  const [items, setItems] = useState(initialItems)
  const [facts, setFacts] = useState(initialFacts)
  const variantsOf = (cardId: string | null) => (cardId ? (facts.get(cardId)?.variants ?? []) : [])
  const groups = useMemo(() => {
    const next: Record<ImportGroup, ImportItem[]> = { ready: [], confirm: [], missing: [] }
    for (const item of items) next[groupOf(item, item.choiceId ? (facts.get(item.choiceId)?.variants ?? []) : [])].push(item)
    return next
  }, [items, facts])
  const [tab, setTab] = useState<ImportGroup>(() => (groups.ready.length > 0 ? 'ready' : groups.confirm.length > 0 ? 'confirm' : 'missing'))
  const [shown, setShown] = useState(PAGE)
  const [target, setTarget] = useState(store.activeId ?? store.binders[0]?.id ?? NEW_BINDER)
  const [newName, setNewName] = useState('')
  const [mode, setMode] = useState<DuplicateMode>('sum')
  const [language, setLanguage] = useState<CardLanguage>(defaultLanguage)
  const [currency, setCurrency] = useState<PaidCurrency>(defaultCurrency)
  const [marketForUnpaid, setMarketForUnpaid] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState<{ binderId: string; text: string } | null>(null)
  /** Guardado que se quedó a medias: se retoma tal cual, para no sumar dos veces. */
  const pending = useRef<Pending | null>(null)
  const [halfway, setHalfway] = useState(false)

  const busy = progress != null
  const locked = busy || halfway
  const options: ImportOptions = { language, currency, marketForUnpaid, fx }
  const copies = groups.ready.map((item) => copyOf(item, facts.get(item.choiceId!), options))
  const total = copies.reduce((sum, copy) => sum + copy.quantity, 0)
  const withPaid = groups.ready.filter((item) => item.row.paid)
  const unpaid = groups.ready.length - withPaid.length
  const unpriced = copies.filter((copy, index) => !groups.ready[index]!.row.paid && copy.todayMxn == null).length
  const converted = [...new Set(withPaid.map((item) => item.row.paid!.currency ?? currency))].filter((item) => item !== 'MXN')
  const askCurrency = items.some((item) => item.row.paid && !item.row.paid.currency)
  const askLanguage = groups.ready.some((item) => !item.row.language)
  /** La carta es segura y solo falta aceptar la variante o un aviso. */
  const quick = groups.confirm.filter((item) => item.certain)
  const list = groups[tab]

  function patch(id: number, change: Partial<ImportItem>) {
    setItems((current) => current.map((item) => (item.row.id === id ? { ...item, ...change } : item)))
  }

  function choose(item: ImportItem, cardId: string) {
    patch(item.row.id, { choiceId: cardId, variant: null, confirmed: false })
    if (facts.has(cardId)) return
    void loadCardFacts([{ cardId, variant: item.row.variant }])
      .then((loaded) => setFacts((current) => new Map([...current, ...loaded])))
      .catch(() => undefined)
  }

  async function save() {
    setError(null)
    setSaved(null)
    if (!pending.current && target === NEW_BINDER && !newName.trim()) return setError('Escribe el nombre de la carpeta nueva.')
    setProgress({ done: 0, total: groups.ready.length })
    onSaving(true)
    try {
      pending.current ??= await prepare()
      const work = pending.current
      setHalfway(true)
      await runImportPlan(work.plan, (done, count) => setProgress({ done, total: count }))
      pending.current = null
      setHalfway(false)
      const rest = items.filter((item) => !work.ids.has(item.row.id))
      setItems(rest)
      onFinished(rest.length === 0)
      const added = work.copies - work.skipped
      setSaved({
        binderId: work.binderId,
        text:
          `${added === 1 ? 'Se guardó 1 carta' : `Se guardaron ${added} cartas`} en ${work.binderName}.` +
          (work.skipped > 0 ? ` ${work.skipped} ya estaban y se omitieron.` : ''),
      })
      setTab(rest.length > 0 && groups.confirm.length > 0 ? 'confirm' : 'missing')
      setShown(PAGE)
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude guardar las cartas.'))
    } finally {
      // Aunque falle a la mitad, la carpeta abierta muestra lo que sí se guardó.
      await reloadActiveBinder().catch(() => undefined)
      setProgress(null)
      onSaving(false)
    }
  }

  async function prepare(): Promise<Pending> {
    let binder = store.binders.find((item) => item.id === target)
    if (!binder) {
      if (atCap) throw new Error(`Puedes tener hasta ${limit} carpetas en la cuenta gratuita.`)
      binder = await createNamedBinder(newName.trim())
      setTarget(binder.id)
      setNewName('')
    }
    const plan = buildImportPlan(
      copies.map(({ todayMxn: _today, ...copy }) => copy),
      await listBinderCards(binder.id),
      binder.id,
      mode,
      (cardId, variant) => resolveVariantId(variant, variantsOf(cardId)),
    )
    return {
      plan,
      binderId: binder.id,
      binderName: binder.name,
      ids: new Set(groups.ready.map((item) => item.row.id)),
      copies: total,
      skipped: plan.skipped,
    }
  }

  async function copyPending() {
    try {
      await navigator.clipboard.writeText(list.map((item) => item.row.source).join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('No pude copiar. Descarga el CSV.')
    }
  }

  return (
    <div className="mt-4">
      {saved ? (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-subtle px-3 py-2.5 text-sm">
          <span className="min-w-0">
            {saved.text}
            {items.length > 0 ? ` ${items.length === 1 ? 'Queda 1 fila' : `Quedan ${items.length} filas`} sin importar.` : ''}
          </span>
          <button type="button" onClick={() => onOpenBinder(saved.binderId)} className={SECONDARY_BUTTON}>
            Abrir carpeta
          </button>
        </div>
      ) : null}
      {items.length > 0 ? (
        <>
          <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-raised p-0.5 no-scrollbar" role="tablist" aria-label="Resultado">
            {GROUPS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => {
                  setTab(id)
                  setShown(PAGE)
                }}
                className={`min-h-10 flex-1 rounded-full px-2.5 py-1.5 text-xs whitespace-nowrap sm:text-sm ${tab === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'}`}
              >
                {label} <span className="font-normal tabular-nums">{groups[id].length}</span>
              </button>
            ))}
          </div>

          {tab !== 'ready' && list.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {tab === 'confirm' && quick.length > 1 ? (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    const ids = new Set(quick.map((item) => item.row.id))
                    setItems((current) => current.map((item) => (ids.has(item.row.id) ? { ...item, confirmed: true } : item)))
                  }}
                  className={SECONDARY_BUTTON}
                >
                  Aceptar {quick.length} con carta segura
                </button>
              ) : null}
              <button type="button" onClick={() => void copyPending()} className={SECONDARY_BUTTON}>
                {copied ? 'Copiadas' : 'Copiar pendientes'}
              </button>
              <button type="button" onClick={() => downloadCsv(pendingCsv(list, headers), 'kardexia-pendientes')} className={SECONDARY_BUTTON}>
                Descargar CSV
              </button>
            </div>
          ) : null}

          {list.length === 0 ? <p className="py-8 text-center text-sm text-muted">Nada por aquí.</p> : null}
          <ul className="mt-3 grid grid-cols-1 gap-2">
            {list.slice(0, shown).map((item) => {
              const variants = variantsOf(item.choiceId)
              if (tab === 'missing') {
                return (
                  <li key={item.row.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
                    <span className="min-w-0">
                      <span className="block text-sm break-words">{item.row.source}</span>
                      <span className="block text-xs text-muted">{missingReason(item)}</span>
                    </span>
                    {item.discarded ? (
                      <button type="button" disabled={locked} onClick={() => patch(item.row.id, { discarded: false })} className="shrink-0 text-xs text-accent-text hover:underline">
                        Recuperar
                      </button>
                    ) : null}
                  </li>
                )
              }
              if (tab === 'confirm') {
                return (
                  <ConfirmRow
                    key={item.row.id}
                    item={item}
                    variants={variants}
                    disabled={locked}
                    onChoose={(cardId) => choose(item, cardId)}
                    onVariant={(variant) => patch(item.row.id, { variant })}
                    onConfirm={() => patch(item.row.id, { confirmed: true })}
                    onDiscard={() => patch(item.row.id, { discarded: true, confirmed: false })}
                  />
                )
              }
              const hit = chosenHit(item)!
              const copy = copyOf(item, facts.get(hit.id), options)
              return (
                <li key={item.row.id} className="flex items-center gap-3 rounded-xl border border-line p-2">
                  <Thumb item={item} className="h-16 w-[46px]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{hit.name}</p>
                    <p className="truncate text-xs text-muted">{[hit.setName, hit.numberLabel].filter(Boolean).join(' · ')}</p>
                    <p className="truncate text-xs text-muted">
                      {[variantLabel(copy.variant), copy.language, copy.gradingCompany ? `${copy.gradingCompany} ${copy.grade}` : copy.condition].join(' · ')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-sm tabular-nums">
                    <p className="font-semibold">×{copy.quantity}</p>
                    <p className="text-xs text-muted">{copy.pricePaidMxn == null ? 'Sin costo' : money(copy.pricePaidMxn)}</p>
                    <button
                      type="button"
                      disabled={locked}
                      aria-label={`Descartar ${hit.name}`}
                      onClick={() => patch(item.row.id, { discarded: true, confirmed: false })}
                      className="py-1 text-xs text-muted hover:text-alert disabled:opacity-50"
                    >
                      Descartar
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {list.length > shown ? (
            <button type="button" onClick={() => setShown((count) => count + PAGE)} className={`${SECONDARY_BUTTON} mt-3 w-full`}>
              Ver más ({list.length - shown})
            </button>
          ) : null}
        </>
      ) : null}

      {groups.ready.length > 0 ? (
        <div className="mt-4 border-t border-line pt-4">
          <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 text-xs text-muted">
              Carpeta destino
              <select value={target} onChange={(event) => setTarget(event.target.value)} className={`${CONTROL} h-10`}>
                {store.binders.map((binder) => (
                  <option key={binder.id} value={binder.id}>
                    {binder.name}
                  </option>
                ))}
                <option value={NEW_BINDER} disabled={atCap}>
                  {atCap ? `Nueva carpeta (máximo de ${limit})` : '+ Nueva carpeta'}
                </option>
              </select>
            </label>
            {target === NEW_BINDER ? (
              <label className="min-w-0 text-xs text-muted">
                Nombre de la carpeta
                <input value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={80} className={`${CONTROL} h-10`} />
              </label>
            ) : null}
            <label className="min-w-0 text-xs text-muted">
              Duplicadas
              <select value={mode} onChange={(event) => setMode(event.target.value as DuplicateMode)} className={`${CONTROL} h-10`}>
                <option value="sum">Sumar cantidad si ya existe</option>
                <option value="skip">Omitir duplicadas</option>
              </select>
            </label>
            {askLanguage ? (
              <label className="min-w-0 text-xs text-muted">
                Idioma de las filas que no lo dicen
                <select value={language} onChange={(event) => setLanguage(event.target.value as CardLanguage)} className={`${CONTROL} h-10`}>
                  <option value="ES-LATAM">ES-LATAM</option>
                  <option value="EN">EN</option>
                </select>
              </label>
            ) : null}
            {askCurrency ? (
              <label className="min-w-0 text-xs text-muted">
                Moneda de los costos
                <select value={currency} onChange={(event) => setCurrency(event.target.value as PaidCurrency)} className={`${CONTROL} h-10`}>
                  {CURRENCIES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {unpaid > 0 ? (
              <label className="flex items-start gap-2 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  checked={marketForUnpaid}
                  onChange={(event) => setMarketForUnpaid(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-lime"
                />
                <span>
                  Para filas sin costo pagado, usar el precio de mercado de hoy
                  {marketForUnpaid && unpriced > 0 ? (
                    <span className="block text-xs text-muted">{unpriced} sin precio de referencia quedarán sin costo.</span>
                  ) : null}
                </span>
              </label>
            ) : null}
          </fieldset>
          {converted.length > 0 ? (
            <p className="mt-3 text-xs text-muted tabular-nums">
              {converted.map((item) => rateNote(item, fx)).join(' · ')}
              {fx.source === 'fallback' ? ' (tipo de cambio estimado)' : ''}
            </p>
          ) : null}
          {progress ? <Progress label="Guardando" done={progress.done} total={progress.total} /> : null}
          <button type="button" disabled={busy} onClick={() => void save()} className={`${PRIMARY_BUTTON} mt-4 w-full`}>
            {busy ? 'Guardando…' : halfway ? 'Reintentar' : total === 1 ? 'Importar 1 carta' : `Importar ${total} cartas`}
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-alert">
          {error}
          {halfway ? ' Lo que ya se guardó no se repetirá al reintentar.' : ''}
        </p>
      ) : null}
    </div>
  )
}

function rateNote(currency: PaidCurrency, fx: FxRates): string {
  if (currency === 'EUR') return `1 EUR = ${formatRate(fx.eurToMxn)} MXN`
  if (currency === 'USD') return `1 USD = ${formatRate(fx.usdToMxn)} MXN`
  const rate = fx.usdRates[currency as Exclude<PaidCurrency, 'EUR'>]
  return `1 MXN = ${formatRate(rate / fx.usdToMxn)} ${currency}`
}

function Thumb({ item, className }: { item: ImportItem; className: string }) {
  const hit = chosenHit(item)
  return (
    <CardImage
      src={hit?.imageUrl ?? null}
      fallbackSrc={hit?.imageFallbackUrl ?? null}
      imageMarket={hit?.imageMarket}
      name={hit?.name ?? item.row.name}
      number={hit?.numberLabel ?? ''}
      compact
      className={`${className} shrink-0 rounded-md object-contain`}
    />
  )
}

function ConfirmRow({
  item,
  variants,
  disabled,
  onChoose,
  onVariant,
  onConfirm,
  onDiscard,
}: {
  item: ImportItem
  variants: CardFacts['variants']
  disabled: boolean
  onChoose: (cardId: string) => void
  onVariant: (variant: string) => void
  onConfirm: () => void
  onDiscard: () => void
}) {
  // Con la carta segura solo falta la variante: las demás quedan a un clic.
  const [open, setOpen] = useState(!item.certain)
  const shown = open ? item.candidates : item.candidates.filter((hit) => hit.id === item.choiceId)
  return (
    <li className="min-w-0 rounded-xl border border-line p-3">
      <p className="text-sm break-words">{item.row.source}</p>
      <p className="mt-0.5 text-xs text-muted">{doubtsOf(item, variants).join(' · ') || 'Lista para confirmar'}</p>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Cartas posibles">
        {shown.map((hit) => (
          <button
            key={hit.id}
            type="button"
            disabled={disabled}
            aria-pressed={hit.id === item.choiceId}
            onClick={() => onChoose(hit.id)}
            className={`w-24 shrink-0 rounded-xl border-2 p-1 text-left ${hit.id === item.choiceId ? 'border-accent-text bg-subtle' : 'border-line'}`}
          >
            <CardImage
              src={hit.imageUrl}
              fallbackSrc={hit.imageFallbackUrl}
              imageMarket={hit.imageMarket}
              name={hit.name}
              number={hit.numberLabel}
              compact
              className="aspect-[63/88] w-full rounded-lg object-contain"
            />
            <span className="mt-1 block truncate text-[11px] font-semibold">{hit.name}</span>
            <span className="block truncate text-[11px] text-muted">{hit.setName}</span>
            <span className="block truncate text-[11px] text-muted tabular-nums">{hit.numberLabel}</span>
          </button>
        ))}
      </div>
      {item.choiceId && variants.length > 1 ? (
        <VariantPicker variants={variants} value={variantOf(item, variants).id} onChange={onVariant} />
      ) : null}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={disabled || !item.choiceId} onClick={onConfirm} className={PRIMARY_BUTTON}>
          Confirmar
        </button>
        <button type="button" disabled={disabled} onClick={onDiscard} className={SECONDARY_BUTTON}>
          Descartar
        </button>
        {shown.length < item.candidates.length ? (
          <button type="button" onClick={() => setOpen(true)} className="px-2 text-sm text-muted hover:text-paper">
            Otra carta
          </button>
        ) : null}
      </div>
    </li>
  )
}
