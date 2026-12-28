import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { Bell } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadNotices, markNoticesRead, NOTICES_CHANGED } from '../../services/notifications'
import { badgeLabel, buildFeed, unreadCount, withRead, type FeedItem } from './feed'
import { itemLabel } from './labels'
import { excerpt } from './postFormat'
import { PostModal } from './PostModal'

/** Al volver a la pestaña no se consulta más seguido que esto. */
const REFRESH_MS = 60_000

function dayLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const today = new Date()
  if (date.toDateString() === today.toDateString()) return 'Hoy'
  const sameYear = date.getFullYear() === today.getFullYear()
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}

/** Campana del navbar. Se monta con `key={userId}`: cada cuenta empieza con su propia lista. */
export function NotificationBell({
  userId,
  accountCreatedAt,
  onOpenPath,
}: {
  userId: string
  accountCreatedAt: string | undefined
  /** Botón de un aviso con ruta, o el enlace a `/novedades`. */
  onOpenPath: (path: string, kind: string) => void
}) {
  const [items, setItems] = useState<FeedItem[] | null>(null)
  const [open, setOpen] = useState(false)
  const [reading, setReading] = useState<FeedItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const loadedAt = useRef(0)
  /** Sube con cada carga y cada marca: una respuesta pedida antes no debe revivir un aviso ya leído. */
  const version = useRef(0)

  const load = useCallback(async () => {
    const mine = ++version.current
    loadedAt.current = Date.now()
    try {
      const next = buildFeed(await loadNotices(userId), accountCreatedAt)
      if (mine !== version.current) return
      setItems(next)
      setError(null)
    } catch (reason: unknown) {
      if (mine === version.current) setError(friendlyError(reason, 'No pude cargar tus avisos.'))
    }
  }, [userId, accountCreatedAt])

  useEffect(() => {
    void load()
    const refresh = () => void load()
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > REFRESH_MS) refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(NOTICES_CHANGED, refresh)
    return () => {
      version.current += 1
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(NOTICES_CHANGED, refresh)
    }
  }, [load])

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

  async function markRead(item?: FeedItem) {
    if (!items) return
    const pending = items.filter((row) => !row.read && (!item || row === item))
    if (pending.length === 0) return
    version.current += 1
    setItems(withRead(items, item))
    setError(null)
    const ids = (source: FeedItem['source']) => pending.filter((row) => row.source === source).map((row) => row.id)
    try {
      await markNoticesRead(userId, ids('announcement'), item ? ids('personal') : 'all')
    } catch (reason: unknown) {
      await load()
      setError(friendlyError(reason, 'No pude marcar los avisos como leídos.'))
    }
  }

  function openItem(item: FeedItem) {
    void markRead(item)
    setOpen(false)
    setReading(item)
  }

  const unread = unreadCount(items ?? [])
  const badge = badgeLabel(unread)

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={badge ? `Avisos, ${unread} sin leer` : 'Avisos'}
        onClick={() => {
          if (!open) void load()
          setOpen(!open)
        }}
        className="grid h-10 w-10 shrink-0 touch-manipulation place-items-center rounded-lg border border-line bg-subtle text-paper hover:bg-subtle-hover"
      >
        <Bell size={16} aria-hidden="true" />
      </button>
      {badge ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 -right-1 min-w-4 rounded-full bg-lime px-1 text-center font-mono text-[10px] leading-4 font-bold text-accent-fg"
        >
          {badge}
        </span>
      ) : null}
      {open ? (
        <section
          role="dialog"
          aria-label="Avisos"
          className="fixed inset-x-2 top-[calc(env(safe-area-inset-top)+3.75rem)] z-50 flex max-h-[min(32rem,calc(100dvh-10rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
        >
          <div className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-4">
            <h2 className="font-display text-base font-semibold tracking-tight text-paper">Avisos</h2>
            {unread > 0 ? (
              <button type="button" onClick={() => void markRead()} className="min-h-10 text-sm text-accent-text hover:underline">
                Marcar todo como leído
              </button>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="shrink-0 border-b border-line px-4 py-2 text-sm text-alert">
              {error}
            </p>
          ) : null}
          {items == null && !error ? <p className="px-4 py-6 text-sm text-muted">Cargando…</p> : null}
          {items?.length === 0 ? <p className="px-4 py-10 text-center text-sm text-muted">No tienes avisos.</p> : null}
          {items && items.length > 0 ? (
            <ul className="divide-y divide-line overflow-y-auto overscroll-contain">
              {items.map((item) => (
                <li key={`${item.source}:${item.id}`}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-accent-text'}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3 text-xs text-muted">
                        <span>{itemLabel(item)}</span>
                        <span className="shrink-0">{dayLabel(item.createdAt)}</span>
                      </span>
                      <span className={`mt-0.5 block text-sm break-words text-paper ${item.read ? '' : 'font-semibold'}`}>
                        {item.title}
                        {item.read ? null : <span className="sr-only"> (sin leer)</span>}
                      </span>
                      <span className="mt-0.5 block text-sm break-words text-muted">{excerpt(item.summary, item.body)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <a
            href="/novedades"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              setOpen(false)
              onOpenPath('/novedades', 'news')
            }}
            className="flex min-h-12 shrink-0 items-center justify-center border-t border-line text-sm text-accent-text hover:underline"
          >
            Ver todas las novedades
          </a>
        </section>
      ) : null}
      {reading ? (
        <PostModal
          item={reading}
          onClose={() => {
            setReading(null)
            // El aviso que se tocó ya no está en pantalla: el foco vuelve a la campana.
            buttonRef.current?.focus()
          }}
          onOpenPath={onOpenPath}
        />
      ) : null}
    </div>
  )
}
