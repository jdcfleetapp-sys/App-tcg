import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useState, type FormEvent } from 'react'
import { CONTROL, SECONDARY_BUTTON } from '../../lib/formStyles'
import { deleteMyAccount } from '../../services/account'
import { useSubscription } from '../subscription'
import { StoreBillingNotice } from './StoreBillingNotice'

const WORD = 'ELIMINAR'
const LOST = [
  'Tus carpetas y sus cartas',
  'Tu historial de cambios y borradores',
  'Tus publicaciones, tu tienda y sus fotos',
  'Tu perfil, tu lista de seguimiento y tus reseñas',
  'Tu acceso a Kardexia PRO. Si lo pagas en esta web, la suscripción se cancela al momento',
]

export function DeleteAccount() {
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="danger-title" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 id="danger-title" className="font-display text-lg font-semibold tracking-tight text-paper">
        Zona de peligro
      </h2>
      <p className="mt-1 text-sm text-muted">Borra tu cuenta y todos sus datos. No se puede deshacer.</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 min-h-10 rounded-full border border-line px-4 py-2 text-sm text-down transition-colors hover:border-down"
      >
        Eliminar cuenta
      </button>
      {open ? <DeleteAccountDialog onClose={() => setOpen(false)} /> : null}
    </section>
  )
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = word.trim().toUpperCase() === WORD
  const { plan } = useSubscription()

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteMyAccount()
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude eliminar la cuenta.'))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar" disabled={busy} className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        onSubmit={onSubmit}
        className="relative z-10 max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 sm:mx-4 sm:rounded-2xl"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        <h2 id="delete-account-title" className="font-display text-xl font-bold tracking-tight text-paper">
          ¿Eliminar tu cuenta?
        </h2>
        <p className="mt-2 text-sm text-muted">
          Se eliminarán de forma permanente tus carpetas, cartas, watchlist, publicaciones y cuenta. Esta acción no se puede
          deshacer.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-paper">
          {LOST.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">
          Si tienes Kardexia PRO, cancela la suscripción en Google Play o App Store para evitar cobros futuros.
        </p>
        <StoreBillingNotice plan={plan} />
        <label className="mt-4 block text-sm text-muted">
          Escribe <strong className="font-semibold text-paper">{WORD}</strong> para confirmar
          <input
            value={word}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={busy}
            onChange={(event) => setWord(event.target.value)}
            className={`h-11 ${CONTROL}`}
          />
        </label>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-down">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={SECONDARY_BUTTON}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!ready || busy}
            className="min-h-10 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Eliminando…' : 'Eliminar permanentemente'}
          </button>
        </div>
      </form>
    </div>
  )
}
