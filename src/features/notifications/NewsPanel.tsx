import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SECONDARY_BUTTON } from '../../lib/formStyles'
import { loadNews, markNoticesRead, NOTICES_CHANGED } from '../../services/notifications'
import { buildFeed, withRead, type FeedItem } from './feed'
import { itemLabel, postDate } from './labels'
import { excerpt } from './postFormat'
import { PostModal } from './PostModal'

/** `/novedades`: todos los anuncios vigentes, sin los avisos personales. */
export function NewsPanel({
  userId,
  accountCreatedAt,
  onOpenPath,
}: {
  userId: string
  accountCreatedAt: string | undefined
  onOpenPath: (path: string, kind: string) => void
}) {
  const [items, setItems] = useState<FeedItem[] | null>(null)
  const [reading, setReading] = useState<FeedItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Una respuesta pedida antes de marcar un aviso no debe mostrarlo otra vez sin leer. */
  const version = useRef(0)

  const load = useCallback(async () => {
    const mine = ++version.current
    try {
      const next = buildFeed({ ...(await loadNews(userId)), personal: [] }, accountCreatedAt)
      if (mine !== version.current) return
      setItems(next)
      setError(null)
    } catch (reason: unknown) {
      if (mine === version.current) setError(friendlyError(reason, 'No pude cargar las novedades.'))
    }
  }, [userId, accountCreatedAt])

  useEffect(() => {
    void load()
    const refresh = () => void load()
    window.addEventListener(NOTICES_CHANGED, refresh)
    return () => {
      version.current += 1
      window.removeEventListener(NOTICES_CHANGED, refresh)
    }
  }, [load])

  function open(item: FeedItem) {
    setReading(item)
    if (item.read || !items) return
    version.current += 1
    setItems(withRead(items, item))
    // Si falla, el aviso solo sigue pendiente en la campana: no interrumpe la lectura.
    void markNoticesRead(userId, [item.id], []).catch(() => void load())
  }

  return (
    <div className="mx-auto max-w-3xl py-4">
      {error ? (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
          <button type="button" onClick={() => void load()} className={SECONDARY_BUTTON}>
            Reintentar
          </button>
        </div>
      ) : null}
      {items == null && !error ? <p className="text-sm text-muted">Cargando novedades…</p> : null}
      {items?.length === 0 ? <p className="py-10 text-center text-sm text-muted">Todavía no hay novedades.</p> : null}
      <ul className="space-y-3">
        {(items ?? []).map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => open(item)}
              className="flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left transition-colors hover:bg-subtle sm:flex-row"
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt=""
                  loading="lazy"
                  className="aspect-[1200/630] w-full shrink-0 bg-subtle object-cover sm:w-56 sm:self-start"
                />
              ) : null}
              <span className="block min-w-0 flex-1 p-4">
                <span className="flex items-center gap-2 text-xs text-muted">
                  {item.read ? null : <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-accent-text" />}
                  {itemLabel(item)} · {postDate(item.createdAt)}
                </span>
                <span className="mt-1 block font-display text-lg leading-snug font-semibold tracking-tight break-words text-paper">
                  {item.title}
                  {item.read ? null : <span className="sr-only"> (sin leer)</span>}
                </span>
                <span className="mt-1 block text-sm break-words text-muted">{excerpt(item.summary, item.body)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {reading ? <PostModal item={reading} onClose={() => setReading(null)} onOpenPath={onOpenPath} /> : null}
    </div>
  )
}
