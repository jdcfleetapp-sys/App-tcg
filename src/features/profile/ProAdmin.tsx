import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useState, type FormEvent } from 'react'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { findProAccount, PRO_NOTE_MAX, setProGrant, type ProAccount } from '../../services/proAdmin'
import { lastDay } from '../subscription/planDates'
import { refreshSubscription } from '../subscription/useSubscription'
import { formatDay } from './SellerSection'

const STATUS_LABEL: Record<string, string> = {
  active: 'Activa',
  trialing: 'En prueba',
  past_due: 'Pago pendiente',
  unpaid: 'Sin pagar',
  paused: 'Pausada',
  canceled: 'Cancelada',
  expired: 'Terminada',
  incomplete: 'Sin completar',
  incomplete_expired: 'Sin completar',
}

function stripeText(account: ProAccount): string {
  if (!account.stripeStatus) return 'Sin suscripción'
  const parts = [STATUS_LABEL[account.stripeStatus] ?? account.stripeStatus]
  if (account.revokedReason) parts.push(account.revokedReason === 'dispute' ? 'PRO retirado por disputa' : 'PRO retirado por reembolso')
  else if (account.stripeUntil && account.stripeStatus !== 'canceled') {
    parts.push(`${account.stripeCanceling ? 'termina' : 'se renueva'} el ${formatDay(account.stripeUntil)}`)
  }
  return parts.join(' · ')
}

function storeText(store: NonNullable<ProAccount['store']>): string {
  const parts = [STATUS_LABEL[store.status ?? ''] ?? store.status ?? 'Sin estado']
  if (store.refunded) parts.push('PRO retirado por reembolso')
  else if (store.until && (store.status === 'active' || store.status === 'past_due')) {
    parts.push(`${store.canceling ? 'termina' : 'se renueva'} el ${formatDay(store.until)}`)
  }
  return parts.join(' · ')
}

/** Cortesías y pagos por SPEI. Va aparte de Stripe: ninguno cambia al otro. */
export function ProAdmin() {
  const [email, setEmail] = useState('')
  const [account, setAccount] = useState<ProAccount | null>(null)
  const [until, setUntil] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const granted = account?.grantUntil != null && Date.parse(account.grantUntil) > Date.now()

  function show(next: ProAccount | null) {
    setAccount(next)
    const active = next?.grantUntil != null && Date.parse(next.grantUntil) > Date.now()
    setUntil(active ? lastDay(next!.grantUntil!).toLocaleDateString('sv-SE', { timeZone: 'America/Mexico_City' }) : '')
    setNote(active ? (next!.grantNote ?? '') : '')
  }

  async function run(task: () => Promise<{ ok: boolean; text: string } | null>) {
    setBusy(true)
    setNotice(null)
    try {
      setNotice(await task())
    } catch (reason: unknown) {
      setNotice({ ok: false, text: friendlyError(reason, 'No pude completar la acción.') })
    } finally {
      setBusy(false)
    }
  }

  function onSearch(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      show(null)
      const found = await findProAccount(email)
      show(found)
      return found ? null : { ok: false, text: 'No hay una cuenta con ese correo.' }
    })
  }

  function save(target: ProAccount, day: string | null, done: string) {
    void run(async () => {
      await setProGrant(target.userId, day, note)
      show(await findProAccount(target.email))
      // Por si el administrador cambió su propia cuenta.
      void refreshSubscription()
      return { ok: true, text: done }
    })
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
      <form onSubmit={onSearch} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold tracking-tight text-paper">Cuentas PRO</h2>
        <p className="mt-1 text-sm text-muted">Da PRO por cortesía o por un pago con SPEI.</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1 basis-56 text-xs text-muted">
            Correo de la cuenta
            <input
              type="email"
              required
              value={email}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(event) => setEmail(event.target.value)}
              className={`h-11 ${CONTROL}`}
            />
          </label>
          <button type="submit" disabled={busy || !email.trim()} className={`min-h-11 ${SECONDARY_BUTTON}`}>
            Buscar
          </button>
        </div>
        {notice ? (
          <p role={notice.ok ? 'status' : 'alert'} className={`mt-3 text-sm ${notice.ok ? 'text-up' : 'text-alert'}`}>
            {notice.text}
          </p>
        ) : null}
      </form>

      {account ? (
        <form
          aria-label={`PRO de ${account.email}`}
          onSubmit={(event) => {
            event.preventDefault()
            save(account, until, 'Guardado. La cuenta tiene PRO hasta la fecha elegida.')
          }}
          className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="min-w-0 text-sm font-semibold break-all text-paper">{account.email}</p>
            {account.username ? <span className="text-sm text-accent-text">@{account.username}</span> : null}
            <span className={`text-sm ${account.isPro ? 'text-accent-text' : 'text-muted'}`}>{account.isPro ? 'PRO' : 'Gratuita'}</span>
          </div>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted">Stripe</dt>
              <dd className="text-paper">{stripeText(account)}</dd>
            </div>
            {account.store ? (
              <div>
                <dt className="text-xs text-muted">{account.store.provider === 'apple' ? 'App Store' : 'Google Play'}</dt>
                <dd className="text-paper">{storeText(account.store)}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs text-muted">Activación manual</dt>
              <dd className="break-words text-paper">
                {account.grantUntil
                  ? `${granted ? 'Hasta' : 'Terminó'} el ${formatDay(lastDay(account.grantUntil).toISOString())}${account.grantNote ? ` · ${account.grantNote}` : ''}`
                  : 'Ninguna'}
              </dd>
            </div>
          </dl>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-xs text-muted">
              PRO hasta (incluido)
              <input type="date" required value={until} onChange={(event) => setUntil(event.target.value)} className={`h-11 ${CONTROL}`} />
            </label>
            <label className="block text-xs text-muted">
              Nota interna (opcional)
              <input
                value={note}
                maxLength={PRO_NOTE_MAX}
                placeholder="Tienda fundadora, SPEI 1234"
                onChange={(event) => setNote(event.target.value)}
                className={`h-11 ${CONTROL}`}
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !until} className={PRIMARY_BUTTON}>
              {granted ? 'Guardar fecha' : 'Dar PRO'}
            </button>
            {granted ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => save(account, null, 'Activación manual retirada.')}
                className={SECONDARY_BUTTON}
              >
                Quitar activación manual
              </button>
            ) : null}
          </div>
          <p className="mt-3 text-xs text-muted">No cambia las suscripciones pagadas. Para cancelar o reembolsar una, usa el panel de Stripe o el de la tienda.</p>
        </form>
      ) : (
        <p className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">
          Busca una cuenta para ver su plan y activar PRO.
        </p>
      )}
    </div>
  )
}
