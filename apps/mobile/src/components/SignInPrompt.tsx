import { useRouter } from 'expo-router'
import { Body, Button, Card } from './ui'

export function SignInPrompt({ lead }: { lead: string }) {
  const router = useRouter()
  return (
    <Card>
      <Body muted>{lead}</Body>
      <Button label="Iniciar sesión" onPress={() => router.push('/acceso')} />
    </Card>
  )
}
