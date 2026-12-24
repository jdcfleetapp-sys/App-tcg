import { SECONDARY_BUTTON } from '../../lib/formStyles'
import { hasGrant, isProSubscription, type Plan, type Subscription } from '../../services/subscription'
import { lastDay } from './planDates'

const STORES = {
  apple: {
    name: 'App Store',
    url: 'https://apps.apple.com/account/subscriptions',
    steps: 'En tu iPhone o iPad: Ajustes → tu nombre → Suscripciones → Kardexia.',
  },
  google: {
    name: 'Google Play',
    url: 'https://play.google.com/store/account/subscriptions',
    steps: 'En Google Play: tu foto → Pagos y suscripciones → Suscripciones → Kardexia.',
  },
} as const

type Store = (typeof STORES)[keyof typeof STORES]

export function storeOf(subscription: Subscription): Store | null {
  return subscription.provider === 'apple' || subscription.provider === 'google' ? STORES[subscription.provider] : null
}

function isStopped(subscription: Subscription): boolean {
  return subscription.status === 'unpaid' || subscription.status === 'paused'
}

/** Suscripciones que todavía se administran: vigentes o detenidas. Mientras haya una no se ofrece comprar otra. */
export function openSubscriptions(plan: Plan, now = Date.now()): Subscription[] {
  return plan.subscriptions.filter((item) => isProSubscription(item, now) || isStopped(item))
}

/** Tienda que seguirá cobrando aunque se borre la cuenta. */
export function storeBilling(plan: Plan, now = Date.now()): Store | null {
  const item = openSubscriptions(plan, now).find((candidate) => storeOf(candidate))
  return item ? storeOf(item) : null
}

function day(value: string | Date): string {
  return new Date(value).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}

function statusText(item: Subscription): string {
  const store = storeOf(item)
  const fix = store ? `Actualiza tu forma de pago en ${store.name}` : 'Actualiza tu tarjeta'
  if (item.status === 'paused' && store) return `Tu suscripción está en pausa. Reactívala en ${store.name}.`
  if (isStopped(item)) return `Tu suscripción está detenida por falta de pago. ${fix} para reactivarla.`
  if (item.status === 'past_due') return `No pudimos cobrar tu último pago. ${fix} para conservar PRO.`
  if (!item.periodEnd) return 'Activa.'
  return item.cancelAtPeriodEnd
    ? // En una tienda también puede ser una pausa programada.
      `${store ? 'No se renovará' : 'Cancelada'}: conservas PRO hasta el ${day(item.periodEnd)}.`
    : `Activa. Se renueva el ${day(item.periodEnd)}.`
}

/** Estado de PRO según dónde se contrató: Stripe abre su portal; App Store y Google Play, su propia página. */
export function PlanStatus({ plan, busy, opening, onPortal }: {
  plan: Plan
  busy: boolean
  opening: boolean
  onPortal: () => void
}) {
  const open = openSubscriptions(plan)
  const granted = hasGrant(plan)
  const revoked = open.length === 0 && !granted ? plan.subscriptions.find((item) => item.revokedReason) : undefined
  if (open.length === 0 && !granted && !revoked) return null

  return (
    <section aria-labelledby="plan-title" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 id="plan-title" className="font-display text-lg font-semibold tracking-tight text-paper">
        Tu suscripción
      </h2>
      {open.length > 1 ? (
        <p role="alert" className="mt-1 text-sm text-alert">
          Tienes más de una suscripción. Cancela una para no pagar doble.
        </p>
      ) : null}
      {open.map((item) => {
        const store = storeOf(item)
        return (
          <div key={item.provider} className="mt-1 not-first-of-type:mt-4 not-first-of-type:border-t not-first-of-type:border-line not-first-of-type:pt-4">
            <p className="text-sm text-muted">{statusText(item)}</p>
            {store ? (
              <>
                <p className="mt-3 text-sm text-paper">
                  Contratada en <strong className="font-semibold">{store.name}</strong>
                </p>
                <p className="mt-1 text-sm text-muted">{store.steps}</p>
                <a href={store.url} target="_blank" rel="noopener noreferrer" className={`mt-4 inline-flex items-center ${SECONDARY_BUTTON}`}>
                  Administrar en {store.name}
                </a>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={onPortal} className={`mt-4 ${SECONDARY_BUTTON}`}>
                {opening ? 'Abriendo…' : 'Administrar suscripción'}
              </button>
            )}
          </div>
        )
      })}
      {revoked ? (
        <p className="mt-1 text-sm text-muted">
          PRO se desactivó por {revoked.revokedReason === 'dispute' ? 'una disputa del pago' : 'el reembolso del pago'}.
        </p>
      ) : null}
      {granted && plan.grantUntil ? (
        <p className="mt-1 text-sm text-muted">Tienes PRO hasta el {day(lastDay(plan.grantUntil))}, sin cobro automático.</p>
      ) : null}
    </section>
  )
}
