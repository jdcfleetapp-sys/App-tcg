import { useEffect, useState } from 'react'
import {
  binderShareUrl,
  getBinderBySlug,
  listBinderCards,
  type BinderCardRow,
  type BinderRow,
} from '../../services/binders'
import { BinderPortfolio } from './BinderBody'
import { useBinderQuotes } from './useBinderQuotes'

export function PublicBinder({ slug }: { slug: string }) {
  const [binder, setBinder] = useState<BinderRow | null>(null)
  const [cards, setCards] = useState<BinderCardRow[]>([])
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const { lines, totals, refreshing, error: priceError, fx } = useBinderQuotes(cards)

  useEffect(() => {
    let active = true
    setLoading(true)
    setMissing(false)
    setError(null)
    void getBinderBySlug(slug)
      .then(async (row) => {
        if (!active) return
        if (!row) {
          setMissing(true)
          setBinder(null)
          setCards([])
          return
        }
        setBinder(row)
        const next = await listBinderCards(row.id)
        if (active) setCards(next)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'No pude abrir esta carpeta.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [slug])

  async function copy() {
    if (!binder) return
    try {
      await navigator.clipboard.writeText(binderShareUrl(binder.share_slug))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('No pude copiar el link.')
    }
  }

  return (
    <section aria-label="Carpeta compartida" className="py-2">
      {loading ? <p className="py-3 font-mono text-xs text-muted">Abriendo carpeta…</p> : null}
      {missing ? <p className="py-4 text-sm text-muted">Esta carpeta no está disponible.</p> : null}
      {error ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {priceError ? <p className="py-3 font-mono text-xs text-alert">{priceError}</p> : null}
      {binder ? (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-line py-3">
            <h1 className="min-w-0 flex-1 truncate font-display text-2xl leading-none tracking-wide uppercase md:text-3xl">
              {binder.name}
            </h1>
            <button
              type="button"
              onClick={() => void copy()}
              className="border border-lime px-2 py-1 font-display text-sm text-lime uppercase"
            >
              {copied ? 'Link copiado' : 'Copiar link'}
            </button>
          </div>
          <p className="py-2 font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Solo lectura</p>
          <BinderPortfolio
            lines={lines}
            totals={totals}
            editable={false}
            copied={copied}
            refreshing={refreshing}
            usdToMxn={fx.usdToMxn}
            onCopy={() => void copy()}
          />
        </>
      ) : null}
    </section>
  )
}
