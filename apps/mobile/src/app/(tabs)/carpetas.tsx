import { listMyBinders, type BinderRow } from '@kardexia/shared/collection/binders'
import { plural } from '@kardexia/shared/text/plural'
import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Body, Card, Notice, Screen, Title } from '../../components/ui'
import { friendlyError } from '../../scanner/scanErrors'

export default function BindersScreen() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const [binders, setBinders] = useState<BinderRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Al volver del escáner puede haber una carpeta nueva.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return
      let active = true
      listMyBinders()
        .then((rows) => {
          if (!active) return
          setError(null)
          setBinders(rows)
        })
        .catch((reason: unknown) => {
          if (active) setError(friendlyError(reason, 'No pude cargar tus carpetas.'))
        })
      return () => {
        active = false
      }
    }, [userId]),
  )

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
