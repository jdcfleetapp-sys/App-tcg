import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useCallback, useEffect, useState } from 'react'
import {
  listSellerApplications,
  reviewSellerApplication,
  type ApplicationStatus,
  type ReviewableApplication,
} from '../../services/profile'
import { accountName } from '../../lib/accountName'
import { SellerDetails } from './SellerDetails'
import { formatDay } from './SellerSection'

const TABS: [ApplicationStatus, string][] = [
  ['pending', 'Pendientes'],
  ['approved', 'Verificados'],
  ['rejected', 'Rechazados'],
]
const EMPTY: Record<ApplicationStatus, string> = {
  pending: 'No hay solicitudes por revisar.',
  approved: 'Todavía no hay vendedores verificados.',
  rejected: 'No hay solicitudes rechazadas.',
}

export function ApplicationsAdmin({ onReviewed }: { onReviewed: () => void }) {
  const [rows, setRows] = useState<ReviewableApplication[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<ApplicationStatus>('pending')
  const visible = (rows ?? []).filter((row) => row.status === tab)

  const load = useCallback(async () => {
    try {
      setRows(await listSellerApplications())
      setError(null)
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude cargar las solicitudes.'))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      {error ? (
        <p role="alert" className="mb-3 text-sm text-alert">
          {error}
        </p>
      ) : null}
      {rows == null && !error ? <p className="text-sm text-muted">Cargando solicitudes…</p> : null}
      {rows ? (
        <>
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <div className="inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Estado de las solicitudes">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`min-h-9 rounded-full px-3 py-1 text-sm whitespace-nowrap tabular-nums sm:px-4 ${
                    tab === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
                  }`}
                >
                  {label} ({rows.filter((row) => row.status === id).length})
                </button>
              ))}
            </div>
          </div>
          {visible.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">
              {EMPTY[tab]}
            </div>
          ) : null}
          <ul className="mt-3 grid gap-3">
            {visible.map((row) => (
              <li key={row.userId}>
                <ApplicationCard
                  row={row}
                  onDone={() => {
                    onReviewed()
                    return load()
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}

function ApplicationCard({ row, onDone }: { row: ReviewableApplication; onDone: () => Promise<void> }) {
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = accountName([row.displayName], row.email)

  async function review(approve: boolean) {
    setBusy(true)
    setError(null)
    try {
      await reviewSellerApplication(row.userId, approve, approve ? '' : note, row.submittedAt)
      setRejecting(false)
      setNote('')
      await onDone()
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude guardar la revisión.'))
      // Puede que la solicitud ya sea otra: se recarga para revisar la vigente.
      void onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-subtle font-mono text-xs text-accent-text">
          {row.avatarUrl ? <img src={row.avatarUrl} alt="" className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-paper">
            {name}
            {row.username ? <span className="font-normal text-muted"> @{row.username}</span> : null}
          </p>
          <p className="truncate text-xs text-muted">{row.email}</p>
        </div>
        <p className="w-full text-xs text-muted sm:w-auto sm:text-right">
          Enviada el {formatDay(row.submittedAt)}
          <br className="hidden sm:block" />
          <span className="sm:hidden"> · </span>
          Miembro desde {formatDay(row.memberSince)} · {row.tradeCount} {row.tradeCount === 1 ? 'intercambio' : 'intercambios'}
        </p>
      </div>
      <SellerDetails data={row}>
        {row.status === 'rejected' && row.reviewNote ? <p className="text-xs text-muted">Motivo: {row.reviewNote}</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        ) : null}
        <div className="border-t border-line pt-4">
          {rejecting ? (
            <div>
              <label className="block text-xs text-muted">
                Motivo (lo verá el usuario)
                <input
                  maxLength={300}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-paper outline-none"
                />
              </label>
              {row.status === 'approved' ? (
                <p className="mt-1 text-xs text-muted">Sus publicaciones activas se van a pausar.</p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void review(false)}
                  className="min-h-10 rounded-full border border-alert px-4 py-2 text-sm text-alert disabled:opacity-50"
                >
                  {row.status === 'approved' ? 'Quitar verificación' : 'Rechazar'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRejecting(false)}
                  className="min-h-10 rounded-full border border-line px-4 py-2 text-sm text-paper"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {row.status === 'approved' ? null : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void review(true)}
                  className="min-h-10 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
                >
                  Aprobar
                </button>
              )}
              {row.status === 'rejected' ? null : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRejecting(true)}
                  className="min-h-10 rounded-full border border-line px-4 py-2 text-sm text-paper hover:bg-subtle"
                >
                  {row.status === 'approved' ? 'Quitar verificación…' : 'Rechazar…'}
                </button>
              )}
            </div>
          )}
        </div>
      </SellerDetails>
    </article>
  )
}
