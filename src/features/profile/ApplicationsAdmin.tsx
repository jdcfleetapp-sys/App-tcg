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

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  pending: 'Pendiente',
  approved: 'Verificado',
  rejected: 'Rechazada',
}

export function ApplicationsAdmin({ onReviewed }: { onReviewed: () => void }) {
  const [rows, setRows] = useState<ReviewableApplication[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await listSellerApplications())
      setError(null)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cargar las solicitudes.')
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
      {rows?.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">
          Todavía no hay solicitudes. Aparecen aquí cuando alguien se registra como vendedor.
        </div>
      ) : null}
      <ul className="grid gap-3 lg:grid-cols-2">
        {(rows ?? []).map((row) => (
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
      await reviewSellerApplication(row.userId, approve, approve ? '' : note)
      setRejecting(false)
      setNote('')
      await onDone()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude guardar la revisión.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="flex h-full flex-col rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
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
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            row.status === 'pending' ? 'bg-lime text-accent-fg' : 'border border-line text-muted'
          }`}
        >
          {STATUS_LABEL[row.status]}
        </span>
      </div>
      <div className="mt-3">
        <SellerDetails data={row} />
      </div>
      <p className="mt-3 text-xs text-muted">
        Miembro desde {formatDay(row.memberSince)} · {row.tradeCount} {row.tradeCount === 1 ? 'intercambio' : 'intercambios'} ·
        Enviada el {formatDay(row.submittedAt)}
      </p>
      {row.status === 'rejected' && row.reviewNote ? <p className="mt-1 text-xs text-muted">Motivo: {row.reviewNote}</p> : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-alert">
          {error}
        </p>
      ) : null}
      <div className="mt-auto pt-4">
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
    </article>
  )
}
