import { friendlyAuthError, plural, type BinderRow } from '@kardexia/shared'
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Body, Card, Notice, Screen, Title } from '../../components/ui'
import { supabase } from '../../lib/supabase'

type Binders = Pick<BinderRow, 'id' | 'name'>[]

export default function BindersScreen() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const [binders, setBinders] = useState<Binders | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    let active = true
    supabase
      .from('binders')
      .select('id,name')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .then(({ data, error: readError }) => {
        if (!active) return
        if (readError) setError(friendlyAuthError(readError))
        else setBinders((data ?? []) as Binders)
      })
    return () => {
      active = false
    }
  }, [userId])

  return (
    <Screen>
      <Title lead="Tu colección, valuada en tiempo real.">Carpetas</Title>
      {!session ? (
        <SignInPrompt lead="Inicia sesión para ver tus carpetas." />
      ) : (
        <Card>
          {error ? <Notice tone="error">{error}</Notice> : null}
          {binders == null && !error ? <Body muted>Cargando carpetas…</Body> : null}
          {binders ? <Body>{binders.length === 0 ? 'Todavía no tienes carpetas.' : `Tienes ${plural(binders.length, 'carpeta')}.`}</Body> : null}
          {binders?.map((binder) => (
            <Body key={binder.id} muted>
              {binder.name}
            </Body>
          ))}
        </Card>
      )}
    </Screen>
  )
}
