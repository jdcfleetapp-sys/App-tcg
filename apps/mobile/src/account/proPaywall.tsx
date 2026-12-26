import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Body, Button, Notice } from '../components/ui'
import { listProPackages, purchasePro, purchasesStatus, restoreProPurchases } from '../lib/purchases'
import { fonts, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

const BENEFITS = [
  'Escanear una página de carpeta (hasta 12 cartas)',
  '50 lecturas diarias',
  'Carpetas ilimitadas',
] as const

type PaywallApi = { open: () => void; close: () => void }

const PaywallContext = createContext<PaywallApi>({ open: () => undefined, close: () => undefined })

export function useProPaywall(): PaywallApi {
  return useContext(PaywallContext)
}

export function ProPaywallProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false)
  const open = useCallback(() => setVisible(true), [])
  const close = useCallback(() => setVisible(false), [])
  const value = useMemo(() => ({ open, close }), [open, close])
  return (
    <PaywallContext.Provider value={value}>
      {children}
      <ProPaywall visible={visible} onClose={close} />
    </PaywallContext.Provider>
  )
}

export function ProPaywall({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme()
  const [busy, setBusy] = useState(false)
  const [price, setPrice] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function loadPrice() {
    const packs = await listProPackages()
    setPrice(packs[0]?.priceString ?? null)
  }

  async function buy() {
    setBusy(true)
    setError(null)
    setNotice(null)
    const result = await purchasePro()
    setBusy(false)
    if (!result.ok) setError(result.message)
    else {
      setNotice(result.pro ? 'Kardexia PRO quedó activo en esta cuenta.' : 'La compra se registró. El plan se actualiza en unos segundos.')
    }
  }

  async function restore() {
    setBusy(true)
    setError(null)
    const result = await restoreProPurchases()
    setBusy(false)
    if (!result.ok) setError(result.message)
    else setNotice(result.pro ? 'Restauré tu suscripción PRO.' : 'No encontré una compra PRO en esta cuenta de la tienda.')
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onShow={() => void loadPrice()}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: colors.bgBase }]}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary, flex: 1 }]}>
            Kardexia PRO
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text style={[type.label, { color: colors.accentText }]}>Cerrar</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Body muted>Una suscripción para escanear más y guardar sin tope de carpetas.</Body>
          {BENEFITS.map((item) => (
            <Text key={item} style={[type.body, { color: colors.textPrimary }]}>
              {`• ${item}`}
            </Text>
          ))}
          <Text style={[type.title, { color: colors.textPrimary, fontFamily: fonts.title }]}>{price ?? '$79 MXN al mes'}</Text>
          {!price ? <Body muted>El precio real aparece cuando la tienda ya tiene el producto publicado. Mientras tanto se muestra el precio de referencia.</Body> : null}
          {purchasesStatus().reason ? <Notice tone="info">{purchasesStatus().reason ?? ''}</Notice> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          {notice ? <Notice tone="ok">{notice}</Notice> : null}
          <Button label="Suscribirme" busy={busy} onPress={() => void buy()} />
          <Button label="Restaurar compras" variant="ghost" busy={busy} onPress={() => void restore()} />
          <Text style={[type.caption, { color: colors.textSecondary }]}>
            El cobro lo hace Google Play o App Store. La suscripción se renueva sola hasta que la canceles en la tienda. Al continuar aceptas los Términos y la Privacidad de kardexia.app.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  head: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  body: { gap: space.md, padding: space.lg, paddingBottom: space.xxl },
})
