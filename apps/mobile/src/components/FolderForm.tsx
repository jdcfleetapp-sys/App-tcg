import type { BinderRow } from '@kardexia/shared/collection/binders'
import { visibilityNote } from '@kardexia/shared/collection/binderShare'
import { useState } from 'react'
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { createFolder, renameFolder } from '../collection/binderStore'
import { friendlyError } from '../scanner/scanErrors'
import { Segmented } from '../scanner/parts'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { Button, Field, Notice } from './ui'

type Props =
  | { visible: boolean; mode: 'create'; onClose: () => void; onDone: (binder: BinderRow) => void }
  | { visible: boolean; mode: 'edit'; binder: BinderRow; onClose: () => void; onDone: (binder: BinderRow) => void }

/** Crear o renombrar una carpeta. El tope de Free también lo valida el servidor. */
export function FolderForm(props: Props) {
  const { visible, onClose } = props
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {visible ? <FolderFormBody {...props} /> : null}
    </Modal>
  )
}

function FolderFormBody(props: Props) {
  const { colors } = useTheme()
  const initial = props.mode === 'edit' ? props.binder : null
  const [name, setName] = useState(initial?.name ?? '')
  const [visibility, setVisibility] = useState<'private' | 'public'>('private')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Ponle nombre a la carpeta.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (props.mode === 'edit') {
        await renameFolder(props.binder.id, trimmed)
        props.onDone({ ...props.binder, name: trimmed.slice(0, 80) })
      } else {
        props.onDone(await createFolder(trimmed, visibility === 'public'))
      }
    } catch (reason) {
      setError(friendlyError(reason, props.mode === 'edit' ? 'No pude renombrar la carpeta.' : 'No pude crear la carpeta.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
      <Pressable accessibilityLabel="Cerrar" style={styles.dismiss} onPress={props.onClose} />
      <View style={[styles.card, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]}>
          {props.mode === 'edit' ? 'Editar carpeta' : 'Nueva carpeta'}
        </Text>
        <Field label="Nombre" value={name} onChangeText={setName} maxLength={80} autoFocus placeholder="Ej. Escarlata y Púrpura" returnKeyType="done" onSubmitEditing={() => void submit()} />
        {props.mode === 'create' ? (
          <View style={styles.block}>
            <Segmented
              options={[
                { value: 'private', label: 'Privada' },
                { value: 'public', label: 'Pública' },
              ]}
              value={visibility}
              onChange={setVisibility}
            />
            <Text style={[type.caption, { color: colors.textSecondary }]}>{visibilityNote(visibility === 'public')}</Text>
          </View>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button label="Cancelar" variant="ghost" disabled={busy} onPress={props.onClose} />
          </View>
          <View style={styles.action}>
            <Button label={props.mode === 'edit' ? 'Guardar' : 'Crear'} busy={busy} onPress={() => void submit()} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)', flex: 1, justifyContent: 'center', padding: space.lg },
  dismiss: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  card: { borderRadius: radius.container, borderWidth: 1, gap: space.lg, padding: space.lg },
  block: { gap: space.sm },
  actions: { flexDirection: 'row', gap: space.md },
  action: { flex: 1 },
})
