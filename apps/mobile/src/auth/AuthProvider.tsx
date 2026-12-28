import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { clearProfileAccount } from '../account/profileAccount'
import { supabase, supabaseConfigError } from '../lib/supabase'

type AuthState = { session: Session | null; loading: boolean }

const AuthContext = createContext<AuthState>({ session: null, loading: true })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: !supabaseConfigError })

  useEffect(() => {
    if (supabaseConfigError) return
    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => active && setState({ session: data.session, loading: false }))
      .catch(() => active && setState({ session: null, loading: false }))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Antes de repintar: nombre, foto y plan de la cuenta que salió no deben verse ni un instante.
      if (!session) clearProfileAccount()
      setState({ session, loading: false })
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  return useContext(AuthContext)
}
