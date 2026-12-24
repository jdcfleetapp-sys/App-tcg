import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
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
  PRO_PRICE_MXN,
} from '../../services/subscription'
import { clearCheckoutReturn, readCheckoutReturn } from './checkoutReturn'
import { buildInventoryCsv, downloadCsv } from './inventoryCsv'
import { lastDay } from './planDates'
import { refreshSubscription, useSubscription } from './useSubscription'
import { PRO_PUBLIC } from './visibility'

const BENEFITS = [
  `Carpetas ilimitadas (gratis: ${FREE_BINDER_LIMIT})`,
  `${PRO_DAILY_SCANS} escaneos al día (gratis: ${FREE_DAILY_SCANS} al día)`,
  `${PRO_DAILY_GRADED} consultas al día de precios de cartas gradeadas (gratis: ${FREE_DAILY_GRADED} al día)`,
  `${PRO_LISTING_LIMIT} publicaciones activas para vendedores verificados (gratis: ${FREE_ACTIVE_LISTING_LIMIT})`,
  'Exportar tu inventario a CSV',
  'Próximamente: pre-grading, incluido en PRO',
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
      setNotice(active ? '¡Listo! Ya tienes Kardexia PRO.' : 'Tu pago se está confirmando. Vuelve a abrir esta página en unos minutos.')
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
      downloadCsv(await buildInventoryCsv())
      setBusy(null)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude completar la acción.')
      setBusy(null)
    }
  }

  const unpaid = subscription?.status === 'unpaid' || subscription?.status === 'paused'
  const manageable = paying || unpaid
  const message = error ?? loadError

  return (
    <div className="space-y-4">
      <section aria-labelledby="pro-title" className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="pro-title" className="font-display text-xl font-bold tracking-tight text-paper">
            Kardexia PRO
          </h2>
          <p className="text-sm text-muted tabular-nums">
            <span className="font-display text-xl font-bold text-paper">${PRO_PRICE_MXN}</span> MXN al mes
          </p>
        </div>
        <ul className="mt-4 space-y-2 text-sm text-paper">
          {BENEFITS.map((benefit) => (
            <li key={benefit} className="flex gap-2">
              <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-accent-text" />
              {benefit}
            </li>
          ))}
        </ul>

        {granted && plan.grantUntil ? (
          <p className="mt-4 text-sm text-muted">Tienes PRO hasta el {day(lastDay(plan.grantUntil))}, sin cobro automático.</p>
        ) : null}
        {paying && subscription?.periodEnd ? (
          <p className="mt-4 text-sm text-muted">
            {subscription.status === 'past_due'
              ? 'No pudimos cobrar tu último pago. Actualiza tu tarjeta para conservar PRO.'
              : subscription.cancelAtPeriodEnd
                ? `Cancelada: conservas PRO hasta el ${day(subscription.periodEnd)}.`
                : `Activa. Se renueva el ${day(subscription.periodEnd)}.`}
          </p>
        ) : unpaid ? (
          <p className="mt-4 text-sm text-muted">Tu suscripción está detenida por falta de pago. Actualiza tu tarjeta para reactivarla.</p>
        ) : subscription?.revokedReason && !granted ? (
          <p className="mt-4 text-sm text-muted">
            PRO se desactivó por {subscription.revokedReason === 'dispute' ? 'una disputa del pago' : 'el reembolso del pago'}.
          </p>
        ) : null}

        <div className="mt-4">
          {confirming ? (
            <p role="status" className="text-sm text-muted">
              Confirmando tu pago…
            </p>
          ) : !ready ? (
            loadError ? (
              <button type="button" onClick={() => void refreshSubscription()} className={SECONDARY_BUTTON}>
                Reintentar
              </button>
            ) : (
              <p className="text-sm text-muted">Cargando…</p>
            )
          ) : manageable ? (
            <button type="button" disabled={busy != null} onClick={() => void run('portal')} className={SECONDARY_BUTTON}>
              {busy === 'portal' ? 'Abriendo…' : 'Administrar suscripción'}
            </button>
          ) : granted || !canBuy ? null : (
            <>
              <button type="button" disabled={busy != null} onClick={() => void run('checkout')} className={PRIMARY_BUTTON}>
                {busy === 'checkout' ? 'Abriendo…' : 'Suscribirme'}
              </button>
              <p className="mt-2 text-xs text-muted">
                Se renueva cada mes. Cancela cuando quieras desde aquí. Pago seguro con Stripe.
              </p>
              {PRO_PUBLIC ? null : <p className="mt-1 text-xs text-muted">Solo los administradores ven este botón por ahora.</p>}
            </>
          )}
        </div>
        {message ? (
          <p role="alert" className="mt-3 text-sm text-alert">
            {message}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mt-3 text-sm text-paper">
            {notice}
          </p>
        ) : null}
      </section>

      {pro ? (
        <section aria-labelledby="csv-title" className="rounded-2xl border border-line bg-surface p-4">
          <h2 id="csv-title" className="font-display text-lg font-semibold tracking-tight text-paper">
            Exportar inventario
          </h2>
          <p className="mt-1 text-sm text-muted">Todas tus carpetas con precios de hoy, para Excel o Google Sheets.</p>
          <button type="button" disabled={busy != null} onClick={() => void run('csv')} className={`mt-3 ${SECONDARY_BUTTON}`}>
            {busy === 'csv' ? 'Preparando…' : 'Descargar CSV'}
          </button>
        </section>
      ) : null}
    </div>
  )
}
