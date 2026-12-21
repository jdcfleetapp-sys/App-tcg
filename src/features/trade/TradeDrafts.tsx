import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useTrade } from '../../context/TradeContext'
import {
  deleteTradeDraft,
  listTradeDrafts,
  renameTradeDraft,
  saveTradeDraft,
  type NamedTradeDraft,
} from '../../services/tradeDrafts'

export function TradeDrafts({
  session,
  onSignIn,
  onCount,
  onLoaded,
}: {
  session: Session | null
  onSignIn: () => void
  onCount: (count: number) => void
  onLoaded: (draftId: string) => void
}) {
  const trade = useTrade()
  const userId = session?.user.id ?? null
  const [drafts, setDrafts] = useState<NamedTradeDraft[]>([])
  const [name, setName] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  useEffect(() => {
    let live = true
    setStatus('loading')
    void listTradeDrafts(userId)
      .then((rows) => {
        if (!live) return
        setDrafts(rows)
        onCount(rows.length)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (!live) return
        setError(reason instanceof Error ? reason.message : 'No pude abrir los borradores.')
        setStatus('error')
      })
    return () => {
      live = false
    }
  }, [onCount, userId])

  async function refresh() {
    const rows = await listTradeDrafts(userId)
    setDrafts(rows)
    onCount(rows.length)
  }

  async function save() {
    setError(null)
    setBusyId('new')
    try {
      await saveTradeDraft(userId, name, {
        give: trade.give,
        receive: trade.receive,
        givePercent: trade.givePercent,
        receivePercent: trade.receivePercent,
        cashDiffMxn: trade.cashDiffMxn,
        giveCashMxn: trade.giveCashMxn,
        receiveCashMxn: trade.receiveCashMxn,
      })
      setName('')
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude guardar el borrador.')
    } finally {
      setBusyId(null)
    }
  }

  async function rename(draft: NamedTradeDraft) {
    const trimmed = renameValue.trim()
    if (!trimmed || trimmed === draft.name) {
      setRenamingId(null)
      return
    }
    setError(null)
    setBusyId(draft.id)
    try {
      await renameTradeDraft(userId, draft.id, trimmed)
      setRenamingId(null)
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude renombrar el borrador.')
    } finally {
      setBusyId(null)
    }
  }

  async function remove(draft: NamedTradeDraft) {
    setError(null)
    setBusyId(draft.id)
    try {
      await deleteTradeDraft(userId, draft.id)
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude eliminar el borrador.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mt-4">
      <p className="text-sm text-muted">
        {userId
          ? 'Los borradores quedan en tu cuenta.'
          : 'Sin sesión se guardan en este navegador.'}{' '}
        {!userId ? (
          <button type="button" onClick={onSignIn} className="text-accent-text">
            Iniciar sesión
          </button>
        ) : null}
      </p>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
          placeholder="Nombre del borrador"
          aria-label="Nombre del borrador"
          className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-paper outline-none"
        />
        <button
          type="submit"
          disabled={busyId === 'new' || trade.give.length + trade.receive.length === 0}
          className="h-10 rounded-full bg-lime px-4 text-sm font-semibold text-accent-fg disabled:opacity-40"
        >
          Guardar actual
        </button>
      </form>
      {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'loading' ? <p className="mt-4 text-sm text-muted">Cargando borradores…</p> : null}
      {status === 'ready' && drafts.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Todavía no hay borradores.</p>
      ) : null}
      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {drafts.map((draft) => (
          <li key={draft.id} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              {renamingId === draft.id ? (
                <form
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void rename(draft)
                  }}
                >
                  <input
                    value={renameValue}
                    onChange={(event) => setRenameValue(event.target.value)}
                    maxLength={80}
                    aria-label={`Nuevo nombre de ${draft.name}`}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-ink px-2 text-sm text-paper outline-none"
                  />
                  <button type="submit" className="text-xs text-accent-text">
                    Guardar
                  </button>
                </form>
              ) : (
                <p className="truncate text-sm font-semibold text-paper">{draft.name}</p>
              )}
              <p className="text-xs text-muted tabular-nums">
                {draft.payload.give.length} das · {draft.payload.receive.length} recibes
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                disabled={busyId === draft.id}
                onClick={() => {
                  trade.replace(draft.payload)
                  onLoaded(draft.id)
                }}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-paper hover:bg-subtle"
              >
                Cargar
              </button>
              <button
                type="button"
                disabled={busyId === draft.id}
                onClick={() => {
                  setRenamingId(draft.id)
                  setRenameValue(draft.name)
                }}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-paper hover:bg-subtle"
              >
                Renombrar
              </button>
              <button
                type="button"
                disabled={busyId === draft.id}
                onClick={() => void remove(draft)}
                className="rounded-full border border-line px-3 py-1.5 text-xs text-alert hover:bg-subtle"
              >
                Eliminar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
