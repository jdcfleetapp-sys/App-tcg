import { createBinder, FREE_BINDER_LIMIT, listMyBinders, type BinderRow } from '@kardexia/shared/collection/binders'
import { plural } from '@kardexia/shared/text/plural'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { usePlan } from '../account/usePlan'
import { useProPaywall } from '../account/proPaywall'
import { binderState, refreshBinders, reloadBinder } from '../collection/binderStore'
import { Button, CloseLink, Field, KeyboardSpace, LoadError, Notice, SHEET_SCROLL } from '../components/ui'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { friendlyError } from './scanErrors'
import { saveBatchTo } from './scanSession'

/**
 * Elegir carpeta, o crear una dentro del límite del plan, y guardar ahí las cartas listas. Se monta solo
 * mientras está abierta: empieza con las carpetas que la app ya tiene y las pone al día por detrás.
 */
export function SaveSheet({ copies, onClose, onSaved }: { copies: number; onClose: () => void; onSaved: () => void }) {
  const frozenCopies = useState(copies)[0]
  const { colors } = useTheme()
  const plan = usePlan()
  const paywall = useProPaywall()
  const [binders, setBinders] = useState<BinderRow[] | null>(() => {
    const known = binderState().binders
    return known.length > 0 ? known : null
  })
  const [binderId, setBinderId] = useState(() => binders?.[0]?.id ?? '')
  /** Creadas aquí: una lectura que ya iba en camino no las trae. */
  const createdHere = useRef<BinderRow[]>([])
  const hadBinders = useRef(binders != null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const limit = plan.ready && !plan.pro ? FREE_BINDER_LIMIT : Number.POSITIVE_INFINITY
  const atCap = binders != null && binders.length >= limit

  useEffect(() => {
    let active = true
    listMyBinders()
      .then((fresh) => {
        if (!active) return
        const rows = [...createdHere.current.filter((mine) => !fresh.some((row) => row.id === mine.id)), ...fresh]
        setBinders(rows)
        setBinderId((current) => (rows.some((row) => row.id === current) ? current : (rows[0]?.id ?? '')))
      })
      .catch((reason: unknown) => {
        // Con las carpetas ya en pantalla se puede guardar igual.
        if (active && !hadBinders.current) setLoadError(friendlyError(reason, 'No pude cargar tus carpetas.'))
      })
    return () => {
      active = false
    }
  }, [attempt])

  async function create() {
    if (atCap) {
      setError(`Puedes tener hasta ${FREE_BINDER_LIMIT} carpetas en la cuenta gratuita.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      const created = await createBinder(name)
      createdHere.current = [created, ...createdHere.current]
      setBinders((rows) => [created, ...(rows ?? [])])
      setBinderId(created.id)
      setName('')
    } catch (reason) {
      setError(friendlyError(reason, 'No pude crear la carpeta.'))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    const binder = binders?.find((row) => row.id === binderId)
    if (!binder) {
      setError('Elige o crea una carpeta.')
      return
    }
    setBusy(true)
    setSaving(true)
    setError('')
    try {
      await saveBatchTo(binder)
      // La carpeta pudo crearse aquí y la activa puede ser esta: Explorar y Carpetas deben ver las cartas nuevas.
      void refreshBinders().then(() => reloadBinder(binder.id))
      onSaved()
    } catch (reason) {
      setError(friendlyError(reason, 'No pude guardar el lote.'))
    } finally {
      setBusy(false)
      setSaving(false)
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => (busy ? undefined : onClose())}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: colors.bgBase }]}>
        <KeyboardSpace sheet>
          <ScrollView {...SHEET_SCROLL} contentContainerStyle={styles.body}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]}>
                Guardar en carpeta
              </Text>
              <CloseLink onPress={onClose} disabled={busy} />
            </View>
            <Text style={[type.body, { color: colors.textSecondary }]}>
              {saving ? `Guardando ${plural(frozenCopies, 'carta')}...` : `Listas para guardar: ${plural(frozenCopies, 'carta')}. Las que no tienen coincidencia se quedan en el lote.`}
            </Text>

            {binders == null && !loadError ? <ActivityIndicator color={colors.accentText} /> : null}
            {loadError ? (
              <LoadError
                message={loadError}
                onRetry={() => {
                  setLoadError('')
                  setAttempt((value) => value + 1)
                }}
              />
            ) : null}
            {binders?.length === 0 ? <Text style={[type.body, { color: colors.textSecondary }]}>Todavía no tienes carpetas. Crea la primera aquí abajo.</Text> : null}
            <View accessibilityRole="radiogroup" style={styles.list}>
              {binders?.map((binder) => {
                const active = binder.id === binderId
                return (
                  <Pressable
                    key={binder.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => setBinderId(binder.id)}
                    style={[styles.binder, { borderColor: active ? colors.accentBg : colors.borderSubtle, backgroundColor: colors.bgSurface }]}
                  >
                    <View style={[styles.dot, { borderColor: active ? colors.accentBg : colors.textSecondary, backgroundColor: active ? colors.accentBg : 'transparent' }]} />
                    <Text style={[type.label, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                      {binder.name}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            {binders && atCap ? (
              <>
                <Text style={[type.label, { color: colors.textSecondary }]}>{`Llegaste al máximo de ${FREE_BINDER_LIMIT} carpetas en la cuenta gratuita.`}</Text>
                <Button label="Ver Kardexia PRO" variant="ghost" onPress={paywall.open} />
              </>
            ) : binders ? (
              <View style={styles.create}>
                <Field label="Nueva carpeta" value={name} onChangeText={setName} placeholder="Ej. Pokémon 151" maxLength={80} returnKeyType="done" onSubmitEditing={() => void create()} />
                <Button label="Crear carpeta" variant="ghost" onPress={() => void create()} disabled={!name.trim() || busy} />
              </View>
            ) : null}

            {error ? <Notice tone="error">{error}</Notice> : null}
            <Button label={saving ? `Guardando ${plural(frozenCopies, 'carta')}...` : `Guardar ${plural(frozenCopies, 'carta')}`} onPress={() => void save()} busy={saving} disabled={!binderId || frozenCopies === 0 || busy} />
          </ScrollView>
        </KeyboardSpace>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingHorizontal: space.lg, paddingTop: space.md },
  body: { gap: space.lg, paddingBottom: space.xxl },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  list: { gap: space.sm },
  binder: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, minHeight: 52, paddingHorizontal: space.md },
  dot: { borderRadius: 8, borderWidth: 2, height: 16, width: 16 },
  create: { gap: space.sm },
})
