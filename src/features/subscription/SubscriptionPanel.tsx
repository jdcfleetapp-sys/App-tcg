import { Check, CircleCheck, Minus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { FREE_BINDER_LIMIT } from '../../services/binders'
import { FREE_ACTIVE_LISTING_LIMIT } from '../../services/market'
import {
  billingUrl,
  FREE_DAILY_GRADED,
  FREE_DAILY_SCANS,
  hasGrant,
  isProSubscription,
  PRO_DAILY_GRADED,
  PRO_DAILY_SCANS,
  PRO_LISTING_LIMIT,
  PRO_PAGE_CARDS,
  PRO_PRICE_MXN,
} from '../../services/subscription'
import { clearCheckoutReturn, readCheckoutReturn } from './checkoutReturn'
import { buildInventoryCsv } from './inventoryCsv'
import { downloadCsv } from '../../lib/csv'
import { lastDay } from './planDates'
import { refreshSubscription, useSubscription } from './useSubscription'
import { PRO_PUBLIC } from './visibility'

const CARD = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'
const SUPPORT_EMAIL = 'soporte@kardexia.app'

/** `true` y `false` se muestran como incluido o no incluido. */
const PLAN_ROWS: readonly { label: string; hint?: string; free: string | boolean; pro: string | boolean }[] = [
  { label: 'Carpetas', free: String(FREE_BINDER_LIMIT), pro: 'Ilimitadas' },
  { label: 'Escaneos al día', free: String(FREE_DAILY_SCANS), pro: String(PRO_DAILY_SCANS) },
  { label: 'Escanear página de carpeta', hint: `Hasta ${PRO_PAGE_CARDS} cartas en una foto`, free: false, pro: true },
  { label: 'Precios de gradeadas', hint: 'Consultas al día', free: String(FREE_DAILY_GRADED), pro: String(PRO_DAILY_GRADED) },
  {
    label: 'Publicaciones activas',
    hint: 'Vendedores verificados',
    free: String(FREE_ACTIVE_LISTING_LIMIT),
    pro: String(PRO_LISTING_LIMIT),
  },
  { label: 'Exportar inventario a CSV', free: false, pro: true },
  { label: 'Pre-grading', free: false, pro: 'Próximamente' },
]

const QUESTIONS: readonly [string, string][] = [
  [
    '¿Puedo cancelar cuando quiera?',
    'Sí, desde Administrar suscripción, en el portal de Stripe. Conservas PRO hasta el final del periodo pagado.',
  ],
  [
    '¿Qué pasa con mis carpetas si cancelo?',
    `No se borra ninguna. Si tienes más de ${FREE_BINDER_LIMIT}, solo no podrás crear nuevas.`,
  ],
  ['¿Es seguro el pago?', 'Stripe procesa el cobro. Kardexia no ve ni guarda los datos de tu tarjeta.'],
]

const CHECKS = 10
const CHECK_MS = 2000

type Busy = 'checkout' | 'portal' | 'csv' | null

function day(value: string | Date): string {
  return new Date(value).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function SubscriptionPanel() {
  const { plan, ready, pro, canBuy, error: loadError } = useSubscription()
  const { subscription } = plan
  const paying = isProSubscription(subscription)
  const granted = hasGrant(plan)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [welcome, setWelcome] = useState(false)

  useEffect(() => {
    const result = readCheckoutReturn()
    if (!result) return
    clearCheckoutReturn()
    if (result === 'cancelada') setNotice('No se hizo ningún cobro.')
    if (result === 'ok') setConfirming(true)
  }, [])

  // El pago se confirma por el aviso de Stripe al servidor, que puede tardar unos segundos.
  useEffect(() => {
    if (!confirming) return
    let live = true
    let timer = 0
    const check = async (left: number) => {
      const active = await refreshSubscription()
      if (!live) return
      if (!active && left > 1) {
        timer = window.setTimeout(() => void check(left - 1), CHECK_MS)
        return
      }
      setConfirming(false)
      if (active) setWelcome(true)
      else setNotice('Tu pago se está confirmando. Vuelve a abrir esta página en unos minutos.')
    }
    void check(CHECKS)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [confirming])

  // Al volver de Stripe con el botón Atrás el navegador restaura la página tal como estaba.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setBusy(null)
        void refreshSubscription()
      }
    }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  async function run(kind: Exclude<Busy, null>) {
    setBusy(kind)
    setError(null)
    setNotice(null)
    try {
      if (kind !== 'csv') {
        window.location.assign(await billingUrl(kind))
        return
      }
      downloadCsv(await buildInventoryCsv(), `kardexia-inventario-${new Date().toLocaleDateString('sv-SE')}`)
      setBusy(null)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude completar la acción.')
      setBusy(null)
    }
  }

  const unpaid = subscription?.status === 'unpaid' || subscription?.status === 'paused'
  const manageable = paying || unpaid
  const message = error ?? loadError

  const statusText = subscriptionStatus()

  function subscriptionStatus(): string | null {
    if (paying && subscription?.periodEnd) {
      if (subscription.status === 'past_due') return 'No pudimos cobrar tu último pago. Actualiza tu tarjeta para conservar PRO.'
      return subscription.cancelAtPeriodEnd
        ? `Cancelada: conservas PRO hasta el ${day(subscription.periodEnd)}.`
        : `Activa. Se renueva el ${day(subscription.periodEnd)}.`
    }
    if (unpaid) return 'Tu suscripción está detenida por falta de pago. Actualiza tu tarjeta para reactivarla.'
    if (subscription?.revokedReason && !granted) {
      return `PRO se desactivó por ${subscription.revokedReason === 'dispute' ? 'una disputa del pago' : 'el reembolso del pago'}.`
    }
    return null
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      {welcome ? (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-lime/40 bg-lime/15 p-4 text-paper">
          <CircleCheck size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-accent-text" />
          <p>
            <strong className="font-display font-semibold">¡Bienvenido a Kardexia PRO!</strong> Tu suscripción ya está activa.
          </p>
        </div>
      ) : null}
      {confirming ? (
        <p role="status" className={`${CARD} text-sm text-muted`}>
          Confirmando tu pago…
        </p>
      ) : null}
      {notice ? (
        <p role="status" className={`${CARD} text-sm text-paper`}>
          {notice}
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-alert">
          {message}
        </p>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
        <section aria-labelledby="pro-title" className={CARD}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="pro-title" className="font-display text-xl font-bold tracking-tight text-paper">
              Kardexia PRO
            </h2>
            <p className="text-sm text-muted tabular-nums">
              <span className="font-display text-2xl font-bold text-paper">${PRO_PRICE_MXN}</span> MXN al mes
            </p>
          </div>

          <PlanTable />

          {ready && !confirming && !pro && !manageable && canBuy ? (
            <div className="mt-5">
              <button
                type="button"
                disabled={busy != null}
                onClick={() => void run('checkout')}
                className={`w-full sm:w-auto sm:px-8 ${PRIMARY_BUTTON}`}
              >
                {busy === 'checkout' ? 'Abriendo…' : 'Suscribirme'}
              </button>
              <p className="mt-2 text-xs text-muted">Se renueva cada mes hasta que canceles.</p>
              {PRO_PUBLIC ? null : <p className="mt-1 text-xs text-muted">Solo los administradores ven este botón por ahora.</p>}
            </div>
          ) : null}

          <p className="mt-5 border-t border-line pt-4 text-xs text-muted">
            ¿Necesitas factura (CFDI)? Solicítala a{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-accent-text hover:underline">
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </section>

        <div className="space-y-4 lg:space-y-6">
          {!ready ? (
            <div className={CARD}>
              {loadError ? (
                <button type="button" onClick={() => void refreshSubscription()} className={SECONDARY_BUTTON}>
                  Reintentar
                </button>
              ) : (
                <p className="text-sm text-muted">Cargando…</p>
              )}
            </div>
          ) : null}

          {ready && (statusText || granted) ? (
            <section aria-labelledby="plan-title" className={CARD}>
              <h2 id="plan-title" className="font-display text-lg font-semibold tracking-tight text-paper">
                Tu suscripción
              </h2>
              {statusText ? <p className="mt-1 text-sm text-muted">{statusText}</p> : null}
              {granted && plan.grantUntil ? (
                <p className="mt-1 text-sm text-muted">Tienes PRO hasta el {day(lastDay(plan.grantUntil))}, sin cobro automático.</p>
              ) : null}
              {manageable ? (
                <button
                  type="button"
                  disabled={busy != null}
                  onClick={() => void run('portal')}
                  className={`mt-4 ${SECONDARY_BUTTON}`}
                >
                  {busy === 'portal' ? 'Abriendo…' : 'Administrar suscripción'}
                </button>
              ) : null}
            </section>
          ) : null}

          {pro ? (
            <section aria-labelledby="csv-title" className={CARD}>
              <h2 id="csv-title" className="font-display text-lg font-semibold tracking-tight text-paper">
                Exportar inventario (CSV)
              </h2>
              <p className="mt-1 text-sm text-muted">Todas tus carpetas con precios de hoy, para Excel o Google Sheets.</p>
              <button type="button" disabled={busy != null} onClick={() => void run('csv')} className={`mt-4 ${SECONDARY_BUTTON}`}>
                {busy === 'csv' ? 'Preparando…' : 'Descargar CSV'}
              </button>
            </section>
          ) : ready ? (
            <section aria-labelledby="faq-title" className={CARD}>
              <h2 id="faq-title" className="font-display text-lg font-semibold tracking-tight text-paper">
                Preguntas frecuentes
              </h2>
              <dl className="mt-1 divide-y divide-line">
                {QUESTIONS.map(([question, answer]) => (
                  <div key={question} className="py-4 last:pb-0">
                    <dt className="text-sm font-semibold text-paper">{question}</dt>
                    <dd className="mt-1 text-sm text-muted">{answer}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function PlanTable() {
  return (
    <table className="mt-4 w-full text-sm">
      <caption className="sr-only">Qué incluye la cuenta gratuita y qué incluye PRO</caption>
      <thead>
        <tr className="border-b border-line text-xs text-muted">
          <th scope="col" className="pb-2 text-left font-normal">
            <span className="sr-only">Función</span>
          </th>
          <th scope="col" className="w-16 pb-2 text-center font-normal sm:w-24">
            Gratis
          </th>
          <th scope="col" className="w-28 pb-2 text-center font-semibold text-accent-text sm:w-32">
            PRO
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {PLAN_ROWS.map((row) => (
          <tr key={row.label}>
            <th scope="row" className="py-2.5 pr-2 text-left font-normal text-paper">
              {row.label}
              {row.hint ? <span className="block text-xs text-muted">{row.hint}</span> : null}
            </th>
            <td className="py-2.5 text-center text-muted tabular-nums">
              <PlanValue value={row.free} />
            </td>
            <td className="py-2.5 text-center font-semibold text-paper tabular-nums">
              <PlanValue value={row.pro} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PlanValue({ value }: { value: string | boolean }): ReactNode {
  if (typeof value === 'string') return value
  const Icon = value ? Check : Minus
  return (
    <>
      <Icon size={18} aria-hidden="true" className={`mx-auto ${value ? 'text-accent-text' : 'text-muted'}`} />
      <span className="sr-only">{value ? 'Incluido' : 'No incluido'}</span>
    </>
  )
}
