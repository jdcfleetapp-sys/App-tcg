import { useEffect, useState } from 'react'
import { loadProAccess } from '@kardexia/shared/account/proAccess'
import { useAuth } from '../auth/AuthProvider'

export type PlanState = { ready: boolean; pro: boolean }

const known = new Map<string, Promise<boolean>>()

/** Si la cuenta tiene PRO, según `my_pro_access()`. Solo decide qué se muestra: los topes los aplica el servidor. */
export function usePlan(): PlanState {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const [state, setState] = useState<PlanState & { userId: string | null }>({ userId: null, ready: false, pro: false })

  useEffect(() => {
    if (!userId) return
    let active = true
    let request = known.get(userId)
    if (!request) {
      request = loadProAccess()
      known.set(userId, request)
      // Un fallo de red no se guarda: la próxima pantalla vuelve a preguntar.
      request.catch(() => known.delete(userId))
    }
    request
      .then((pro) => active && setState({ userId, ready: true, pro }))
      .catch(() => active && setState({ userId, ready: false, pro: false }))
    return () => {
      active = false
    }
  }, [userId])

  return state.userId === userId && userId ? { ready: state.ready, pro: state.pro } : { ready: false, pro: false }
}
