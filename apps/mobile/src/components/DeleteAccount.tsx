import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { deleteMyAccount } from '../account/deleteAccount'
import { deleteConfirmReady, DELETE_WORD } from '../account/deleteAccountLogic'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { Body, Button, Card, Notice } from './ui'

const LOST = 'Se eliminarán de forma permanente tus carpetas, cartas, watchlist, publicaciones y cuenta. Esta acción no se puede deshacer.'
const STORE = 'Si tienes Kardexia PRO, cancela la suscripción en Google Play o App Store para evitar cobros futuros.'

export function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <Text style={[type.label, { color: colors.textSecondary }]}>Zona de peligro</Text>
      <Body muted>Borra tu cuenta y todos sus datos. No se puede deshacer.</Body>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={[styles.danger, { borderColor: colors.statusDown }]}
      >
        <Text style={[type.label, { color: colors.statusDown }]}>Eliminar cuenta</Text>
      </Pressable>
      {open ? <DeleteAccountDialog onClose={() => setOpen(false)} onDeleted={onDeleted} /> : null}
    </Card>
  )
}

function DeleteAccountDialog({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const { colors } = useTheme()
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = deleteConfirmReady(word)

  async function confirm() {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteMyAccount()
      onDeleted()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude eliminar la cuenta.')
      setBusy(false)
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onClose()
      }}
    >
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Cerrar" disabled={busy} onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={[styles.dialog, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]}>
            ¿Eliminar tu cuenta?
          </Text>
          <Body muted>{LOST}</Body>
          <Notice tone="info">{STORE}</Notice>
          <Text style={[type.label, { color: colors.textSecondary }]}>{`Escribe ${DELETE_WORD} para confirmar`}</Text>
          <TextInput
            accessibilityLabel={`Escribe ${DELETE_WORD} para confirmar`}
            value={word}
            onChangeText={setWord}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
            placeholder={DELETE_WORD}
            placeholderTextColor={colors.textSecondary}
            style={[styles.input, type.body, { color: colors.textPrimary, backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}
          />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button label="Cancelar" variant="ghost" disabled={busy} onPress={onClose} />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready || busy, busy }}
            disabled={!ready || busy}
            onPress={() => void confirm()}
            style={[styles.destroy, { backgroundColor: colors.statusDown, opacity: !ready || busy ? 0.45 : 1 }]}
          >
            <Text style={[type.label, { color: '#FFFFFF' }]}>{busy ? 'Eliminando…' : 'Eliminar permanentemente'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  danger: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center', minHeight: 48, paddingHorizontal: space.xl },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)', flex: 1, justifyContent: 'flex-end', padding: space.lg },
  dialog: { borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.lg },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 48, paddingHorizontal: space.md },
  destroy: { alignItems: 'center', borderRadius: radius.pill, justifyContent: 'center', minHeight: 48, paddingHorizontal: space.xl },
})
