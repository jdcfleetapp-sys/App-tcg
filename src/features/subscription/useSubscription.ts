import { useSyncExternalStore } from 'react'
import { supabase } from '../../lib/supabase'
import { getMyPlan, hasGrant, isProSubscription, type Plan } from '../../services/subscription'
import { PRO_PUBLIC } from './visibility'

type Snapshot = {
  userId: string | null
  plan: Plan
  /** Falso mientras no se sepa: no hay que mostrar topes de la cuenta gratuita a quien ya paga. */
  ready: boolean
  pro: boolean
  /** Si se le ofrece comprar PRO. */
  canBuy: boolean
  error: string | null
}

const empty: Snapshot = {
  userId: null,
  plan: { subscription: null, grantUntil: null },
  ready: false,
  pro: false,
  canBuy: PRO_PUBLIC,
  error: null,
}
let snapshot = empty
let started = false
const listeners = new Set<() => void>()

function commit(next: Snapshot) {
  snapshot = next
  for (const listener of listeners) listener()
}

/** Vuelve a leer la suscripción. Devuelve si la cuenta tiene PRO. */
export async function refreshSubscription(): Promise<boolean> {
  const { userId } = snapshot
  if (!userId) return false
  try {
    const plan = await getMyPlan(userId)
    if (snapshot.userId !== userId) return false
    commit({ ...snapshot, plan, ready: true, pro: isProSubscription(plan.subscription) || hasGrant(plan), error: null })
  } catch (reason: unknown) {
    if (snapshot.userId !== userId) return false
    commit({ ...snapshot, error: reason instanceof Error ? reason.message : 'No pude cargar tu suscripción.' })
  }
  return snapshot.pro
}

async function checkAdmin(userId: string) {
  const { data } = await supabase.rpc('is_admin')
  if (data === true && snapshot.userId === userId) commit({ ...snapshot, canBuy: true })
}

function start() {
  if (started) return
  started = true
  supabase.auth.onAuthStateChange((_event, session) => {
    const userId = session?.user.id ?? null
    if (userId === snapshot.userId) return
    commit({ ...empty, userId })
    // Supabase bloquea sus propias llamadas mientras avisa del cambio de sesión.
    if (!userId) return
    window.setTimeout(() => {
      void refreshSubscription()
      if (!PRO_PUBLIC) void checkAdmin(userId)
    }, 0)
  })
}

function subscribe(listener: () => void) {
  start()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSubscription(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => empty)
}

/** Tope para la pantalla: el gratuito solo cuando consta que la cuenta no es PRO. */
export function usePlanLimit(free: number, pro = Number.POSITIVE_INFINITY): number {
  const state = useSubscription()
  return state.ready && !state.pro ? free : pro
}
