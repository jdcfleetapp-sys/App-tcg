import Ionicons from '@expo/vector-icons/Ionicons'
import { DISPLAY_CURRENCIES } from '@kardexia/shared/pricing/currency'
import type { WesternLanguage } from '@kardexia/shared/pricing/priceEngine'
import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { setCardLang, setCurrency, usePreferences } from '../prefs/preferences'
import { fonts, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { CardGlyph } from './kit'

const LANGUAGES: { value: WesternLanguage; label: string }[] = [
  { value: 'ES-LATAM', label: 'ES-LATAM' },
  { value: 'EN', label: 'EN' },
]

/** `Idioma de la carta`: cambia imagen, nombre y precio en toda la app. */
export function LanguageCapsule({ language }: { language?: WesternLanguage }) {
  const { colors } = useTheme()
  const prefs = usePreferences()
  const cardLang = language ?? prefs.cardLang
  return (
    <View style={[styles.capsule, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <View accessibilityLabel="Idioma de la carta" style={styles.lead}>
        <CardGlyph color={colors.textSecondary} size={15} />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Idioma de la carta" style={[styles.switch, { backgroundColor: colors.bgSubtle }]}>
        {LANGUAGES.map((option) => {
          const active = option.value === cardLang
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => setCardLang(option.value)}
              hitSlop={{ top: 6, bottom: 6 }}
              style={[styles.option, active ? { backgroundColor: colors.accentBg } : null]}
            >
              <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary, fontFamily: active ? fonts.bold : fonts.medium }]}>{option.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** Moneda en la que se muestran los precios. Los cálculos siguen en MXN. */
export function CurrencyPicker() {
  const { colors } = useTheme()
  const { currency } = usePreferences()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Moneda: ${currency}`}
        onPress={() => setOpen(true)}
        hitSlop={4}
        style={[styles.capsule, styles.currency, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}
      >
        <Text style={[type.caption, { color: colors.textPrimary, fontFamily: fonts.bold }]}>{currency}</Text>
        <Ionicons name="chevron-down" size={13} color={colors.textSecondary} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Cerrar" style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={[styles.menu, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[type.label, styles.menuTitle, { color: colors.textSecondary }]}>Moneda</Text>
            {DISPLAY_CURRENCIES.map((option) => {
              const active = option === currency
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  onPress={() => {
                    setCurrency(option)
                    setOpen(false)
                  }}
                  style={({ pressed }) => [styles.menuItem, pressed ? { backgroundColor: colors.bgSubtle } : null]}
                >
                  <Text style={[type.body, { color: colors.textPrimary, fontFamily: active ? fonts.bold : fonts.body }]}>{option}</Text>
                  {active ? <Ionicons name="checkmark" size={18} color={colors.accentText} /> : null}
                </Pressable>
              )
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  capsule: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, minHeight: 38, paddingLeft: space.sm, paddingRight: 3 },
  lead: { alignItems: 'center', justifyContent: 'center' },
  switch: { borderRadius: radius.pill, flexDirection: 'row', padding: 2 },
  option: { alignItems: 'center', borderRadius: radius.pill, justifyContent: 'center', minHeight: 32, paddingHorizontal: space.md },
  currency: { gap: 4, paddingHorizontal: space.md },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)', flex: 1, justifyContent: 'center', padding: space.xxl },
  menu: { borderRadius: radius.container, borderWidth: 1, paddingVertical: space.sm },
  menuTitle: { letterSpacing: 0.6, paddingHorizontal: space.lg, paddingVertical: space.sm, textTransform: 'uppercase' },
  menuItem: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: space.lg },
})
