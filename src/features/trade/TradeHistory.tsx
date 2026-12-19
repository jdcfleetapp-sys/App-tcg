import { useEffect, useState } from 'react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { getFxRates } from '../../services/fx'
import { variantLabel } from '../../services/cardVariants'
import { listMyTrades, type ClosedTrade } from '../../services/trades'
import { downloadTradePng, tradeShareText } from './shareTrade'

export function TradeHistory({ active }: { active: boolean }) {
  const [trades, setTrades] = useState<ClosedTrade[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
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
      {notice ? <p className="font-mono text-xs text-lime">{notice}</p> : null}
      {trades && trades.length === 0 && !error ? (
        <p className="py-4 text-sm text-muted">Todavía no hay intercambios cerrados.</p>
      ) : null}
      <ul className="divide-y divide-line border-y border-line">
        {(trades ?? []).map((trade) => {
          const open = openId === trade.id
          const when = new Date(trade.createdAt)
          const date = Number.isNaN(when.getTime())
            ? '—'
            : when.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
          return (
            <li key={trade.id} className="py-3">
              <button type="button" onClick={() => setOpenId(open ? null : trade.id)} className="w-full text-left">
                <p className="font-display text-xl tracking-wide uppercase">
                  {trade.counterpartyName?.trim() || 'Sin nombre'}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted">
                  {date} · {trade.items.length} cartas · di {trade.givePercent}% · recibí {trade.receivePercent}%
                </p>
              </button>
              {open ? (
                <TradeDetail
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
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function TradeDetail({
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
  const cash =
    trade.cashDiffMxn === 0
      ? 'Sin efectivo'
      : trade.cashDiffMxn > 0
        ? `Recibes ${money(trade.cashDiffMxn)}`
        : `Das ${money(Math.abs(trade.cashDiffMxn))}`

  return (
    <div className="mt-3 border border-line px-3 py-3">
      <SideList title={`Yo di · ${trade.givePercent}%`} items={gave} />
      <SideList title={`Yo recibí · ${trade.receivePercent}%`} items={got} />
      <p className="mt-3 font-mono text-[11px] text-lime">
        {cash} · Di {money(trade.giveTotalMxn)} · Recibí {money(trade.receiveTotalMxn)}
      </p>
      <p className="mt-1 font-mono text-[10px] text-muted">USD de referencia con tipo {usdToMxn.toFixed(2)}</p>
      {trade.notes ? <p className="mt-2 text-sm text-muted">{trade.notes}</p> : null}
      <pre className="mt-3 overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-paper">
        {tradeShareText(trade, usdToMxn)}
      </pre>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onCopy}
          className="rounded-lg bg-lime! px-3 py-2 font-display text-sm font-bold tracking-wide text-accent-fg uppercase"
        >
          Compartir resumen
        </button>
        <button
          type="button"
          onClick={onPng}
          className="rounded-lg border border-line bg-subtle px-3 py-2 font-display text-sm tracking-wide text-paper uppercase hover:bg-subtle-hover"
        >
          Exportar PNG
        </button>
      </div>
    </div>
  )
}

function SideList({
  title,
  items,
}: {
  title: string
  items: ClosedTrade['items']
}) {
  return (
    <div className="mt-2">
      <p className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase">{title}</p>
      {items.length === 0 ? <p className="text-sm text-muted">Nada.</p> : null}
      <ul>
        {items.map((item) => (
          <li key={item.id} className="text-sm">
            {item.quantity}× {item.cardName} · {item.condition} · {item.language} · {variantLabel(item.variant)}
          </li>
        ))}
      </ul>
    </div>
  )
}
