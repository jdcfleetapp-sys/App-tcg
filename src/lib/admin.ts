import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * Si la cuenta es de administrador según la base. Solo decide qué botones se ven: cada acción de administrador
 * vuelve a comprobarlo en el servidor.
 */
export function useIsAdmin(userId: string | null | undefined): boolean {
  const [adminId, setAdminId] = useState<string | null>(null)
  useEffect(() => {
    if (!userId) return
    let active = true
    void supabase.rpc('is_admin').then(({ data }) => {
      if (active) setAdminId(data === true ? userId : null)
    })
    return () => {
      active = false
    }
  }, [userId])
  return Boolean(userId) && adminId === userId
}
