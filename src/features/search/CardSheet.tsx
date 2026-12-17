import type { Session } from '@supabase/supabase-js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { HoloCard } from '../../components/HoloCard'
import { addToActiveBinder, reloadActiveBinder } from '../../context/activeBinder'
import { usePreferences } from '../../context/PreferencesContext'
import {
  calculateCardPrices,
  presentLevels,
  type CardCondition,
  type CardLanguage,
  type DisplayCurrency,
  type PriceQuote,
} from '../../engine/priceEngine'
import { formatMxn } from '../../lib/money'
import { preferredVariant, variantLabel } from '../../services/cardVariants'
import { getFxRates, type FxRates } from '../../services/fx'
import { getCardMarketSummary, type MarketSummary } from '../../services/market'
import { getCardDetail, type CardDetail } from '../../services/tcgdex'
import { AddToBinderDialog } from '../binders'
import { ActiveBinderBar } from '../binders/ActiveBinderBar'
import { useMarketIntent } from '../market'
import { useTrade } from '../trade'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function setCaption(language: CardLanguage, detail: CardDetail): { primary: string; secondary: string | null } {
  const es = detail.setNameEs?.trim() || ''
  const en = detail.setNameEn?.trim() || ''
  const primary = language === 'ES-LATAM' ? es || en || detail.setName : en || es || detail.setName
  const other = language === 'ES-LATAM' ? en : es
  const secondary = other && fold(other) !== fold(primary) ? other : null
  return { primary, secondary }
}

export function CardSheet({
  cardId,
  initialLanguage,
  session,
  onSignIn,
  onClose,
}: {
  cardId: string
  initialLanguage: CardLanguage | null
  session: Session | null
  onSignIn: () => void
  onClose: () => void
}) {
  const { add } = useTrade()
  const { requestBrowse, openPublish } = useMarketIntent()
  const prefs = usePreferences()
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [language, setLanguage] = useState<CardLanguage>(initialLanguage ?? prefs.cardLang)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [variantId, setVariantId] = useState('normal')
  const [binderOpen, setBinderOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [savingCopy, setSavingCopy] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [market, setMarket] = useState<MarketSummary | null>(null)
  const [fx, setFx] = useState<FxRates>({ usdToMxn: 20, eurToMxn: 21.5, source: 'fallback' })

  useEffect(() => {
    let active = true
    void getFxRates().then((rates) => {
      if (active) setFx(rates)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setDetail(null)
    setError(null)
    setLanguage(initialLanguage ?? prefsRef.current.cardLang)
    setCondition('NM')
    setVariantId('normal')
    setNotice(null)
    setBinderOpen(false)
    void getCardDetail(cardId)
      .then((next) => {
        if (!active) return
        setDetail(next)
        setVariantId(preferredVariant(next.variants)?.id ?? 'normal')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'No pude abrir la carta.')
      })
    return () => {
      active = false
    }
  }, [cardId, initialLanguage])

  useEffect(() => {
    let active = true
    setMarket(null)
    void getCardMarketSummary(cardId)
      .then((summary) => {
        if (active) setMarket(summary)
      })
      .catch(() => {
        if (active) setMarket(null)
      })
    return () => {
      active = false
    }
  }, [cardId])

  const selected =
    detail?.variants.find((item) => item.id === variantId) ?? preferredVariant(detail?.variants ?? [])
  const selectedUsd = selected?.tcgUsd ?? detail?.tcgUsd ?? null
  const quote: PriceQuote | null = detail
    ? calculateCardPrices({
        tcgUsd: selectedUsd,
        marketUsd: detail.priceSource === 'tcgcsv' ? selectedUsd : null,
        cmEur: selected?.cmEur ?? detail.cmEur,
        usdToMxn: fx.usdToMxn,
        eurToMxn: fx.eurToMxn,
        rarity: detail.rarity,
        condition,
        language,
      })
    : null
  const shown = quote ? presentLevels(quote, prefs.currency, fx.usdToMxn) : null

  const title =
    language === 'ES-LATAM' ? detail?.nameEs || detail?.nameEn || 'Carta' : detail?.nameEn || 'Carta'
  const caption = detail ? setCaption(language, detail) : null

  async function addSelectedCopy() {
    if (!detail) return
    if (!session) {
      onSignIn()
      return
    }
    setSavingCopy(true)
    setNotice(null)
    try {
      const binder = await addToActiveBinder({
        cardId: detail.id,
        language,
        condition,
        variant: selected?.id ?? variantId,
      })
      setNotice(`Sumada a ${binder.name}.`)
    } catch (reason: unknown) {
      setNotice(reason instanceof Error ? reason.message : 'No pude agregar la carta.')
    } finally {
      setSavingCopy(false)
    }
  }

  function addToTrade() {
    if (!detail || !quote) return
    add('give', {
      cardId: detail.id,
      name: title,
      setName: caption?.primary ?? detail.setName,
      numberLabel: detail.numberLabel,
      localId: detail.localId,
      variantId: selected?.id ?? variantId,
      variantLabel: variantLabel(selected?.id ?? variantId),
      language,
      condition,
      intercambio: quote.intercambio,
      imageUrl: detail.imageUrl ?? detail.imageFallbackUrl,
    })
    setNotice('Agregada.')
  }

  function publishListing() {
    if (!detail || !quote) return
    openPublish({
      cardId: detail.id,
      cardName: title,
      setName: caption?.primary ?? detail.setName,
      localId: detail.localId,
      officialImageUrl: detail.imageUrl ?? detail.imageFallbackUrl,
      language,
      condition,
      variant: selected?.id ?? variantId,
      binderCardId: null,
      suggested: {
        intercambio: quote.intercambio,
        efectivo: quote.efectivo,
        tienda: quote.tienda,
      },
    })
  }

  return (
    <section aria-label="Ficha de carta" className="pb-4">
      <div className="border-b border-line py-3">
        <button
          type="button"
          onClick={onClose}
          className="font-display text-sm tracking-wide text-muted uppercase"
        >
          ← Volver a resultados
        </button>
        <ActiveBinderBar placement="sheet" />
      </div>

        {error ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
        {!detail && !error ? <p className="py-3 font-mono text-xs text-muted">Abriendo ficha…</p> : null}

        {detail && quote ? (
          <>
          <div className="grid gap-4 py-4 md:grid-cols-[260px_minmax(0,1fr)] md:items-start">
            <HoloCard
              src={detail.imageUrl ?? detail.imageFallbackUrl ?? ''}
              alt={title}
              variant={selected?.id ?? variantId}
              rarity={detail.rarity}
              className="mx-auto aspect-[2.5/3.5] w-full max-w-[260px]"
            />
            <div>
              <div className="border-b border-line py-3">
                <h2 className="font-display text-4xl leading-none tracking-wide text-paper uppercase">{title}</h2>
                <table className="mt-3 w-full text-sm">
                  <tbody>
                    <SpecRow label="Expansión">
                      {caption?.primary || '—'}
                      {caption?.secondary ? <span className="mt-0.5 block text-[11px] text-muted">{caption.secondary}</span> : null}
                    </SpecRow>
                    <SpecRow label="Número">{detail.numberLabel || detail.localId || '—'}</SpecRow>
                    <SpecRow label="Rareza">{detail.rarity || '—'}</SpecRow>
                    <SpecRow label="Variante">{variantLabel(selected?.id ?? variantId)}</SpecRow>
                    <SpecRow label="Fuente de precio">{detail.priceSource === 'tcgcsv' ? 'TCGCSV' : 'TCGdex'}</SpecRow>
                  </tbody>
                </table>
              </div>

              <div className="space-y-4 border-b border-line py-4">
                <Field label="Idioma">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Idioma">
                    {(['ES-LATAM', 'EN'] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={language === item}
                        onClick={() => setLanguage(item)}
                        className={`rounded-lg px-3 py-1.5 font-display text-sm tracking-wide uppercase ${choiceClass(language === item)}`}
                        style={choiceStyle(language === item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </Field>

                <Field
                  label={
                    <span className="inline-flex items-center gap-2">
                      Condición
                      <ConditionGuideButton onClick={() => setGuideOpen(true)} />
                    </span>
                  }
                >
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Condición">
                    {CONDITIONS.map((item) => (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={condition === item}
                        onClick={() => setCondition(item)}
                        className={`rounded-lg px-3 py-1.5 font-mono text-[12px] ${choiceClass(condition === item)}`}
                        style={choiceStyle(condition === item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </Field>

                {detail.variants.length > 1 ? (
                  <Field label="Variante">
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Variante">
                      {detail.variants.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={variantId === item.id}
                          onClick={() => setVariantId(item.id)}
                          className={`rounded-lg px-3 py-1.5 font-mono text-[12px] ${choiceClass(variantId === item.id)}`}
                          style={choiceStyle(variantId === item.id)}
                        >
                          {variantLabel(item.id)}
                        </button>
                      ))}
                    </div>
                  </Field>
                ) : detail.variants.length === 1 && detail.declaredVariants.length > 0 ? (
                  <Field label="Variante">
                    <p className="font-mono text-[11px] tracking-wide text-muted">
                      Cotizada:{' '}
                      <span className="text-lime">{variantLabel(detail.variants[0]?.id ?? variantId)}</span>
                    </p>
                  </Field>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-line py-3">
                <p className="min-w-0 font-mono text-[11px] tracking-[0.14em] text-lime uppercase">
                  {quote.confidence ?? 'Sin referencia'}
                </p>
                <CurrencySelect value={prefs.currency} onChange={prefs.setCurrency} />
              </div>

              <dl className="grid grid-cols-3 border-b border-line">
                <PriceCell label="Intercambio" value={shown?.intercambio ?? null} currency={prefs.currency} />
                <PriceCell label="Efectivo" value={shown?.efectivo ?? null} currency={prefs.currency} />
                <PriceCell label="Tienda" value={shown?.tienda ?? null} currency={prefs.currency} />
              </dl>

              {quote.intercambio == null ? (
                <p className="py-3 text-sm text-muted">No hay precio de referencia para esta carta.</p>
              ) : null}

              {market && market.activeCount > 0 ? (
                <button
                  type="button"
                  onClick={() => requestBrowse({ cardId: detail.id, name: title })}
                  className="mt-3 flex w-full items-center justify-between gap-3 rounded-full border border-line px-3 py-2 text-left text-sm"
                >
                  <span>
                    🏪 {market.activeCount} {market.activeCount === 1 ? 'copia' : 'copias'} en Mercado
                    {market.minPriceMxn != null ? ` · desde ${formatMxn(market.minPriceMxn)} MXN` : ''} → Ver
                  </span>
                </button>
              ) : null}

              <div className="grid gap-2 py-4">
                <button
                  type="button"
                  disabled={savingCopy}
                  onClick={() => void addSelectedCopy()}
                  className="w-full rounded-lg bg-lime! py-2.5 font-display text-base font-bold tracking-wide text-black! uppercase disabled:opacity-60"
                >
                  {session ? '+ Agregar a carpeta' : 'Iniciar sesión con Google'}
                </button>
                <button
                  type="button"
                  onClick={() => setBinderOpen(true)}
                  className="w-full rounded-lg border! border-zinc-700! bg-zinc-900! py-2.5 font-display text-base tracking-wide uppercase hover:border-zinc-500!"
                >
                  Editar detalles
                </button>
                <button
                  type="button"
                  onClick={addToTrade}
                  className="w-full rounded-lg border! border-zinc-700! bg-zinc-900/70! py-2.5 font-display text-base tracking-wide uppercase hover:border-lime! hover:text-lime!"
                >
                  Agregar a intercambio
                </button>
                <button
                  type="button"
                  onClick={publishListing}
                  className="w-full rounded-lg py-2 font-display text-sm tracking-wide text-muted uppercase hover:text-lime!"
                >
                  Publicar en Mercado
                </button>
                {notice ? (
                  <p
                    className={`font-mono text-xs ${
                      notice.startsWith('Sumada') || notice.startsWith('Guardada') || notice.startsWith('Agregada')
                        ? 'text-lime'
                        : 'text-alert'
                    }`}
                  >
                    {notice}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <PriceMetrics />
          </>
        ) : null}
      <ConditionGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      {detail ? (
        <AddToBinderDialog
          open={binderOpen}
          session={session}
          onSignIn={onSignIn}
          onClose={() => setBinderOpen(false)}
          onSaved={(binderName) => {
            setNotice(`Guardada en ${binderName}.`)
            void reloadActiveBinder()
          }}
          cardId={detail.id}
          cardName={title}
          variants={detail.variants}
          initialLanguage={language}
          initialCondition={condition}
          initialVariant={selected?.id ?? variantId}
        />
      ) : null}
    </section>
  )
}

const CURRENCIES = ['MXN', 'USD'] as const satisfies readonly DisplayCurrency[]

function SpecRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr className="border-b border-line last:border-b-0">
      <th className="w-36 py-2 pr-3 text-left align-top font-mono text-[10px] font-medium tracking-wider text-muted uppercase">
        {label}
      </th>
      <td className="py-2 text-paper">{children}</td>
    </tr>
  )
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-[11px] tracking-wider text-zinc-400 uppercase">{label}</div>
      {children}
    </div>
  )
}

function CurrencySelect({
  value,
  onChange,
}: {
  value: DisplayCurrency
  onChange: (value: DisplayCurrency) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Moneda ${value}`}
        onClick={() => setOpen((current) => !current)}
        className="flex items-center gap-1 rounded-lg border! border-zinc-700! bg-zinc-900! px-2.5 py-1 font-display text-[12px] tracking-wide text-paper uppercase"
      >
        {value}
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label="Moneda"
          className="absolute right-0 z-20 mt-1 min-w-[5.5rem] rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-lg"
        >
          {CURRENCIES.map((option) => {
            const active = option === value
            return (
              <li key={option}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option)
                    setOpen(false)
                  }}
                  className={`block w-full px-3 py-1.5 text-left font-display text-[12px] tracking-wide uppercase ${
                    active ? 'text-lime' : 'text-paper hover:text-lime'
                  }`}
                >
                  {option}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

const HISTORY_RANGES = ['7D', '30D', '90D', '1A'] as const

function PriceMetrics() {
  const [range, setRange] = useState<(typeof HISTORY_RANGES)[number]>('30D')

  return (
    <section aria-label="Historial y métricas de precio" className="mt-6 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl tracking-wide uppercase">Historial y métricas de precio</h2>
        <div className="flex border border-line" role="group" aria-label="Rango del historial">
          {HISTORY_RANGES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={range === item}
              onClick={() => setRange(item)}
              className="px-3 py-1 font-mono text-[12px]"
              style={choiceStyle(range === item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-3 border border-line">
        <MetricCell label="Mínimo" />
        <MetricCell label="Máximo" />
        <MetricCell label="Tendencia" />
      </dl>
      <div className="mt-3 grid min-h-36 place-items-center border border-dashed border-line px-4 py-8 text-center">
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
          Gráfica {range} · Fase 2
        </p>
      </div>
    </section>
  )
}

function MetricCell({ label }: { label: string }) {
  return (
    <div className="border-r border-line px-2 py-3 last:border-r-0">
      <dt className="font-mono text-[10px] tracking-wider text-muted uppercase">{label}</dt>
      <dd className="mt-1 font-display text-2xl leading-none tracking-wide">—</dd>
    </div>
  )
}

function choiceClass(active: boolean): string {
  return active ? 'bg-lime font-bold text-ink' : 'bg-ink font-medium text-muted hover:text-paper'
}

function choiceStyle(active: boolean): { backgroundColor: string; color: string; fontWeight: number } {
  return active
    ? { backgroundColor: '#dff25a', color: '#101410', fontWeight: 700 }
    : { backgroundColor: '#101410', color: '#8b978c', fontWeight: 500 }
}

function PriceCell({
  label,
  value,
  currency,
}: {
  label: string
  value: number | null
  currency: DisplayCurrency
}) {
  const text =
    value == null
      ? '—'
      : new Intl.NumberFormat('es-MX', {
          style: 'currency',
          currency,
          maximumFractionDigits: currency === 'USD' ? 2 : 0,
          minimumFractionDigits: currency === 'USD' ? 2 : 0,
        }).format(value)
  return (
    <div className="border-r border-line px-2 py-3 last:border-r-0">
      <dt className="font-mono text-[10px] tracking-wider text-muted uppercase">{label}</dt>
      <dd className="mt-1 font-display text-2xl leading-none tracking-wide">{text}</dd>
    </div>
  )
}
