import { friendlyError } from '@kardexia/shared/text/friendlyError'
import type { CardImageSource } from '@kardexia/shared/catalog/cardImages'
import { variantLabel } from '@kardexia/shared/pricing/cardVariants'
import { besidesLabel, copiesBesides, stackForCard } from '@kardexia/shared/collection/binderCopies'
import type { BinderCardRow } from '@kardexia/shared/types/binders'
import type { PriceChange } from '@kardexia/shared/pricing/priceChange'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { exploreLanguageBadge } from '@kardexia/shared/catalog/exploreLanguage'
import { hasSpanishCard } from '@kardexia/shared/catalog/sets'
import { router } from 'expo-router'
import { memo, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useAuth } from '../auth/AuthProvider'
import { addCopy, changeQuantity, useBinders } from '../collection/binderStore'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { AddButton, CardArt, DeltaChip, QuantityPill } from './kit'

export type TileCard = CardImageSource & {
  id: string
  name: string
  numberLabel: string
  setName: string
  imageEs?: string | null
  imageEn?: string | null
  priceMxn: number | null
  variantId?: string | null
  pricePending?: boolean
}

type Props = {
  card: TileCard
  language: CardLanguage
  delta?: PriceChange
  money: (mxn: number | null | undefined) => string
  onPress: () => void
}

/** Tarjeta de la cuadrícula: el precio es el Mercado (100 %) de la variante cotizada. */
export const CardTile = memo(function CardTile({ card, language, delta, money, onPress }: Props) {
  const { colors } = useTheme()
  const variant = card.variantId ?? 'normal'
  const { stack, besides } = useCopyStack(card.id, variant)
  const showVariant = card.priceMxn != null && variant !== 'normal'
  const [spanish, setSpanish] = useState<{ id: string; ok: boolean } | null>(null)
  const spanishAvailable = language === 'ES-LATAM' && spanish?.id === card.id ? spanish.ok : null
  useEffect(() => {
    if (language !== 'ES-LATAM' || card.id.startsWith('ja:')) return
    let live = true
    void hasSpanishCard(card.id)
      .then((ok) => {
        if (live) setSpanish({ id: card.id, ok })
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [card.id, language])
  return (
    <View style={[styles.tile, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${card.name}, ${card.numberLabel}`} onPress={onPress} style={({ pressed }) => [styles.press, pressed ? { opacity: 0.85 } : null]}>
        <CardArt card={card} language={language} label={card.name} style={styles.art} />
        <View style={styles.text}>
          <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
            {card.name}
          </Text>
          <View style={styles.meta}>
            <Text style={[type.caption, styles.metaText, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail">
              {[card.numberLabel, card.setName].filter(Boolean).join(' · ')}
            </Text>
            <Text style={[type.caption, styles.badge, { borderColor: colors.borderSubtle, color: colors.textSecondary }]} numberOfLines={1}>
              {exploreLanguageBadge({ cardId: card.id, userLang: language, cardLang: language, imageEs: card.imageEs, imageEn: card.imageEn, spanishAvailable })}
            </Text>
          </View>
        </View>
      </Pressable>
      <View style={styles.foot}>
        <View style={styles.priceRow}>
          <Text style={[type.body, numeric, styles.price, { color: colors.textPrimary, fontSize: 15 }]}>
            {card.pricePending ? '…' : money(card.priceMxn)}
          </Text>
          {showVariant ? (
            <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
              {variantLabel(variant)}
            </Text>
          ) : null}
          <DeltaChip delta={delta} />
        </View>
        <View style={styles.footRow}>
          <Text style={[type.caption, styles.besides, { color: colors.accentText }]} numberOfLines={1}>
            {besides || ' '}
          </Text>
          <QuickCopy cardId={card.id} name={card.name} language={language} variant={variant} stack={stack} />
        </View>
      </View>
    </View>
  )
})

/** La pila que cambia `- 1 +` en la carpeta activa y el aviso de las demás copias de la carta. */
function useCopyStack(cardId: string, variant: string): { stack: BinderCardRow | null; besides: string } {
  const { session } = useAuth()
  const { cards } = useBinders()
  if (!session) return { stack: null, besides: '' }
  const stack = stackForCard(cards, cardId, variant)
  return { stack, besides: besidesLabel(copiesBesides(cards, cardId, stack)) }
}

/** `+` o `- 1 +` sobre la carpeta activa. Solo cuenta y cambia copias sin gradear. */
function QuickCopy({ cardId, name, language, variant, stack }: { cardId: string; name: string; language: CardLanguage; variant: string; stack: BinderCardRow | null }) {
  const { session } = useAuth()
  const { colors } = useTheme()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(task: () => Promise<unknown>) {
    setPending(true)
    setError(null)
    try {
      await task()
    } catch (reason) {
      setError(friendlyError(reason, 'No pude actualizar la carpeta.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <View style={styles.quick}>
      {stack ? (
        <QuantityPill quantity={stack.quantity} pending={pending} onChange={(next) => void run(() => changeQuantity(stack.id, next))} />
      ) : (
        <AddButton
          pending={pending}
          label={session ? `Agregar ${name} a la carpeta activa` : 'Iniciar sesión'}
          onPress={() => {
            if (!session) {
              router.push('/acceso')
              return
            }
            void run(() => addCopy({ cardId, language, condition: 'NM', variant }))
          }}
        />
      )}
      {error ? (
        <Text style={[type.caption, { color: colors.statusDown, maxWidth: 120, textAlign: 'right' }]} numberOfLines={2}>
          {error}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { borderRadius: radius.card, borderWidth: 1, flex: 1, justifyContent: 'space-between', overflow: 'hidden' },
  press: { gap: space.sm, padding: space.sm },
  art: { aspectRatio: 0.716, borderRadius: 8, width: '100%' },
  text: { gap: 2 },
  meta: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  metaText: { flexShrink: 1, minWidth: 0 },
  badge: { borderRadius: 4, borderWidth: 1, flexShrink: 0, fontSize: 10, lineHeight: 14, paddingHorizontal: 4 },
  foot: { gap: 6, paddingBottom: space.sm, paddingHorizontal: space.sm },
  priceRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, width: '100%' },
  price: { flexGrow: 1, flexShrink: 0 },
  footRow: { alignItems: 'center', flexDirection: 'row', gap: space.xs, justifyContent: 'space-between' },
  besides: { flex: 1, minWidth: 0 },
  quick: { alignItems: 'flex-end', gap: 4 },
})
