import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { AuthModal, type AuthMode } from '../components/AuthModal'
import { NewPasswordModal } from '../components/NewPasswordModal'

type AuthDialogValue = {
  openAuth: () => void
}

const AuthDialogContext = createContext<AuthDialogValue | null>(null)

export function AuthDialogProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AuthMode | null>(null)
  const value = useMemo<AuthDialogValue>(() => ({ openAuth: () => setMode('signin') }), [])

  return (
    <AuthDialogContext.Provider value={value}>
      {children}
      {mode ? <AuthModal initialMode={mode} onClose={() => setMode(null)} /> : null}
      <NewPasswordModal onRequest={() => setMode('recover')} />
    </AuthDialogContext.Provider>
  )
}

export function useAuthDialog(): AuthDialogValue {
  const value = useContext(AuthDialogContext)
  if (!value) throw new Error('useAuthDialog tiene que usarse dentro de AuthDialogProvider.')
  return value
}
