import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { internalPath, INTERNAL_PATH_MAX } from '../../lib/internalPath'
import {
  ANNOUNCEMENT_KINDS,
  listAnnouncements,
  publishAnnouncement,
  setAnnouncementActive,
  type AnnouncementKind,
} from '../../services/notifications'
import type { Announcement } from '../notifications/feed'
import { KIND_LABEL } from '../notifications/labels'
import { formatDay } from './SellerSection'

const TITLE_MAX = 120
const BODY_MAX = 1000

export function AnnouncementsAdmin() {
  const [rows, setRows] = useState<Announcement[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await listAnnouncements())
      setError(null)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cargar los anuncios.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function toggle(row: Announcement) {
    setBusyId(row.id)
    try {
      await setAnnouncementActive(row.id, !row.isActive)
      await load()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cambiar el anuncio.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <PublishForm onPublished={load} />
      <section aria-labelledby="announcements-title" className="rounded-2xl border border-line bg-surface p-4">
        <h2 id="announcements-title" className="font-display text-lg font-semibold tracking-tight text-paper">
          Publicados
        </h2>
        {error ? (
          <p role="alert" className="mt-2 text-sm text-alert">
            {error}
          </p>
        ) : null}
        {rows == null && !error ? <p className="mt-2 text-sm text-muted">Cargando…</p> : null}
        {rows?.length === 0 ? <p className="mt-2 text-sm text-muted">Todavía no publicas ningún anuncio.</p> : null}
        <ul className="mt-2 divide-y divide-line">
          {(rows ?? []).map((row) => {
            const expired = row.expiresAt != null && Date.parse(row.expiresAt) <= Date.now()
            const state = !row.isActive ? 'Desactivado' : expired ? 'Vencido' : 'Activo'
            return (
              <li key={row.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words text-paper">{row.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm break-words text-muted">{row.body}</p>
                  <p className="mt-1 text-xs text-muted">
                    <span className={state === 'Activo' ? 'text-accent-text' : undefined}>{state}</span>
                    {[KIND_LABEL[row.kind], formatDay(row.createdAt), row.actionUrl].filter(Boolean).map((item) => ` · ${item}`)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId !== null}
                  aria-label={`${row.isActive ? 'Desactivar' : 'Activar'} ${row.title}`}
                  onClick={() => void toggle(row)}
                  className={`shrink-0 ${SECONDARY_BUTTON}`}
                >
                  {row.isActive ? 'Desactivar' : 'Activar'}
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function PublishForm({ onPublished }: { onPublished: () => Promise<void> }) {
  const [kind, setKind] = useState<AnnouncementKind>('release')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [path, setPath] = useState('')
  const [until, setUntil] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const actionUrl = path.trim() ? internalPath(path.trim()) : null
    if (path.trim() && !actionUrl) {
      setNotice({ ok: false, text: 'El enlace tiene que ser una ruta de Kardexia, como /mercado.' })
      return
    }
    // La fecha elegida cuenta completa, en la hora de quien publica.
    const expiresAt = until ? new Date(`${until}T23:59:59`) : null
    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      setNotice({ ok: false, text: 'La fecha final ya pasó.' })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      await publishAnnouncement({ kind, title: title.trim(), body: body.trim(), actionUrl, expiresAt: expiresAt?.toISOString() ?? null })
      setTitle('')
      setBody('')
      setPath('')
      setUntil('')
      setNotice({ ok: true, text: 'Publicado. Ya aparece en la campana de todas las cuentas.' })
      await onPublished()
    } catch (reason: unknown) {
      setNotice({ ok: false, text: reason instanceof Error ? reason.message : 'No pude publicar el anuncio.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-lg font-semibold tracking-tight text-paper">Avisos y notas de versión</h2>
      <div className="max-w-full overflow-x-auto">
        <div className="inline-flex rounded-full border border-line p-0.5" role="group" aria-label="Tipo">
          {ANNOUNCEMENT_KINDS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={kind === item}
              onClick={() => setKind(item)}
              className={`min-h-9 rounded-full px-3 py-1 text-sm whitespace-nowrap ${kind === item ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'}`}
            >
              {KIND_LABEL[item]}
            </button>
          ))}
        </div>
      </div>
      <label className="block text-xs text-muted">
        Título
        <input required maxLength={TITLE_MAX} value={title} onChange={(event) => setTitle(event.target.value)} className={`h-11 ${CONTROL}`} />
      </label>
      <label className="block text-xs text-muted">
        Mensaje
        <textarea
          required
          rows={4}
          maxLength={BODY_MAX}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          className={`py-2 ${CONTROL}`}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-xs text-muted">
          Abrir al tocarlo (opcional)
          <input
            maxLength={INTERNAL_PATH_MAX}
            value={path}
            placeholder="/mercado"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setPath(event.target.value)}
            className={`h-11 ${CONTROL}`}
          />
        </label>
        <label className="block text-xs text-muted">
          Mostrar hasta (opcional)
          <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} className={`h-11 ${CONTROL}`} />
        </label>
      </div>
      {notice ? (
        <p role={notice.ok ? 'status' : 'alert'} className={`text-sm ${notice.ok ? 'text-up' : 'text-alert'}`}>
          {notice.text}
        </p>
      ) : null}
      <button type="submit" disabled={busy || !title.trim() || !body.trim()} className={PRIMARY_BUTTON}>
        {busy ? 'Publicando…' : 'Publicar para todos'}
      </button>
    </form>
  )
}
