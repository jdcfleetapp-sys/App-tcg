import { useAuth } from '../auth/AuthProvider'
import { useProfileAccount } from './profileAccount'

export type PlanState = { ready: boolean; pro: boolean }

/**
 * Si la cuenta tiene PRO, según `my_pro_access()`. Sale del mismo estado que Perfil: comprar PRO se refleja en todas las
 * pantallas a la vez. Solo decide qué se muestra: los topes los aplica el servidor.
 */
export function usePlan(): PlanState {
  const { session } = useAuth()
  const account = useProfileAccount()
  const ready = Boolean(session) && account.userId === session?.user.id && account.roleReady
  return { ready, pro: ready && account.pro }
}
