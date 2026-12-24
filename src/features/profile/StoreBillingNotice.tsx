import type { Plan } from '../../services/subscription'
import { storeBilling } from '../subscription/PlanStatus'

/** Kardexia no puede cancelar un cobro de App Store o Google Play: solo la persona, desde su tienda. */
export function StoreBillingNotice({ plan }: { plan: Plan }) {
  const store = storeBilling(plan)
  if (!store) return null
  return (
    <div role="alert" className="mt-4 rounded-xl border border-alert p-3 text-sm text-paper">
      <p>
        Tu suscripción Kardexia PRO está contratada a través de {store.name}. Eliminar tu cuenta aquí no detiene la renovación
        automática; recuerda cancelarla en los ajustes de tu tienda.
      </p>
      <a href={store.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-accent-text hover:underline">
        Abrir suscripciones de {store.name}
      </a>
    </div>
  )
}
