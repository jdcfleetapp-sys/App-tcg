import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import type { CardHit } from '@kardexia/shared/catalog/tcgdex'
import type { FxRates } from '@kardexia/shared/pricing/fx'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { printedNumber } from '@kardexia/shared/scanner/matchPipeline'
import { itemQuote, type ScanItem } from '@kardexia/shared/scanner/scanBatch'
import { selectedHit } from '@kardexia/shared/scanner/scanClient'
import { useState, type ReactNode } from 'react'
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, CloseLink, KeyboardSpace } from '../components/ui'
import { usePortfolioMoney } from '../prefs/preferences'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { CardPicture, Chip, ReviewBadge } from './parts'
import { photoNote } from './postSave'
import { ScanSearch } from './ScanSearch'
import { changeItem, chooseCandidate } from './scanSession'

const LANGUAGES: CardLanguage[] = ['ES-LATAM', 'EN', 'JP']
const MAX_QUANTITY = 99

export function ScanDetail({ item, fx, onClose }: { item: ScanItem | null; fx: FxRates; onClose: () => void }) {
  const { colors } = useTheme()
  const [searching, setSearching] = useState(false)
  const close = () => {
    setSearching(false)
    onClose()
  }
  return (
    <Modal visible={item != null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => (searching ? setSearching(false) : close())}>
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.sheet, { backgroundColor: colors.bgBase }]}>
        {item && searching ? (
          <KeyboardSpace sheet>
            <ScanSearch
              initialQuery={scanSearchQuery(item)}
              language={item.language}
              onBack={() => setSearching(false)}
              onPick={(hit) => {
                void chooseCandidate(item.id, hit)
                setSearching(false)
              }}
            />
          </KeyboardSpace>
        ) : item ? (
          <Detail item={item} fx={fx} onClose={close} onSearch={() => setSearching(true)} />
        ) : null}
      </SafeAreaView>
    </Modal>
  )
}

function Detail({ item, fx, onClose, onSearch }: { item: ScanItem; fx: FxRates; onClose: () => void; onSearch: () => void }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const hit = selectedHit(item)
  const name = hit?.name || item.read?.name || 'Carta'
  const number = printedNumber(item.read, hit)
  const quote = itemQuote(item, fx)
  const market = quote?.intercambio ?? item.priceMxn
  const pricePending = item.priceMxn == null && item.variants.length === 1 && item.variants[0]?.id === 'normal' && item.variants[0]?.priceMxn == null
  const muted = { color: colors.textSecondary }
  const note = photoNote(item)
  return (
    <View style={styles.detail}>
      <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
        <Text accessibilityRole="header" style={[type.title, styles.caps, { color: colors.textPrimary, flex: 1 }]}>
          Detalle de escaneo
        </Text>
        <CloseLink label="Listo" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, space.md) + space.xl }]} keyboardShouldPersistTaps="handled">
        <View style={styles.pair}>
          <View style={styles.figure}>
            {item.previewUrl ? (
              <Image
                source={{ uri: item.previewUrl }}
                accessibilityLabel="Tu foto"
                resizeMode={note ? 'contain' : 'cover'}
                style={[styles.art, { backgroundColor: colors.bgSubtle }]}
              />
            ) : (
              <View style={[styles.art, styles.blank, { borderColor: colors.borderSubtle }]}>
                <Text style={[type.caption, muted]}>Sin foto</Text>
              </View>
            )}
            <Text style={[type.caption, styles.caption, muted]}>TU FOTO</Text>
            {note && item.previewUrl ? <Text style={[type.caption, styles.note, muted]}>{note}</Text> : null}
          </View>
          <View style={styles.figure}>
            <CardPicture hit={hit} language={item.language} size="high" label={name} style={styles.art} />
            <Text style={[type.caption, styles.caption, muted]}>COINCIDENCIA</Text>
          </View>
        </View>

        <View style={styles.block}>
          <Text style={[type.title, { color: colors.textPrimary }]}>{name}</Text>
          <Text style={[type.caption, numeric, muted]}>{[number, hit?.setName].filter(Boolean).join(' · ') || 'Sin coincidencia'}</Text>
          {item.confidence === 'review' && item.status === 'ready' ? <ReviewBadge /> : null}
          {item.message ? <Text style={[type.label, muted]}>{item.message}</Text> : null}
        </View>

        {item.selectedId ? (
          <>
            <View style={[styles.prices, { borderColor: colors.borderSubtle }]}>
              <Level label={PRICE_LEVEL_LABEL.mercado} value={market} pending={pricePending} />
              <Level label={PRICE_LEVEL_LABEL.trato} value={quote?.efectivo ?? null} pending={pricePending} />
            </View>
            <Choice label="Idioma">
              {LANGUAGES.map((language) => (
                <Chip key={language} label={language} active={item.language === language} onPress={() => void changeItem(item.id, { language })} />
              ))}
            </Choice>
            {pricePending ? null : (
              <Choice label="Variante">
                {item.variants.map((variant) => (
                  <Chip key={variant.id} label={variant.label} active={item.variant === variant.id} onPress={() => void changeItem(item.id, { variant: variant.id })} />
                ))}
              </Choice>
            )}
            <Choice label="Condición">
              {CONDITIONS.map((condition) => (
                <Chip key={condition} label={condition} active={item.condition === condition} onPress={() => void changeItem(item.id, { condition })} />
              ))}
            </Choice>
            <Choice label="Cantidad">
              <Stepper value={item.quantity} onChange={(quantity) => void changeItem(item.id, { quantity })} />
            </Choice>
          </>
        ) : null}

        {item.candidates.length > 0 ? (
          <View style={styles.block}>
            <Text style={[type.caption, styles.caps, muted]}>Resultados alternativos</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.candidates}>
              {item.candidates.map((candidate) => (
                <Candidate key={candidate.id} hit={candidate} language={item.language} active={candidate.id === item.selectedId} onPress={() => void chooseCandidate(item.id, candidate)} />
              ))}
            </ScrollView>
          </View>
        ) : null}

        <Button label="BUSCAR MANUALMENTE" variant="ghost" onPress={onSearch} />
        <Button label="Listo" onPress={onClose} />
      </ScrollView>
    </View>
  )
}

function scanSearchQuery(item: ScanItem): string {
  const name = item.read?.name || selectedHit(item)?.name || ''
  const number = item.read?.number
  const total = item.read?.totalInSet
  if (name && number && total) return `${name} ${number}/${total}`
  if (name && number) return `${name} ${number}`
  return name
}

function Level({ label, value, pending = false }: { label: string; value: number | null; pending?: boolean }) {
  const { colors } = useTheme()
  const money = usePortfolioMoney()
  return (
    <View style={styles.level}>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[type.title, numeric, { color: colors.textPrimary }]}>{pending ? '…' : value == null ? 'Sin precio' : money(value)}</Text>
    </View>
  )
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.block}>
      <Text style={[type.label, { color: colors.textSecondary }]}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  )
}

function Stepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { colors } = useTheme()
  const step = (delta: number) => onChange(Math.min(MAX_QUANTITY, Math.max(1, value + delta)))
  const button = (label: string, delta: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={delta > 0 ? 'Una copia más' : 'Una copia menos'}
      disabled={disabled}
      onPress={() => step(delta)}
      style={[styles.step, { borderColor: colors.borderSubtle, opacity: disabled ? 0.4 : 1 }]}
    >
      <Text style={[type.title, { color: colors.textPrimary }]}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={styles.stepper}>
      {button('−', -1, value <= 1)}
      <Text accessibilityLabel={`${value} copias`} style={[type.title, numeric, styles.count, { color: colors.textPrimary }]}>
        {value}
      </Text>
      {button('+', 1, value >= MAX_QUANTITY)}
    </View>
  )
}

function Candidate({ hit, language, active, onPress }: { hit: CardHit; language: CardLanguage; active: boolean; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${hit.name}, ${hit.setName}, ${hit.numberLabel}`}
      onPress={onPress}
      style={[styles.candidate, { borderColor: active ? colors.accentBg : colors.borderSubtle }]}
    >
      <CardPicture hit={hit} language={language} label={hit.name} style={styles.candidateArt} />
      <Text style={[type.caption, { color: colors.textPrimary }]} numberOfLines={1}>
        {hit.name}
      </Text>
      <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={2}>
        {hit.setName}
      </Text>
      <Text style={[type.caption, numeric, { color: colors.textSecondary }]} numberOfLines={1}>
        {hit.numberLabel}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingHorizontal: space.lg, paddingTop: space.md },
  detail: { flex: 1 },
  body: { gap: space.lg, paddingTop: space.md },
  header: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', paddingBottom: space.sm },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  pair: { flexDirection: 'row', gap: space.md },
  figure: { flex: 1, gap: space.xs },
  art: { aspectRatio: 2.5 / 3.5, borderRadius: radius.card, width: '100%' },
  blank: { alignItems: 'center', borderStyle: 'dashed', borderWidth: 1, justifyContent: 'center' },
  caption: { letterSpacing: 0.8, textAlign: 'center' },
  note: { fontSize: 11, lineHeight: 14, textAlign: 'center' },
  block: { gap: space.sm },
  prices: { borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, padding: space.md },
  level: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stepper: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  step: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  count: { minWidth: 32, textAlign: 'center' },
  candidates: { gap: space.sm },
  candidate: { borderRadius: radius.card, borderWidth: 1, gap: 2, padding: space.xs, width: 104 },
  candidateArt: { aspectRatio: 2.5 / 3.5, borderRadius: 8, width: '100%' },
})
