import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { useTrade, type TradeLine, type TradeSide } from '../../context/TradeContext'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { amountInCurrency, type CardCondition } from '../../engine/priceEngine'
import { CONDITIONS } from '../../lib/conditions'
import { listMyBinders, type BinderRow } from '../../services/binders'
import { closeTrade, type CloseTradeResult } from '../../services/trades'
import { getFxRates } from '../../services/fx'
import { TradeHistory } from './TradeHistory'
import { TradeSources } from './TradeSources'

const PRESETS = [100, 85, 80, 70] as const

function rawTotal(lines: TradeLine[]): number {
  return lines.reduce((sum, line) => sum + (line.intercambio ?? 0) * line.quantity, 0)
}

function adjusted(lines: TradeLine[], percent: number): number {
  return Math.round(rawTotal(lines) * percent) / 100
}

function pillStyle(active: boolean): { backgroundColor: string; color: string; fontWeight: number } {
  return active
    ? { backgroundColor: '#dff25a', color: '#101410', fontWeight: 700 }
    : { backgroundColor: '#101410', color: '#8b978c', fontWeight: 500 }
}

export function TradePanel({ session, onSignIn }: { session: Session | null; onSignIn: () => void }) {
  const trade = useTrade()
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const [tab, setTab] = useState<'calculadora' | 'historial'>('calculadora')
  const [mobileSide, setMobileSide] = useState<TradeSide>('give')
  const [guideOpen, setGuideOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [usdToMxn, setUsdToMxn] = useState(20)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void getFxRates().then((rates) => {
      if (live) setUsdToMxn(rates.usdToMxn)
    })
    return () => {
      live = false
    }
  }, [])

  const giveValue = adjusted(trade.give, trade.givePercent)
  const receiveCards = adjusted(trade.receive, trade.receivePercent)
  const receiveValue = receiveCards + trade.cashDiffMxn
  const diff = receiveValue - giveValue
  const scale = Math.max(Math.abs(giveValue), Math.abs(receiveValue), 1)
  const even = Math.abs(diff) <= scale * 0.05
  const badge = even ? 'Trato parejo' : diff > 0 ? 'Te deben diferencia' : 'Tú pones diferencia'
  const hasCards = trade.give.length + trade.receive.length > 0

  return (
    <section aria-label="Intercambio" className="py-3">
      <div className="flex border border-line" role="tablist" aria-label="Intercambio">
        {(
          [
            ['calculadora', 'Calculadora'],
            ['historial', 'Historial'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className="flex-1 py-2 font-display text-sm tracking-wide uppercase"
            style={pillStyle(tab === id)}
          >
            {label}
          </button>
        ))}
      </div>
      {notice ? <p className="mt-3 font-mono text-xs text-lime">{notice}</p> : null}

      {tab === 'historial' ? (
        session ? (
          <TradeHistory active={tab === 'historial'} />
        ) : (
          <SignedOut onSignIn={onSignIn} />
        )
      ) : (
        <>
          <div className="mt-4 border border-line px-3 py-3" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Balance</p>
              <span className="rounded-full bg-lime px-2 py-0.5 font-display text-[12px] font-bold tracking-wide text-ink uppercase">
                {badge}
              </span>
            </div>
            <p className="mt-1 font-display text-4xl leading-none tracking-wide">{money(diff)}</p>
            <p className="mt-2 font-mono text-[11px] text-lime">
              Yo doy {money(giveValue)} · Yo recibo {money(receiveCards)}
              {trade.cashDiffMxn === 0
                ? ''
                : trade.cashDiffMxn > 0
                  ? ` · recibes ${money(trade.cashDiffMxn)}`
                  : ` · das ${money(Math.abs(trade.cashDiffMxn))}`}
            </p>
            <p className="mt-1 text-[12px] text-muted">Parejo si la diferencia queda dentro de ±5%.</p>
            <CashField
              cashDiffMxn={trade.cashDiffMxn}
              currency={currency}
              usdToMxn={usdToMxn}
              onChange={trade.setCashDiff}
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase">Condiciones</p>
            <span className="inline-flex items-center gap-2 text-[12px] text-muted">
              Guía
              <ConditionGuideButton onClick={() => setGuideOpen(true)} />
            </span>
          </div>

          <TradeSources session={session} onSignIn={onSignIn} />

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
                className="flex-1 py-2 font-display text-sm tracking-wide uppercase"
                style={pillStyle(mobileSide === id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <TradeColumn
              title="Yo doy"
              side="give"
              hiddenOnMobile={mobileSide !== 'give'}
              lines={trade.give}
              percent={trade.givePercent}
              total={giveValue}
              onPercent={(value) => trade.setPercent('give', value)}
              onQuantity={(key, quantity) => trade.setQuantity('give', key, quantity)}
              onCondition={(key, condition) => trade.setCondition('give', key, condition)}
              onMove={(key) => trade.move('give', key)}
              onRemove={(key) => trade.remove('give', key)}
            />
            <TradeColumn
              title="Yo recibo"
              side="receive"
              hiddenOnMobile={mobileSide !== 'receive'}
              lines={trade.receive}
              percent={trade.receivePercent}
              total={receiveValue - trade.cashDiffMxn}
              onPercent={(value) => trade.setPercent('receive', value)}
              onQuantity={(key, quantity) => trade.setQuantity('receive', key, quantity)}
              onCondition={(key, condition) => trade.setCondition('receive', key, condition)}
              onMove={(key) => trade.move('receive', key)}
              onRemove={(key) => trade.remove('receive', key)}
            />
          </div>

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
            className="mt-4 w-full rounded-lg bg-lime! py-2.5 font-display text-base font-bold tracking-wide text-black! uppercase disabled:opacity-40"
          >
            Guardar / Cerrar intercambio
          </button>
        </>
      )}

      <ConditionGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      {closeOpen ? (
        <CloseTradeDialog
          session={session}
          giveTotal={giveValue}
          receiveTotal={receiveCards}
          onClose={() => setCloseOpen(false)}
          onSaved={(result, warning) => {
            setCloseOpen(false)
            trade.clear()
            setTab('historial')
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
        className="mt-3 rounded-lg bg-lime! px-3 py-2 font-display text-sm font-bold tracking-wide text-black! uppercase"
      >
        Iniciar sesión con Google
      </button>
    </div>
  )
}

function CashField({
  cashDiffMxn,
  currency,
  usdToMxn,
  onChange,
}: {
  cashDiffMxn: number
  currency: 'MXN' | 'USD'
  usdToMxn: number
  onChange: (mxn: number) => void
}) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (focused) return
    if (cashDiffMxn === 0) {
      setText('')
      return
    }
    const shown = amountInCurrency(cashDiffMxn, currency, usdToMxn) ?? 0
    setText(String(shown))
  }, [cashDiffMxn, currency, usdToMxn, focused])

  return (
    <label className="mt-3 block">
      <span className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase">
        Efectivo de diferencia ({currency === 'USD' ? '-$ / +$ USD' : '-$ / +$ MXN'})
      </span>
      <input
        inputMode="decimal"
        value={text}
        placeholder={currency === 'USD' ? '+$ USD recibes, -$ das' : '+$ MXN recibes, -$ das'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          const trimmed = next.trim().replace(',', '.')
          if (!trimmed || trimmed === '+' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
            onChange(0)
            return
          }
          const numeric = Number(trimmed)
          if (!Number.isFinite(numeric)) return
          const mxn = currency === 'USD' ? numeric * usdToMxn : numeric
          onChange(mxn)
        }}
        className="mt-1 w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
      />
    </label>
  )
}

function TradeColumn({
  title,
  side,
  hiddenOnMobile,
  lines,
  percent,
  total,
  onPercent,
  onQuantity,
  onCondition,
  onMove,
  onRemove,
}: {
  title: string
  side: TradeSide
  hiddenOnMobile: boolean
  lines: TradeLine[]
  percent: number
  total: number
  onPercent: (value: number) => void
  onQuantity: (key: string, quantity: number) => void
  onCondition: (key: string, condition: CardCondition) => void
  onMove: (key: string) => void
  onRemove: (key: string) => void
}) {
  const money = useFormatMoney()
  return (
    <div className={`border border-line ${hiddenOnMobile ? 'hidden md:block' : ''}`}>
      <div className="flex items-end justify-between gap-2 border-b border-line px-3 py-2">
        <h2 className="font-display text-2xl tracking-wide uppercase">{title}</h2>
        <p className="font-mono text-sm text-lime">{money(total)}</p>
      </div>
      <PercentPicker value={percent} onChange={onPercent} />
      {lines.length === 0 ? <p className="px-3 py-4 text-sm text-muted">Sin cartas.</p> : null}
      <ul className="divide-y divide-line">
        {lines.map((line) => (
          <li key={line.key} className="px-3 py-3">
            <p className="truncate font-display text-xl leading-none tracking-wide uppercase">{line.name}</p>
            <p className="mt-1 font-mono text-[11px] text-muted">
              {line.numberLabel || '—'} · {line.language} · {line.variantLabel}
              {line.binderCardId ? ' · carpeta' : ''}
              {line.photos.length > 0 ? ' · con fotos' : ''}
            </p>
            <p className="mt-1 text-sm">
              {line.intercambio == null ? 'Sin precio' : money(line.intercambio)} × {line.quantity}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label={`Bajar cantidad de ${line.name}`}
                disabled={line.quantity <= 1}
                onClick={() => onQuantity(line.key, line.quantity - 1)}
                className="h-9 w-9 border border-line font-display text-lg disabled:opacity-40"
              >
                −
              </button>
              <span className="min-w-6 text-center font-mono text-sm">{line.quantity}</span>
              <button
                type="button"
                aria-label={`Subir cantidad de ${line.name}`}
                onClick={() => onQuantity(line.key, line.quantity + 1)}
                className="h-9 w-9 border border-line font-display text-lg"
              >
                +
              </button>
              <select
                aria-label={`Condición de ${line.name}`}
                value={line.condition}
                onChange={(event) => onCondition(line.key, event.target.value as CardCondition)}
                className="border border-line bg-ink px-2 py-1 font-mono text-[12px] text-paper"
              >
                {CONDITIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onMove(line.key)}
                className="border border-line px-2 py-1 font-display text-sm uppercase"
              >
                {side === 'give' ? 'A yo recibo' : 'A yo doy'}
              </button>
              <button
                type="button"
                onClick={() => onRemove(line.key)}
                className="border border-line px-2 py-1 font-display text-sm uppercase"
              >
                Quitar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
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
        giveTotalMxn: Math.round(giveTotal * 100) / 100,
        receiveTotalMxn: Math.round(receiveTotal * 100) / 100,
        cashDiffMxn: Math.round(trade.cashDiffMxn * 100) / 100,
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
          unitValueMxn: line.intercambio ?? 0,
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
          Yo doy {money(giveTotal)} · Yo recibo {money(receiveTotal)} · Efectivo {money(trade.cashDiffMxn)}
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
          Efectivo de diferencia: {money(trade.cashDiffMxn)} ({currency}). Positivo: tú recibes. Negativo: tú das.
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
            className="rounded-lg bg-lime! py-2 font-display font-bold tracking-wide text-black! uppercase disabled:opacity-60"
          >
            {busy ? 'Guardando…' : 'Confirmar'}
          </button>
        </div>
      </form>
    </div>
  )
}
