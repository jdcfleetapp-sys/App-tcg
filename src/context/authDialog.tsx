import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { AuthModal } from '../components/AuthModal'

type AuthDialogValue = {
  openAuth: () => void
}

const AuthDialogContext = createContext<AuthDialogValue | null>(null)

export function AuthDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const value = useMemo<AuthDialogValue>(() => ({ openAuth: () => setOpen(true) }), [])

  return (
    <AuthDialogContext.Provider value={value}>
      {children}
      <AuthModal open={open} onClose={() => setOpen(false)} />
    </AuthDialogContext.Provider>
  )
}

export function useAuthDialog(): AuthDialogValue {
  const value = useContext(AuthDialogContext)
  if (!value) throw new Error('useAuthDialog tiene que usarse dentro de AuthDialogProvider.')
  return value
}
