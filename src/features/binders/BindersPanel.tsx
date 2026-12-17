import type { Session } from '@supabase/supabase-js'
import { useState } from 'react'
import {
  changeCardQuantity,
  createNamedBinder,
  removeActiveBinder,
  renameActiveBinder,
  saveBinderCard,
  selectActiveBinder,
  useActiveBinder,
} from '../../context/activeBinder'
import { binderShareUrl, type BinderRow } from '../../services/binders'
import { BinderPortfolio } from './BinderBody'
import { useBinderQuotes } from './useBinderQuotes'

export function BindersPanel({ session, onSignIn }: { session: Session | null; onSignIn: () => void }) {
  const store = useActiveBinder()
  const [openedId, setOpenedId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const opened = store.binders.find((binder) => binder.id === openedId) ?? null

  async function create() {
    setCreating(true)
    setError(null)
    try {
      const created = await createNamedBinder(name)
      setName('')
      setOpenedId(created.id)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude crear la carpeta.')
    } finally {
      setCreating(false)
    }
  }

  async function copy(slug: string) {
    try {
      await navigator.clipboard.writeText(binderShareUrl(slug))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('No pude copiar el link.')
    }
  }

  if (!session) {
    return (
      <section className="py-6" aria-label="Carpetas">
        <p className="text-sm text-paper">Inicia sesión con Google para crear carpetas y compartirlas.</p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-4 bg-lime px-4 py-3 font-display text-lg tracking-wide text-ink uppercase"
        >
          Iniciar sesión con Google
        </button>
      </section>
    )
  }

  return (
    <section aria-label="Carpetas">
      {error || store.error ? <p className="py-3 font-mono text-xs text-alert">{error || store.error}</p> : null}
      {opened ? (
        <OpenedBinder
          binder={opened}
          cardsReady={store.activeId === opened.id && store.cardsReady}
          cards={store.activeId === opened.id ? store.cards : []}
          copied={copied}
          onBack={() => {
            setCopied(false)
            setOpenedId(null)
          }}
          onCopy={() => void copy(opened.share_slug)}
          onRenamed={async (next) => {
            await renameActiveBinder(opened.id, next)
          }}
          onCreated={async (next) => {
            const created = await createNamedBinder(next)
            setOpenedId(created.id)
          }}
          onDeleted={async () => {
            await removeActiveBinder(opened.id)
            setOpenedId(null)
          }}
        />
      ) : (
        <>
          <form
            className="flex gap-2 border-b border-line py-3"
            onSubmit={(event) => {
              event.preventDefault()
              void create()
            }}
          >
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              placeholder="Nueva carpeta"
              aria-label="Nombre de la carpeta"
              className="w-full border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
            />
            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="shrink-0 bg-lime px-3 font-display tracking-wide text-ink uppercase disabled:opacity-60"
            >
              Crear
            </button>
          </form>
          {!store.bindersReady ? <p className="py-3 font-mono text-xs text-muted">Cargando carpetas…</p> : null}
          {store.bindersReady && store.binders.length === 0 ? (
            <p className="py-4 text-sm text-muted">Aún no tienes carpetas. La primera carta crea Principal.</p>
          ) : null}
          <ul className="divide-y divide-line">
            {store.binders.map((binder) => (
              <li key={binder.id}>
                <button
                  type="button"
                  onClick={() => {
                    setCopied(false)
                    setOpenedId(binder.id)
                    void selectActiveBinder(binder.id)
                  }}
                  className="flex w-full items-center gap-2 py-3 text-left"
                >
                  <span className="min-w-0 flex-1 truncate font-display text-2xl leading-none tracking-wide uppercase">
                    {binder.name}
                  </span>
                  {binder.id === store.activeId ? (
                    <span className="font-mono text-[10px] tracking-wider text-lime uppercase">Activa</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function OpenedBinder({
  binder,
  cards,
  cardsReady,
  copied,
  onBack,
  onCopy,
  onRenamed,
  onCreated,
  onDeleted,
}: {
  binder: BinderRow
  cards: ReturnType<typeof useActiveBinder>['cards']
  cardsReady: boolean
  copied: boolean
  onBack: () => void
  onCopy: () => void
  onRenamed: (name: string) => Promise<void>
  onCreated: (name: string) => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { lines, totals, loading, error } = useBinderQuotes(cards)
  const [actionError, setActionError] = useState<string | null>(null)

  return (
    <div>
      <div className="flex items-center gap-2 border-b border-line py-3">
        <button type="button" onClick={onBack} className="border border-line px-2 py-1 font-display text-sm uppercase">
          Volver
        </button>
        <h2 className="min-w-0 flex-1 truncate font-display text-3xl leading-none tracking-wide uppercase">{binder.name}</h2>
      </div>
      {actionError ? <p className="py-3 font-mono text-xs text-alert">{actionError}</p> : null}
      {error ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {!cardsReady || loading ? <p className="py-3 font-mono text-xs text-muted">Abriendo carpeta…</p> : null}
      {cardsReady ? (
        <BinderPortfolio
          lines={lines}
          totals={totals}
          editable
          copied={copied}
          onCopy={onCopy}
          onRename={onRenamed}
          onCreate={onCreated}
          onDelete={onDeleted}
          onQuantity={async (id, quantity) => {
            try {
              await changeCardQuantity(id, quantity)
            } catch (reason: unknown) {
              setActionError(reason instanceof Error ? reason.message : 'No pude cambiar la cantidad.')
            }
          }}
          onSave={async (id, patch) => {
            await saveBinderCard(id, patch)
          }}
        />
      ) : null}
    </div>
  )
}
