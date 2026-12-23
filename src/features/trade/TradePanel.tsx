import type { Session } from '@supabase/supabase-js'
import { useEffect, useRef, useState } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { useTrade, type TradeLine, type TradeSide } from '../../context/TradeContext'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { amountInCurrency, type CardCondition, type DisplayCurrency } from '../../engine/priceEngine'
import { currencyToMxn, type FxRates } from '../../services/fx'
import { CONDITIONS } from '../../lib/conditions'
import { pillStyle } from '../../lib/pillStyle'
import { resolveVariantId, variantLabel } from '../../services/cardVariants'
import { quoteVariant, useCardVariants } from '../../services/variantPrices'
import { listMyBinders, type BinderRow } from '../../services/binders'
import { closeTrade, type CloseTradeResult } from '../../services/trades'
import { getFxRates, peekFxRates } from '../../services/fx'
import { deleteTradeDraft, listTradeDrafts, saveTradeDraft } from '../../services/tradeDrafts'
import { TradeDrafts } from './TradeDrafts'
import { TradeHistory } from './TradeHistory'
import { CardImage } from '../search/CardImage'
import { TradeSources } from './TradeSources'
import { resolveTradeLineImages } from './tradeImages'
import { peso, tradeSideTotal } from './tradeTotals'

const PRESETS = [100, 85, 80, 70] as const

function shareOf(give: number, receive: number): number {
  const total = give + receive
  if (total <= 0) return 50
  return Math.max(0, Math.min(100, (give / total) * 100))
}

function isFairTrade(diff: number, give: number, receive: number): boolean {
  const gap = Math.abs(diff)
  const larger = Math.max(Math.abs(give), Math.abs(receive))
  return gap <= 20 || (larger > 0 && gap <= larger * 0.05)
}

function suggestDraftName(give: TradeLine[], receive: TradeLine[]): string {
  const lead = give[0]?.name || receive[0]?.name
  const date = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
  const name = lead ? `${lead} · ${date}` : `Cambio ${date}`
  return name.slice(0, 80)
}

export function TradePanel({ session, onSignIn }: { session: Session | null; onSignIn: () => void }) {
  const trade = useTrade()
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const [tab, setTab] = useState<'calculadora' | 'borradores' | 'historial'>('calculadora')
  const [draftCount, setDraftCount] = useState(0)
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null)
  const [draftOpen, setDraftOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftBusy, setDraftBusy] = useState(false)
  const [mobileSide, setMobileSide] = useState<TradeSide>('give')
  const [guideOpen, setGuideOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [fx, setFx] = useState<FxRates>(() => peekFxRates())
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void getFxRates().then((rates) => {
      if (live) setFx(rates)
    })
    return () => {
      live = false
    }
  }, [])

  const giveValue = tradeSideTotal(trade.give, trade.givePercent, trade.giveCashMxn)
  const receiveValue = tradeSideTotal(trade.receive, trade.receivePercent, trade.receiveCashMxn)
  const diff = receiveValue - giveValue
  const searchRef = useRef<HTMLInputElement>(null)
  const [addSide, setAddSide] = useState<TradeSide>('give')
  const resolvingImages = useRef(new Set<string>())
  const [imageTick, setImageTick] = useState(0)

  useEffect(() => {
    const missing = [...trade.give, ...trade.receive].filter(
      (line) => !line.imageUrl || (/assets\.tcgdex\.net/i.test(line.imageUrl) && /30th-c/i.test(line.cardId)),
    )
    for (const line of missing) {
      if (resolvingImages.current.has(line.cardId)) continue
      resolvingImages.current.add(line.cardId)
      void resolveTradeLineImages(line)
        .then((images) => {
          if (images?.imageUrl) {
            trade.fillImages(line.cardId, images.imageUrl, images.imageFallbackUrl)
            return
          }
          resolvingImages.current.delete(line.cardId)
          if (imageTick < 3) window.setTimeout(() => setImageTick((tick) => tick + 1), 700)
        })
        .catch(() => {
          resolvingImages.current.delete(line.cardId)
          if (imageTick < 3) window.setTimeout(() => setImageTick((tick) => tick + 1), 700)
        })
    }
  }, [trade, imageTick])

  function pointSearchAt(side: TradeSide) {
    setAddSide(side)
    setMobileSide(side)
    trade.beginPick(side)
    window.requestAnimationFrame(() => {
      searchRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      searchRef.current?.focus()
    })
  }
  const fair = isFairTrade(diff, giveValue, receiveValue)
  const gapLabel = money(Math.abs(diff))
  const gapBase = Math.max(Math.abs(giveValue), Math.abs(receiveValue), 1)
  const gapPercent = Math.round((Math.abs(diff) / gapBase) * 100)
  const signedGap = `${diff > 0 ? '+' : '-'}${gapLabel}${currency === 'MXN' ? ' MXN' : ''}`
  const statusText = fair ? 'Trato justo' : diff > 0 ? `${signedGap} a tu favor` : `${signedGap} en tu contra`
  const giveShare = shareOf(Math.max(giveValue, 0), Math.max(receiveValue, 0))
  const givePercentLabel = Math.round(giveShare)
  const receivePercentLabel = 100 - givePercentLabel
  const hasCards = trade.give.length + trade.receive.length > 0
  const canClear = hasCards || trade.giveCashMxn > 0 || trade.receiveCashMxn > 0

  function clearCalculator() {
    trade.clear()
    // Lo siguiente es un intercambio nuevo: cerrarlo no debe borrar el borrador que estaba cargado.
    setActiveDraftId(null)
    setDraftOpen(false)
    setNotice(null)
  }

  useEffect(() => {
    let live = true
    void listTradeDrafts(session?.user.id ?? null)
      .then((rows) => {
        if (live) setDraftCount(rows.length)
      })
      .catch(() => {
        if (live) setDraftCount(0)
      })
    return () => {
      live = false
    }
  }, [session?.user.id, tab])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  return (
    <section aria-label="Intercambio" className="py-3">
      <div className="flex max-w-full flex-wrap gap-1 rounded-full border border-line p-0.5" role="tablist" aria-label="Intercambio">
        {(
          [
            ['calculadora', 'Calculadora'],
            ['borradores', `Borradores (${draftCount})`],
            ['historial', 'Historial'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id)
              setNotice(null)
            }}
            className={`min-h-9 rounded-full px-3 py-1.5 text-xs sm:px-4 sm:text-sm ${
              tab === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {notice ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2">
          <p className="min-w-0 flex-1 text-sm text-paper">{notice}</p>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setNotice(null)}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:text-paper"
          >
            ×
          </button>
        </div>
      ) : null}

      {tab === 'historial' ? (
        session ? (
          <TradeHistory active={tab === 'historial'} />
        ) : (
          <SignedOut onSignIn={onSignIn} />
        )
      ) : tab === 'borradores' ? (
        <TradeDrafts
          session={session}
          onSignIn={onSignIn}
          onCount={setDraftCount}
          onLoaded={(draftId) => {
            setActiveDraftId(draftId)
            setTab('calculadora')
          }}
        />
      ) : (
        <>
          <div className="mt-4 rounded-2xl border border-line bg-surface px-3 py-4 sm:px-4" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-sm font-semibold tracking-tight text-paper">Balance del intercambio</p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                  fair ? 'bg-lime text-accent-fg' : diff > 0 ? 'border border-up text-up' : 'border border-down text-down'
                }`}
              >
                {fair ? 'Trato justo' : diff > 0 ? 'A tu favor' : 'En tu contra'}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <span className="h-2 w-2 rounded-full bg-lime" aria-hidden="true" />
                  Yo doy
                </p>
                <p className="mt-1 font-display text-2xl leading-none font-bold tracking-tight text-paper tabular-nums sm:text-3xl">
                  {money(giveValue)}
                </p>
              </div>
              <div className="text-right">
                <p className="flex items-center justify-end gap-1.5 text-xs text-muted">
                  Yo recibo
                  <span className="h-2 w-2 rounded-full bg-paper" aria-hidden="true" />
                </p>
                <p className="mt-1 font-display text-2xl leading-none font-bold tracking-tight text-paper tabular-nums sm:text-3xl">
                  {money(receiveValue)}
                </p>
              </div>
            </div>
            <div className="mt-3 flex h-3.5 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
              <span className="h-full bg-lime" style={{ width: `${giveShare}%` }} />
              <span className="h-full bg-paper/70" style={{ width: `${100 - giveShare}%` }} />
            </div>
            <p className="mt-1.5 flex justify-between text-[11px] text-muted tabular-nums">
              <span>{givePercentLabel}%</span>
              <span>{fair ? '0%' : `${gapPercent}% de diferencia`}</span>
              <span>{receivePercentLabel}%</span>
            </p>
            <p className={`mt-3 font-display text-base font-semibold tabular-nums ${fair ? 'text-up' : diff > 0 ? 'text-up' : 'text-down'}`}>
              {statusText}
            </p>
            {fair ? null : (
              <button
                type="button"
                onClick={() => {
                  if (giveValue > receiveValue) {
                    trade.setCash('receive', roundMoney(trade.receiveCashMxn + (giveValue - receiveValue)))
                  } else {
                    trade.setCash('give', roundMoney(trade.giveCashMxn + (receiveValue - giveValue)))
                  }
                }}
                className="mt-3 rounded-full border border-line px-3 py-1.5 text-xs text-paper hover:bg-subtle"
              >
                Igualar con efectivo
              </button>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase">Condiciones</p>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-2 text-[12px] text-muted">
                Guía
                <ConditionGuideButton label="Guía de cambios" onClick={() => setGuideOpen(true)} />
              </span>
              <button
                type="button"
                disabled={!canClear}
                onClick={clearCalculator}
                className="min-h-9 rounded-full border border-line px-3 py-1.5 text-xs text-paper hover:bg-subtle disabled:opacity-40"
              >
                Limpiar
              </button>
            </div>
          </div>

          <TradeSources
            session={session}
            onSignIn={onSignIn}
            side={addSide}
            onSide={setAddSide}
            searchRef={searchRef}
          />

          <div className="mt-4 flex border border-line md:hidden" role="tablist" aria-label="Lado del intercambio">
            {(
              [
                ['give', 'Yo doy'],
                ['receive', 'Yo recibo'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mobileSide === id}
                onClick={() => setMobileSide(id)}
                className="flex-1 py-2 text-sm font-semibold"
                style={pillStyle(mobileSide === id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <TradeColumn
              title="Yo doy"
              active={addSide === 'give'}
              hiddenOnMobile={mobileSide !== 'give'}
              lines={trade.give}
              percent={trade.givePercent}
              cashMxn={trade.giveCashMxn}
              total={giveValue}
              currency={currency}
              fx={fx}
              onCash={(value) => trade.setCash('give', value)}
              onAdd={() => pointSearchAt('give')}
              onPercent={(value) => trade.setPercent('give', value)}
              onQuantity={(key, quantity) => trade.setQuantity('give', key, quantity)}
              onCondition={(key, condition) => trade.setCondition('give', key, condition)}
              onVariant={(key, variantId, mxn) => trade.setVariant('give', key, variantId, mxn)}
              onMove={(key) => trade.move('give', key)}
              onRemove={(key) => trade.remove('give', key)}
            />
            <TradeColumn
              title="Yo recibo"
              active={addSide === 'receive'}
              hiddenOnMobile={mobileSide !== 'receive'}
              lines={trade.receive}
              percent={trade.receivePercent}
              cashMxn={trade.receiveCashMxn}
              total={receiveValue}
              currency={currency}
              fx={fx}
              onCash={(value) => trade.setCash('receive', value)}
              onAdd={() => pointSearchAt('receive')}
              onPercent={(value) => trade.setPercent('receive', value)}
              onQuantity={(key, quantity) => trade.setQuantity('receive', key, quantity)}
              onCondition={(key, condition) => trade.setCondition('receive', key, condition)}
              onVariant={(key, variantId, mxn) => trade.setVariant('receive', key, variantId, mxn)}
              onMove={(key) => trade.move('receive', key)}
              onRemove={(key) => trade.remove('receive', key)}
            />
          </div>

          {draftOpen ? (
            <form
              className="mt-4 flex flex-col gap-2 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault()
                void (async () => {
                  setDraftBusy(true)
                  setNotice(null)
                  try {
                    const saved = await saveTradeDraft(session?.user.id ?? null, draftName, {
                      give: trade.give,
                      receive: trade.receive,
                      givePercent: trade.givePercent,
                      receivePercent: trade.receivePercent,
                      cashDiffMxn: trade.cashDiffMxn,
                      giveCashMxn: trade.giveCashMxn,
                      receiveCashMxn: trade.receiveCashMxn,
                    })
                    setActiveDraftId(saved.id)
                    setDraftCount((count) => count + 1)
                    setDraftOpen(false)
                    setNotice(`Borrador “${saved.name}” guardado.`)
                  } catch (reason) {
                    setNotice(reason instanceof Error ? reason.message : 'No pude guardar el borrador.')
                  } finally {
                    setDraftBusy(false)
                  }
                })()
              }}
            >
              <input
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                maxLength={80}
                aria-label="Nombre del borrador"
                className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-paper outline-none"
              />
              <button
                type="submit"
                disabled={draftBusy}
                className="h-10 rounded-full bg-lime px-4 text-sm font-semibold text-accent-fg disabled:opacity-40"
              >
                Guardar
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={!hasCards}
              onClick={() => {
                setDraftName(suggestDraftName(trade.give, trade.receive))
                setDraftOpen(true)
              }}
              className="mt-4 rounded-full border border-line px-4 py-2 text-sm text-paper hover:bg-subtle disabled:opacity-40"
            >
              Guardar borrador
            </button>
          )}

          <button
            type="button"
            disabled={!hasCards}
            onClick={() => {
              if (!session) {
                onSignIn()
                return
              }
              setCloseOpen(true)
            }}
            className="mt-3 w-full rounded-lg bg-lime! py-2.5 font-display text-base font-bold tracking-wide text-accent-fg uppercase disabled:opacity-40"
          >
            Guardar / Cerrar intercambio
          </button>
        </>
      )}

      <ConditionGuideModal usage open={guideOpen} onClose={() => setGuideOpen(false)} />
      {closeOpen ? (
        <CloseTradeDialog
          session={session}
          giveTotal={giveValue}
          receiveTotal={receiveValue}
          onClose={() => setCloseOpen(false)}
          onSaved={(result, warning) => {
            const draftId = activeDraftId
            const userId = session?.user.id ?? null
            setCloseOpen(false)
            setActiveDraftId(null)
            trade.clear()
            setTab('historial')
            if (draftId && userId) {
              void deleteTradeDraft(userId, draftId).then(() => setDraftCount((count) => Math.max(0, count - 1)))
            } else if (draftId) {
              void deleteTradeDraft(null, draftId).then(() => setDraftCount((count) => Math.max(0, count - 1)))
            }
            setNotice(
              warning ??
                (result.giveNotInBinder > 0
                  ? 'Intercambio guardado. Algunas cartas de Yo doy no estaban en la carpeta.'
                  : 'Intercambio guardado.'),
            )
          }}
        />
      ) : null}
    </section>
  )
}

function SignedOut({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="py-6">
      <p className="text-sm text-muted">Inicia sesión para ver tus intercambios cerrados.</p>
      <button
        type="button"
        onClick={onSignIn}
        className="mt-3 rounded-lg bg-lime! px-3 py-2 font-display text-sm font-bold tracking-wide text-accent-fg uppercase"
      >
        Iniciar sesión con Google
      </button>
    </div>
  )
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

function SideCashField({
  cashMxn,
  currency,
  fx,
  onChange,
}: {
  cashMxn: number
  currency: DisplayCurrency
  fx: FxRates
  onChange: (mxn: number) => void
}) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (focused) return
    if (cashMxn === 0) {
      setText('')
      return
    }
    const shown = roundMoney(amountInCurrency(cashMxn, currency, fx) ?? 0)
    setText(String(shown))
  }, [cashMxn, currency, fx, focused])

  return (
    <label className="block px-3 py-2">
      <span className="text-xs text-muted">+ Efectivo ({currency})</span>
      <input
        inputMode="decimal"
        min={0}
        value={text}
        placeholder="0"
        aria-label={`Efectivo en ${currency}`}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const cleaned = event.target.value.replace(',', '.').replace(/[^\d.]/g, '')
          const [whole, ...rest] = cleaned.split('.')
          const next = rest.length > 0 ? `${whole}.${rest.join('')}` : whole
          setText(next)
          if (!next || next === '.') {
            onChange(0)
            return
          }
          const numeric = Number(next)
          if (!Number.isFinite(numeric) || numeric < 0) return
          onChange(roundMoney(currencyToMxn(numeric, currency, fx)))
        }}
        className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-paper tabular-nums outline-none"
      />
    </label>
  )
}

function TradeColumn({
  title,
  active,
  hiddenOnMobile,
  lines,
  percent,
  cashMxn,
  total,
  currency,
  fx,
  onCash,
  onAdd,
  onPercent,
  onQuantity,
  onCondition,
  onVariant,
  onMove,
  onRemove,
}: {
  title: string
  active: boolean
  hiddenOnMobile: boolean
  lines: TradeLine[]
  percent: number
  cashMxn: number
  total: number
  currency: DisplayCurrency
  fx: FxRates
  onCash: (mxn: number) => void
  onAdd: () => void
  onPercent: (value: number) => void
  onQuantity: (key: string, quantity: number) => void
  onCondition: (key: string, condition: CardCondition) => void
  onVariant: (key: string, variantId: string, intercambio: number | null) => void
  onMove: (key: string) => void
  onRemove: (key: string) => void
}) {
  const money = useFormatMoney()
  return (
    <div
      className={`rounded-2xl border bg-surface ${active ? 'border-lime' : 'border-line'} ${hiddenOnMobile ? 'hidden md:block' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-3">
        <h2 className="text-base font-semibold text-paper">{title}</h2>
        <p className="text-sm font-semibold text-paper tabular-nums">{money(total)}</p>
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pt-2">
        <button
          type="button"
          onClick={onAdd}
          className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-paper hover:bg-subtle"
        >
          + Agregar carta
        </button>
        {active ? <span className="text-[11px] text-accent-text">Recibe cartas</span> : null}
      </div>
      <SideCashField cashMxn={cashMxn} currency={currency} fx={fx} onChange={onCash} />
      <PercentPicker value={percent} onChange={onPercent} />
      {lines.length === 0 ? <p className="px-3 py-4 text-sm text-muted">Sin cartas.</p> : null}
      <ul className="divide-y divide-line">
        {lines.map((line) => (
          <li key={line.key} className="flex gap-3 px-3 py-3">
            <CardImage
              src={line.imageUrl}
              fallbackSrc={line.imageFallbackUrl}
              imageMarket={line.imageFallbackUrl || line.imageUrl}
              lang={line.language}
              name={line.name}
              number={line.numberLabel}
              className="h-14 w-10 shrink-0 rounded-md object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-paper">
                <span className="truncate">{line.name}</span>
                <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  {line.language}
                </span>
              </p>
              <p className="mt-1 font-mono text-[11px] text-muted">
                {line.numberLabel || '—'} · {line.variantLabel}
                {line.binderCardId ? ' · carpeta' : ''}
                {line.photos.length > 0 ? ' · con fotos' : ''}
              </p>
              <p className="mt-1 text-sm tabular-nums">
                {line.intercambio == null ? 'Sin precio' : money(peso(line.intercambio))}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={`Bajar cantidad de ${line.name}`}
                  disabled={line.quantity <= 1}
                  onClick={() => onQuantity(line.key, line.quantity - 1)}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line text-base disabled:opacity-40"
                >
                  −
                </button>
                <span className="min-w-5 text-center font-mono text-sm tabular-nums">{line.quantity}</span>
                <button
                  type="button"
                  aria-label={`Subir cantidad de ${line.name}`}
                  onClick={() => onQuantity(line.key, line.quantity + 1)}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line text-base"
                >
                  +
                </button>
                <select
                  aria-label={`Condición de ${line.name}`}
                  value={line.condition}
                  onChange={(event) => onCondition(line.key, event.target.value as CardCondition)}
                  className="rounded-lg border border-line bg-subtle px-2 py-1 font-mono text-[12px] text-paper"
                >
                  {CONDITIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <LineVariant line={line} fx={fx} onChange={(id, mxn) => onVariant(line.key, id, mxn)} />
                <button
                  type="button"
                  aria-label={`Mover ${line.name} al otro lado`}
                  onClick={() => onMove(line.key)}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line text-sm text-paper"
                >
                  ⇄
                </button>
                <button
                  type="button"
                  title="Quitar carta"
                  aria-label={`Quitar ${line.name}`}
                  onClick={() => onRemove(line.key)}
                  className="grid h-8 w-8 place-items-center rounded-full border border-line bg-subtle text-sm font-semibold text-paper transition-colors hover:border-down hover:bg-down/10 hover:text-down"
                >
                  ×
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Selector con las variantes de la carta. Si solo hay una, ya está escrita junto al número. */
function LineVariant({
  line,
  fx,
  onChange,
}: {
  line: TradeLine
  fx: FxRates
  onChange: (variantId: string, intercambio: number | null) => void
}) {
  const known = useCardVariants(line.cardId)
  if (!known || known.variants.length < 2) return null
  const active = resolveVariantId(line.variantId, known.variants)
  const listed = known.variants.some((variant) => variant.id === active)
  return (
    <select
      aria-label={`Variante de ${line.name}`}
      value={active}
      onChange={(event) => {
        const next = known.variants.find((variant) => variant.id === event.target.value)
        if (!next) return
        const quote = quoteVariant(next, { rarity: known.rarity, condition: line.condition, language: line.language, fx })
        onChange(next.id, quote.intercambio)
      }}
      className="max-w-36 rounded-lg border border-line bg-subtle px-2 py-1 text-[12px] text-paper"
    >
      {listed ? null : <option value={active}>{variantLabel(active)}</option>}
      {known.variants.map((variant) => (
        <option key={variant.id} value={variant.id}>
          {variantLabel(variant.id)}
        </option>
      ))}
    </select>
  )
}

function PercentPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const preset = (PRESETS as readonly number[]).includes(value)
  const [customOn, setCustomOn] = useState(!preset)
  const [custom, setCustom] = useState(preset ? '' : String(value))

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 py-2">
      {PRESETS.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={!customOn && value === item}
          onClick={() => {
            setCustomOn(false)
            onChange(item)
          }}
          className="rounded-lg px-2 py-1 font-mono text-[11px]"
          style={pillStyle(!customOn && value === item)}
        >
          {item}%
        </button>
      ))}
      <button
        type="button"
        aria-pressed={customOn}
        onClick={() => setCustomOn(true)}
        className="rounded-lg px-2 py-1 font-mono text-[11px]"
        style={pillStyle(customOn)}
      >
        Otro
      </button>
      {customOn ? (
        <input
          inputMode="decimal"
          aria-label="Porcentaje personalizado"
          value={custom}
          onChange={(event) => {
            const next = event.target.value
            setCustom(next)
            const numeric = Number(next.replace(',', '.'))
            if (Number.isFinite(numeric) && numeric > 0 && numeric <= 200) onChange(numeric)
          }}
          className="w-16 border border-line bg-ink px-2 py-1 font-mono text-[12px] text-paper outline-none"
        />
      ) : null}
    </div>
  )
}

function CloseTradeDialog({
  session,
  giveTotal,
  receiveTotal,
  onClose,
  onSaved,
}: {
  session: Session | null
  giveTotal: number
  receiveTotal: number
  onClose: () => void
  onSaved: (result: CloseTradeResult, warning?: string) => void
}) {
  const trade = useTrade()
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [sync, setSync] = useState(false)
  const [binders, setBinders] = useState<BinderRow[]>([])
  const [binderId, setBinderId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!sync || !session) return
    let live = true
    void listMyBinders()
      .then((rows) => {
        if (!live) return
        setBinders(rows)
        setBinderId((current) => current || rows[0]?.id || '')
      })
      .catch((reason: unknown) => {
        if (!live) return
        setError(reason instanceof Error ? reason.message : 'No pude cargar las carpetas.')
      })
    return () => {
      live = false
    }
  }, [sync, session])

  async function confirm() {
    if (!session) return
    if (sync && !binderId) {
      setError('Elige la carpeta que se va a actualizar.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const items = [
        ...trade.give.map((line) => ({ line, side: 'give' as const })),
        ...trade.receive.map((line) => ({ line, side: 'receive' as const })),
      ]
      const result = await closeTrade({
        counterpartyName: name.trim() || null,
        givePercent: trade.givePercent,
        receivePercent: trade.receivePercent,
        giveTotalMxn: giveTotal,
        receiveTotalMxn: receiveTotal,
        cashDiffMxn: peso(trade.receiveCashMxn) - peso(trade.giveCashMxn),
        currencyDisplay: currency,
        notes: notes.trim() || null,
        syncedBinderId: sync ? binderId : null,
        items: items.map(({ line, side }) => ({
          side,
          cardId: line.cardId,
          cardName: line.name,
          setName: line.setName || null,
          imageUrl: line.imageUrl,
          language: line.language,
          condition: line.condition,
          variant: line.variantId,
          quantity: line.quantity,
          unitValueMxn: peso(line.intercambio ?? 0),
          binderCardId: line.binderCardId,
          photos: line.photos,
        })),
      })
      onSaved(result)
    } catch (reason: unknown) {
      const message = reason instanceof Error ? reason.message : 'No pude guardar el intercambio.'
      if (message.startsWith('El intercambio quedó guardado')) {
        onSaved({ tradeId: '', giveNotInBinder: 0 }, message)
        return
      }
      setError(message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-trade-title"
        className="relative z-10 max-h-[88dvh] w-full max-w-md overflow-y-auto border border-line bg-ink px-4 py-4 sm:mx-4"
        onSubmit={(event) => {
          event.preventDefault()
          void confirm()
        }}
      >
        <h2 id="close-trade-title" className="font-display text-2xl tracking-wide uppercase">
          Cerrar intercambio
        </h2>
        <p className="mt-1 text-sm text-muted">
          Yo doy {money(giveTotal)} · Yo recibo {money(receiveTotal)}
        </p>
        <label className="mt-4 block text-[11px] tracking-wider text-zinc-400 uppercase">
          ¿Con quién fue el trato?
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            className="mt-1 w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
          />
        </label>
        <p className="mt-3 font-mono text-[11px] text-muted">
          Efectivo: tú das {money(trade.giveCashMxn)} · la otra persona da {money(trade.receiveCashMxn)}.
        </p>
        <label className="mt-3 block text-[11px] tracking-wider text-zinc-400 uppercase">
          Nota opcional
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            rows={3}
            className="mt-1 w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
          />
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={sync} onChange={(event) => setSync(event.target.checked)} className="mt-1" />
          Actualizar Mi Carpeta automáticamente
        </label>
        {sync ? (
          <label className="mt-2 block text-[11px] tracking-wider text-zinc-400 uppercase">
            Carpeta destino
            <select
              value={binderId}
              onChange={(event) => setBinderId(event.target.value)}
              className="mt-1 w-full border border-line bg-ink px-2 py-2 text-base text-paper"
            >
              {binders.length === 0 ? <option value="">Sin carpetas</option> : null}
              {binders.map((binder) => (
                <option key={binder.id} value={binder.id}>
                  {binder.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="border border-line py-2 font-display tracking-wide uppercase">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-lime! py-2 font-display font-bold tracking-wide text-accent-fg uppercase disabled:opacity-60"
          >
            {busy ? 'Guardando…' : 'Confirmar'}
          </button>
        </div>
      </form>
    </div>
  )
}
