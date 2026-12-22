import { useEffect, useState } from 'react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { getFxRates } from '../../services/fx'
import { variantLabel } from '../../services/cardVariants'
import { listMyTrades, type ClosedTrade } from '../../services/trades'
import { CardImage } from '../search/CardImage'
import { downloadTradePng, tradeShareText } from './shareTrade'
import { peso } from './tradeTotals'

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
  const diff = peso(trade.receiveTotalMxn) - peso(trade.giveTotalMxn)
  const balance =
    Math.abs(diff) <= 20
      ? 'Trato justo'
      : diff > 0
        ? `+${money(diff)} a tu favor`
        : `-${money(Math.abs(diff))} en tu contra`
  const giveCash = trade.cashDiffMxn < 0 ? Math.abs(trade.cashDiffMxn) : 0
  const receiveCash = trade.cashDiffMxn > 0 ? trade.cashDiffMxn : 0

  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-semibold tracking-tight text-paper">
            {trade.counterpartyName?.trim() || 'Sin nombre'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {date} · {balance}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onCopy}
            className="rounded-full bg-lime px-3 py-1.5 text-xs font-semibold text-accent-fg"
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
      <div className="mt-4 grid grid-cols-2 gap-3">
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
