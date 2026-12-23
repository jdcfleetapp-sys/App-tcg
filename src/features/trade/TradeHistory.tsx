import { useEffect, useState } from 'react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { getFxRates } from '../../services/fx'
import { variantLabel } from '../../services/cardVariants'
import { listMyTrades, type ClosedTrade } from '../../services/trades'
import { CardImage } from '../search/CardImage'
import { downloadTradePng, tradeShareText } from './shareTrade'
import { peso } from './tradeTotals'

/** Diferencias de hasta 20 pesos cuentan como trato justo. */
const FAIR_GAP_MXN = 20

type Outcome = 'win' | 'loss' | 'fair'

const OUTCOME: Record<Outcome, { label: string; icon: string; text: string; panel: string }> = {
  win: { label: 'A tu favor', icon: '▲', text: 'text-up', panel: 'border-up/40 bg-up/10' },
  loss: { label: 'En tu contra', icon: '▼', text: 'text-down', panel: 'border-down/40 bg-down/10' },
  fair: { label: 'Trato justo', icon: '=', text: 'text-paper', panel: 'border-line bg-subtle' },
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
  const style = OUTCOME[outcomeOf(total)]

  return (
    <div className={`mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border p-4 ${style.panel}`}>
      <div>
        <p className="text-xs text-muted">
          Balance de {trades.length} {trades.length === 1 ? 'intercambio' : 'intercambios'}
        </p>
        <p className={`mt-0.5 font-display text-2xl leading-none font-bold tracking-tight tabular-nums sm:text-3xl ${style.text}`}>
          {signed(total, money)}
        </p>
      </div>
      <dl className="flex gap-5 text-center">
        {(['win', 'fair', 'loss'] as const).map((outcome) => (
          <div key={outcome} className="flex flex-col-reverse">
            <dt className="text-[11px] text-muted">{OUTCOME[outcome].label}</dt>
            <dd className={`font-display text-xl leading-tight font-bold tabular-nums ${OUTCOME[outcome].text}`}>{count(outcome)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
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
  const style = OUTCOME[outcomeOf(diff)]
  const moved = Math.max(1, Math.abs(trade.giveTotalMxn) + Math.abs(trade.receiveTotalMxn))
  const giveShare = Math.round((Math.abs(trade.giveTotalMxn) / moved) * 100)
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
      <div className={`mt-3 rounded-xl border px-3 py-3 ${style.panel}`}>
        <div className={`flex flex-wrap items-baseline justify-between gap-x-3 ${style.text}`}>
          <p className="text-sm font-semibold">
            <span aria-hidden="true">{style.icon}</span> {style.label}
          </p>
          <p className="font-display text-2xl leading-none font-bold tracking-tight tabular-nums">{signed(diff, money)}</p>
        </div>
        <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          <span className="h-full bg-muted/50" style={{ width: `${giveShare}%` }} />
          <span
            className={`h-full ${diff > FAIR_GAP_MXN ? 'bg-up' : diff < -FAIR_GAP_MXN ? 'bg-down' : 'bg-lime'}`}
            style={{ width: `${100 - giveShare}%` }}
          />
        </div>
        <p className="mt-1.5 flex justify-between gap-3 text-xs text-muted tabular-nums">
          <span>Diste {money(trade.giveTotalMxn)}</span>
          <span>Recibiste {money(trade.receiveTotalMxn)}</span>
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
              className="h-12 w-9 shrink-0 rounded object-cover"
            />
            <div className="min-w-0">
              <p className="line-clamp-2 text-xs font-semibold text-paper">
                {item.quantity}× {item.cardName}
              </p>
              <p className="mt-0.5 text-[10px] text-muted">
                {item.condition} · {item.language} · {variantLabel(item.variant)}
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
