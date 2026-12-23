import { useEffect, useState } from 'react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { getFxRates } from '../../services/fx'
import { nameWithVariant } from '../../services/cardVariants'
import { listMyTrades, type ClosedTrade } from '../../services/trades'
import { CardImage } from '../search/CardImage'
import { downloadTradePng, tradeShareText } from './shareTrade'
import { peso } from './tradeTotals'

/** Diferencias de hasta 20 pesos cuentan como trato justo. */
const FAIR_GAP_MXN = 20

type Outcome = 'win' | 'loss' | 'fair'

const OUTCOME: Record<Outcome, { label: string; text: string; dot: string }> = {
  win: { label: 'A tu favor', text: 'text-up', dot: 'bg-up' },
  loss: { label: 'En tu contra', text: 'text-down', dot: 'bg-down' },
  fair: { label: 'Trato justo', text: 'text-paper', dot: 'bg-muted' },
}

function tradeDiff(trade: ClosedTrade): number {
  return peso(trade.receiveTotalMxn) - peso(trade.giveTotalMxn)
}

function outcomeOf(diff: number): Outcome {
  if (Math.abs(diff) <= FAIR_GAP_MXN) return 'fair'
  return diff > 0 ? 'win' : 'loss'
}

function signed(diff: number, money: (mxn: number) => string): string {
  if (diff === 0) return money(0)
  return `${diff > 0 ? '+' : '-'}${money(Math.abs(diff))}`
}

function HistorySummary({ trades }: { trades: ClosedTrade[] }) {
  const money = useFormatMoney()
  const diffs = trades.map(tradeDiff)
  const total = diffs.reduce((sum, diff) => sum + diff, 0)
  const count = (outcome: Outcome) => diffs.filter((diff) => outcomeOf(diff) === outcome).length

  return (
    <section className="mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 rounded-2xl border border-line bg-surface p-4">
      <div>
        <p className="text-xs text-muted">
          Balance de {trades.length} {trades.length === 1 ? 'intercambio' : 'intercambios'}
        </p>
        <p className={`mt-1 font-display text-2xl font-bold tracking-tight tabular-nums ${OUTCOME[outcomeOf(total)].text}`}>
          {signed(total, money)}
        </p>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        {(['win', 'fair', 'loss'] as const).map((outcome) => (
          <li key={outcome} className="flex items-center gap-1.5">
            <OutcomeDot outcome={outcome} />
            {OUTCOME[outcome].label}
            <span className="font-semibold text-paper tabular-nums">{count(outcome)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function OutcomeDot({ outcome }: { outcome: Outcome }) {
  return <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${OUTCOME[outcome].dot}`} />
}

export function TradeHistory({ active }: { active: boolean }) {
  const [trades, setTrades] = useState<ClosedTrade[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [usdToMxn, setUsdToMxn] = useState(20)

  useEffect(() => {
    let live = true
    void getFxRates().then((rates) => {
      if (live) setUsdToMxn(rates.usdToMxn)
    })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!active) return
    let live = true
    setError(null)
    void listMyTrades()
      .then((rows) => {
        if (live) setTrades(rows)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setTrades([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar el historial.')
      })
    return () => {
      live = false
    }
  }, [active])

  async function copy(trade: ClosedTrade) {
    const text = tradeShareText(trade, usdToMxn)
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Resumen copiado.')
    } catch {
      setNotice('No pude copiarlo. Selecciona el texto del detalle.')
    }
  }

  if (trades == null && !error) {
    return <p className="py-4 font-mono text-xs text-muted">Cargando historial…</p>
  }

  return (
    <div className="py-3">
      {error ? <p className="font-mono text-xs text-alert">{error}</p> : null}
      {notice ? <p className="mb-3 text-sm text-accent-text">{notice}</p> : null}
      {trades && trades.length === 0 && !error ? (
        <p className="py-4 text-sm text-muted">Todavía no hay intercambios cerrados.</p>
      ) : null}
      {trades && trades.length > 0 ? <HistorySummary trades={trades} /> : null}
      <ul className="grid gap-3">
        {(trades ?? []).map((trade) => (
          <li key={trade.id}>
            <TradeReceipt
              trade={trade}
              usdToMxn={usdToMxn}
              onCopy={() => void copy(trade)}
              onPng={() => {
                try {
                  downloadTradePng(trade, usdToMxn)
                } catch (reason: unknown) {
                  setNotice(reason instanceof Error ? reason.message : 'No pude exportar la imagen.')
                }
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

function TradeReceipt({
  trade,
  usdToMxn,
  onCopy,
  onPng,
}: {
  trade: ClosedTrade
  usdToMxn: number
  onCopy: () => void
  onPng: () => void
}) {
  const money = useFormatMoney()
  const gave = trade.items.filter((item) => item.side === 'give')
  const got = trade.items.filter((item) => item.side === 'receive')
  const when = new Date(trade.createdAt)
  const date = Number.isNaN(when.getTime())
    ? '—'
    : when.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
  const diff = tradeDiff(trade)
  const outcome = outcomeOf(diff)
  const giveCash = trade.cashDiffMxn < 0 ? Math.abs(trade.cashDiffMxn) : 0
  const receiveCash = trade.cashDiffMxn > 0 ? trade.cashDiffMxn : 0

  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-semibold tracking-tight text-paper">
            {trade.counterpartyName?.trim() || 'Sin nombre'}
          </p>
          <p className="mt-1 text-xs text-muted">{date}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onCopy}
            className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-paper hover:bg-subtle"
          >
            Compartir resumen
          </button>
          <button
            type="button"
            onClick={onPng}
            className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-paper hover:bg-subtle"
          >
            Exportar PNG
          </button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-paper">
          <OutcomeDot outcome={outcome} />
          {OUTCOME[outcome].label}
        </span>
        <p className={`ml-auto font-display text-lg font-semibold tracking-tight tabular-nums sm:order-last ${OUTCOME[outcome].text}`}>
          {signed(diff, money)}
        </p>
        <p className="w-full text-xs text-muted tabular-nums sm:w-auto">
          Diste {money(trade.giveTotalMxn)} → Recibiste {money(trade.receiveTotalMxn)}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <ReceiptSide title="Yo di" items={gave} cashMxn={giveCash} totalMxn={trade.giveTotalMxn} percent={trade.givePercent} />
        <ReceiptSide title="Yo recibí" items={got} cashMxn={receiveCash} totalMxn={trade.receiveTotalMxn} percent={trade.receivePercent} />
      </div>
      {trade.notes ? <p className="mt-3 text-sm text-muted">{trade.notes}</p> : null}
      <p className="mt-2 text-[11px] text-muted tabular-nums">USD de referencia con tipo {usdToMxn.toFixed(2)}</p>
    </article>
  )
}

function ReceiptSide({
  title,
  items,
  cashMxn,
  totalMxn,
  percent,
}: {
  title: string
  items: ClosedTrade['items']
  cashMxn: number
  totalMxn: number
  percent: number
}) {
  const money = useFormatMoney()
  return (
    <section className="min-w-0 rounded-xl border border-line bg-subtle p-2.5">
      <p className="text-xs font-semibold text-paper">
        {title} · {percent}%
      </p>
      {items.length === 0 && cashMxn === 0 ? <p className="mt-2 text-sm text-muted">Nada.</p> : null}
      <ul className="mt-2 grid gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex gap-2">
            <CardImage
              src={item.imageUrl}
              fallbackSrc={item.imageUrl}
              lang={item.language}
              name={item.cardName}
              number={item.setName || item.cardName}
              compact
              className="h-12 w-9 shrink-0 rounded object-cover"
            />
            <div className="min-w-0">
              <p className="line-clamp-2 text-xs font-semibold text-paper">
                {item.quantity}× {nameWithVariant(item.cardName, item.variant)}
              </p>
              <p className="mt-0.5 text-[10px] text-muted">
                {item.condition} · {item.language}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-paper tabular-nums">{money(peso(item.unitValueMxn) * item.quantity)}</p>
            </div>
          </li>
        ))}
      </ul>
      {cashMxn > 0 ? (
        <p className="mt-2 text-xs text-paper tabular-nums">Efectivo {money(cashMxn)}</p>
      ) : null}
      <p className="mt-2 border-t border-line pt-2 text-sm font-semibold text-paper tabular-nums">{money(totalMxn)}</p>
    </section>
  )
}
