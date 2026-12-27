import { useEffect, useState } from 'react'
import { loadProAccess } from '@kardexia/shared/account/proAccess'
import { useAuth } from '../auth/AuthProvider'
import { profileAccount } from './profileAccount'

export type PlanState = { ready: boolean; pro: boolean }

const known = new Map<string, Promise<boolean>>()

/** Si la cuenta tiene PRO, según `my_pro_access()`. Solo decide qué se muestra: los topes los aplica el servidor. */
export function usePlan(): PlanState {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const cached = profileAccount()
  const seeded = Boolean(userId && cached.userId === userId && cached.roleReady)
  const [state, setState] = useState<PlanState & { userId: string | null }>({
    userId: seeded ? userId : null,
    ready: seeded,
    pro: seeded ? cached.pro : false,
  })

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
      .catch(() => active && setState((current) => (current.userId === userId && current.ready ? current : { userId, ready: false, pro: false })))
    return () => {
      active = false
    }
  }, [userId])

  if (state.userId === userId && userId) return { ready: state.ready, pro: state.pro }
  if (seeded) return { ready: true, pro: cached.pro }
  return { ready: false, pro: false }
}
