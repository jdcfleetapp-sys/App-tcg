import { useRouter } from 'expo-router'
import { useAuth } from '../auth/AuthProvider'
import { Body, Button, Card } from './ui'

export function SignInPrompt({ lead }: { lead: string }) {
  const router = useRouter()
  const { loading } = useAuth()
  // Al abrir la app la sesión tarda un instante: pedir que entre a quien ya entró sería un estado falso.
  if (loading) return <Body muted>Revisando tu sesión…</Body>
  return (
    <Card>
      <Body muted>{lead}</Body>
      <Button label="Iniciar sesión" onPress={() => router.push('/acceso')} />
      <Button label="Crear cuenta" variant="ghost" onPress={() => router.push({ pathname: '/acceso', params: { mode: 'signup' } })} />
    </Card>
  )
}
