import Ionicons from '@expo/vector-icons/Ionicons'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Body, Button, CloseLink, Notice } from '../components/ui'
import { listProPackages, purchasePro, restoreProPurchases, type PurchaseFailure } from '../lib/purchases'
import { profileAccount, refreshProfileAccount } from './profileAccount'
import { PRO_BENEFITS, proPriceText } from './proStatus'
import { fonts, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

type PaywallApi = { open: () => void; close: () => void }

/** Tras comprar o restaurar, Perfil, Carpetas y Escanear pasan a PRO sin reiniciar la app. */
function refreshPlan() {
  const userId = profileAccount().userId
  if (!userId) return
  void refreshProfileAccount(userId)
  // El aviso de la tienda al servidor puede tardar unos segundos.
  setTimeout(() => {
    if (profileAccount().userId === userId) void refreshProfileAccount(userId)
  }, 6000)
}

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

/** Beneficios, precio y compra. Va igual en la hoja de PRO y en `Perfil → PRO`. */
export function ProPlan() {
  const { colors } = useTheme()
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null)
  const [price, setPrice] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<PurchaseFailure | null>(null)

  useEffect(() => {
    let active = true
    void listProPackages().then((packs) => {
      if (active) setPrice(packs[0]?.priceString ?? null)
    })
    return () => {
      active = false
    }
  }, [])

  async function buy() {
    setBusy('buy')
    setError(null)
    setNotice(null)
    const result = await purchasePro()
    setBusy(null)
    if (!result.ok) setError(result)
    else {
      refreshPlan()
      setNotice(result.pro ? 'Kardexia PRO quedó activo en esta cuenta.' : 'La compra se registró. El plan se actualiza en unos segundos.')
    }
  }

  async function restore() {
    setBusy('restore')
    setError(null)
    setNotice(null)
    const result = await restoreProPurchases()
    setBusy(null)
    if (!result.ok) setError(result)
    else {
      if (result.pro) refreshPlan()
      setNotice(result.pro ? 'Restauré tu suscripción PRO.' : 'No encontré una compra PRO en esta cuenta de la tienda.')
    }
  }

  return (
    <View style={styles.plan}>
      <Body muted>Una suscripción para escanear más y guardar sin tope de carpetas.</Body>
      {PRO_BENEFITS.map((item) => (
        <View key={item} style={styles.benefit}>
          <Ionicons name="checkmark-circle" size={20} color={colors.accentText} />
          <Text style={[type.body, styles.benefitText, { color: colors.textPrimary }]}>{item}</Text>
        </View>
      ))}
      <Text style={[type.title, { color: colors.textPrimary, fontFamily: fonts.title }]}>{proPriceText(price)}</Text>
      {error ? <Notice tone={error.tone}>{error.message}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <Button label="Suscribirme" busy={busy === 'buy'} disabled={busy != null} onPress={() => void buy()} />
      <Button label="Restaurar compras" variant="ghost" busy={busy === 'restore'} disabled={busy != null} onPress={() => void restore()} />
      <Text style={[type.caption, { color: colors.textSecondary }]}>
        El cobro lo hace Google Play o App Store. La suscripción se renueva sola hasta que la canceles en la tienda. Al continuar aceptas los Términos y la Privacidad de kardexia.app.
      </Text>
    </View>
  )
}

function ProPaywall({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme()
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: colors.bgBase }]}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary, flex: 1 }]}>
            Kardexia PRO
          </Text>
          <CloseLink onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <ProPlan />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  head: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  body: { padding: space.lg, paddingBottom: space.xxl },
  plan: { gap: space.md },
  benefit: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  benefitText: { flex: 1 },
})
