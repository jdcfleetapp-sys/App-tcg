import { friendlyError } from '@kardexia/shared/text/friendlyError'
import Ionicons from '@expo/vector-icons/Ionicons'
import {
  cardImageForLanguage,
  gradedEmptyText,
  gradedMissing,
  gradedOverviewText,
  gradedSourceText,
  priceSourceLabel,
  setCaption,
  sheetHistory,
  sheetQuote,
  sheetStack,
  sheetTitle,
  sheetVariant,
} from '@kardexia/shared/catalog/cardSheet'
import { collectorLabel } from '@kardexia/shared/catalog/collectorNumber'
import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { GRADING_COMPANIES, gradesFor, type GradingCompany } from '@kardexia/shared/catalog/grading'
import { rarityLabel } from '@kardexia/shared/catalog/rarity'
import { isJapaneseCardId } from '@kardexia/shared/catalog/cardLanguage'
import { hasSpanishCard, setIdFromCard } from '@kardexia/shared/catalog/sets'
import { getCardDetail, hasCardPlay, loadCardPlay, type CardDetail, type CardPlay } from '@kardexia/shared/catalog/tcgdex'
import { preferredVariant, resolveVariantId, variantLabel } from '@kardexia/shared/pricing/cardVariants'
import { formatPercent } from '@kardexia/shared/pricing/currency'
import { loadGradedAvailability, loadGradedPrice, type GradedAvailability, type GradedPriceResult } from '@kardexia/shared/pricing/gradedPrices'
import { priceChange, type HistoryRange, type PriceHistoryPoint } from '@kardexia/shared/pricing/priceChange'
import { LATAM_CEILING, LATAM_FLOOR, type CardCondition, type CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { loadCardPriceHistory } from '@kardexia/shared/pricing/priceHistory'
import { percentText, PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { sheetLanguageNotice } from '@kardexia/shared/catalog/exploreLanguage'
import { categoryLabel, energyTypes, formatCardEffectText, stageLabel, translateCardName } from '@kardexia/shared/text/cardEffectText'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAuth } from '../../auth/AuthProvider'
import { addCopy, changeQuantity, openBinder, useBinders } from '../../collection/binderStore'
import { CardArt, Choices, HelpButton, Panel, QuantityPill } from '../../components/kit'
import { PriceChart } from '../../components/PriceChart'
import { PriceGuideSheet } from '../../components/PriceGuideSheet'
import { Button, LoadError, Notice, TextLink } from '../../components/ui'
import { isCardWatched, setCardWatched } from '../../market/api'
import { useFxRates, usePortfolioMoney, usePreferences } from '../../prefs/preferences'
import { fonts, numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Status = 'loading' | 'ready' | 'error'

export default function CardScreen() {
  const params = useLocalSearchParams<{
    id: string
    variant?: string
    name?: string
    numberLabel?: string
    setName?: string
    price?: string
    imageUrl?: string
    imageFallbackUrl?: string
    imageEs?: string
    imageEn?: string
    /** Idioma de la copia, si se abrió desde una carpeta. */
    language?: string
  }>()
  const cardId = String(params.id ?? '')
  const openedVariant = params.variant ? String(params.variant) : null
  const previewName = params.name ? String(params.name) : null
  const previewNumber = params.numberLabel ? String(params.numberLabel) : null
  const previewSet = params.setName ? String(params.setName) : null
  const previewPrice = params.price ? Number(params.price) : null
  const previewImage = params.imageUrl || params.imageEs || params.imageEn || params.imageFallbackUrl || null
  const { colors } = useTheme()
  const prefs = usePreferences()
  const fx = useFxRates()
  const money = usePortfolioMoney()
  const { session } = useAuth()
  const binder = useBinders()
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [watch, setWatch] = useState<{ id: string; on: boolean } | null>(null)
  const [watchBusy, setWatchBusy] = useState(false)
  const [chosenLanguage, setLanguage] = useState<CardLanguage | null>(params.language === 'EN' || params.language === 'ES-LATAM' ? params.language : null)
  const [spanish, setSpanish] = useState<{ id: string; ok: boolean } | null>(null)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [variantId, setVariantId] = useState(openedVariant ?? 'normal')
  const [gradingCompany, setGradingCompany] = useState<GradingCompany | null>(null)
  const [grade, setGrade] = useState<string | null>(null)
  const [graded, setGraded] = useState<{ key: string; result: GradedPriceResult } | null>(null)
  const [availability, setAvailability] = useState<{ id: string; value: GradedAvailability } | null>(null)
  const [history, setHistory] = useState<{ key: string; points: PriceHistoryPoint[]; status: Status } | null>(null)
  const [range, setRange] = useState<HistoryRange>('3M')
  const [play, setPlay] = useState<{ key: string; play: CardPlay | null } | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const openedRef = useRef(openedVariant)
  const spanishKnown = spanish?.id === cardId
  const spanishAvailable = spanish?.ok ?? true
  const language: CardLanguage = spanishKnown && !spanishAvailable ? 'EN' : (chosenLanguage ?? prefs.cardLang)

  useEffect(() => {
    let active = true
    hasSpanishCard(cardId)
      .then((ok) => {
        if (active) setSpanish({ id: cardId, ok })
      })
      .catch(() => {
        if (active) setSpanish({ id: cardId, ok: true })
      })
    getCardDetail(cardId)
      .then((next) => {
        if (!active) return
        setError(null)
        setDetail(next)
        const opened = openedRef.current
        const wanted = opened ? resolveVariantId(opened, next.variants) : null
        setVariantId(next.variants.find((item) => item.id === wanted)?.id ?? preferredVariant(next.variants)?.id ?? 'normal')
      })
      .catch((reason: unknown) => {
        if (active) setError(friendlyError(reason, 'No pude abrir la carta.'))
      })
    return () => {
      active = false
    }
  }, [cardId, attempt])

  const playKey = `${cardId}:${language}`
  useEffect(() => {
    let active = true
    loadCardPlay(cardId, language)
      .then((next) => {
        if (active) setPlay({ key: playKey, play: next })
      })
      .catch(() => {
        if (active) setPlay({ key: playKey, play: null })
      })
    return () => {
      active = false
    }
  }, [cardId, language, playKey])

  const historyKey = `${cardId}:${variantId}:${language}`
  const baseVariant = preferredVariant(detail?.variants ?? [])?.id ?? 'normal'
  const ready = spanishKnown && (detail != null || error != null)
  useEffect(() => {
    if (!ready) return
    let active = true
    loadCardPriceHistory(cardId, variantId, language, baseVariant === variantId)
      .then((points) => {
        if (active) setHistory({ key: historyKey, points, status: 'ready' })
      })
      .catch(() => {
        if (active) setHistory({ key: historyKey, points: [], status: 'error' })
      })
    return () => {
      active = false
    }
  }, [baseVariant, cardId, historyAttempt, historyKey, language, ready, variantId])

  const watcherId = session?.user.id ?? null
  useEffect(() => {
    if (!watcherId) return
    let active = true
    isCardWatched(cardId)
      .then((on) => {
        if (active) setWatch({ id: cardId, on })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [cardId, watcherId])
  const watched = watch?.id === cardId && watch.on

  async function toggleWatch() {
    if (!watcherId) {
      router.push('/acceso')
      return
    }
    const next = !watched
    setWatchBusy(true)
    setWatch({ id: cardId, on: next })
    try {
      await setCardWatched(watcherId, cardId, next)
    } catch (reason) {
      setWatch({ id: cardId, on: !next })
      setNotice({ tone: 'error', text: friendlyError(reason, 'No pude actualizar tu Watchlist.') })
    } finally {
      setWatchBusy(false)
    }
  }

  const gradedKey = `${detail?.id ?? ''}:${gradingCompany ?? ''}:${grade ?? ''}`
  const signedIn = session != null
  useEffect(() => {
    if (!gradingCompany || !grade || !detail || !signedIn) return
    let active = true
    loadGradedPrice({ cardId: detail.id, company: gradingCompany, grade })
      .then((result) => {
        if (active) setGraded({ key: gradedKey, result })
      })
      .catch(() => {
        if (active) setGraded({ key: gradedKey, result: { available: false, medianUsd: null, sampleCount: 0 } })
      })
    return () => {
      active = false
    }
  }, [detail, grade, gradedKey, gradingCompany, signedIn])

  // Tras la primera consulta de una carta se relee qué certificadoras tienen precio.
  const known = availability?.id === cardId ? availability.value : null
  const gradedChecked = known?.checked === true
  useEffect(() => {
    if (gradedChecked) return
    let active = true
    loadGradedAvailability(cardId)
      .then((value) => {
        if (active && value) setAvailability({ id: cardId, value })
      })
      .catch(() => {
        // Sin este dato las certificadoras se muestran todas iguales.
      })
    return () => {
      active = false
    }
  }, [cardId, graded, gradedChecked])

  const selected = sheetVariant(detail, variantId)
  const activeVariant = selected?.id ?? variantId
  // Sin variante de origen no se adivina: el nombre sale cuando la ficha carga.
  const variantName = detail || openedVariant ? variantLabel(activeVariant) : null
  const quoteFor = (quoteLanguage: CardLanguage, quoteCondition = condition) => sheetQuote(detail, variantId, { fx, condition: quoteCondition, language: quoteLanguage })
  const quote = quoteFor(language)
  const enQuote = quoteFor('EN')
  const esQuote = quoteFor('ES-LATAM')
  const title = detail ? sheetTitle(detail, language, previewName) : translateCardName(previewName || 'Carta', language)
  const caption = detail ? setCaption(language, detail) : previewSet ? { primary: previewSet } : null
  const image = detail ? cardImageForLanguage(detail, language) : previewImage ? { src: String(previewImage), fallback: params.imageFallbackUrl ? String(params.imageFallbackUrl) : null } : null
  const numberLabel = collectorLabel(detail?.numberLabel) || collectorLabel(detail?.localId) || previewNumber || '—'
  const rarityName = rarityLabel(detail?.rarity, language)
  const pending = !spanishKnown || (!detail && !error)
  const saveLanguage: CardLanguage = isJapaneseCardId(cardId) ? 'JP' : spanishKnown && !spanishAvailable ? 'EN' : language
  const addBlocked = saving || !binder.cardsReady
  const addBlockedReason = saving ? 'Guardando…' : !binder.cardsReady ? 'Cargando tu carpeta…' : null
  const headlineMxn = detail ? (quote?.intercambio ?? null) : Number.isFinite(previewPrice) ? previewPrice : null
  const nmMxn = condition === 'NM' || !detail ? null : quoteFor(language, 'NM')?.intercambio
  const historyReady = history?.key === historyKey ? history : null
  const historyView = sheetHistory(historyReady?.points ?? [], range, headlineMxn, nmMxn)
  const historyStatus: Status = historyReady?.status ?? 'loading'
  const change = historyStatus === 'ready' ? priceChange(historyView) : null
  const stack = sheetStack(binder.cards, { cardId, language: saveLanguage, condition, variant: activeVariant, variants: detail?.variants ?? [], gradingCompany, grade })
  const gradedResult = graded?.key === gradedKey ? graded.result : null
  const shownPlay = play?.key === playKey ? play.play : null

  async function setQuantity(next: number) {
    if (!session) {
      router.push('/acceso')
      return
    }
    setSaving(true)
    setNotice(null)
    try {
      if (stack) {
        await changeQuantity(stack.id, next)
        return
      }
      if (next < 1) return
      const spanish = isJapaneseCardId(cardId) ? false : spanishKnown ? spanishAvailable : await hasSpanishCard(cardId)
      const languageToSave: CardLanguage = isJapaneseCardId(cardId) ? 'JP' : spanish ? language : 'EN'
      const saved = await addCopy({ cardId, language: languageToSave, condition, variant: activeVariant, quantity: next, gradingCompany, grade })
      setNotice({ tone: 'ok', text: `Sumada a ${saved.name}.` })
    } catch (reason) {
      setNotice({ tone: 'error', text: friendlyError(reason, 'No pude actualizar la carpeta.') })
    } finally {
      setSaving(false)
    }
  }

  function goToSet() {
    if (!detail) return
    router.push({ pathname: '/expansiones/[id]', params: { id: setIdFromCard(detail.id) } })
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={[styles.bar, { backgroundColor: colors.bgBase, borderBottomColor: colors.borderSubtle }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={Platform.OS === 'ios' ? 'Cerrar' : 'Volver'}
          hitSlop={10}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.round, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name={Platform.OS === 'ios' ? 'close' : 'arrow-back'} size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[type.label, { color: colors.textSecondary, flex: 1, textAlign: 'center' }]} numberOfLines={1}>
          {caption?.primary ?? ''}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={watched ? 'Dejar de seguir en Watchlist' : 'Seguir en Watchlist'}
          accessibilityState={{ selected: watched, busy: watchBusy }}
          disabled={watchBusy}
          hitSlop={4}
          onPress={() => void toggleWatch()}
          style={({ pressed }) => [styles.watch, { backgroundColor: watched ? colors.accentBg : colors.bgSubtle, borderColor: watched ? colors.accentBg : colors.borderSubtle, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name={watched ? 'eye' : 'eye-outline'} size={16} color={watched ? colors.accentFg : colors.textPrimary} />
          <Text style={[type.caption, { color: watched ? colors.accentFg : colors.textPrimary, fontFamily: fonts.semibold }]}>{watched ? 'Siguiendo' : 'Seguir'}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {error ? (
          <LoadError
            message={error}
            onRetry={() => {
              setError(null)
              setAttempt((value) => value + 1)
            }}
          />
        ) : null}
        <View style={styles.hero}>
          {image ? (
            <CardArt key={`${cardId}-${language}`} card={{ imageUrl: image.src, imageFallbackUrl: image.fallback }} language={language} size="high" label={title} style={styles.art} />
          ) : (
            <View style={[styles.art, styles.artBlank, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]} />
          )}
        </View>

        <View style={styles.titleBlock}>
          <Text accessibilityRole="header" style={[type.display, { color: colors.textPrimary }]}>
            {title}
          </Text>
          <Text style={[type.body, numeric, { color: colors.textSecondary }]}>
            {[numberLabel, rarityName || null, variantName].filter(Boolean).join(' · ')}
          </Text>
          {caption ? (
            <Pressable accessibilityRole="link" onPress={goToSet} hitSlop={6}>
              <Text style={[type.label, { color: colors.accentText }]}>{caption.primary}</Text>
            </Pressable>
          ) : null}
          <View style={styles.headline}>
            <Text style={[type.display, numeric, { color: colors.textPrimary, fontFamily: fonts.display }]}>{headlineMxn == null && detail ? 'Sin precio' : headlineMxn == null ? '…' : money(headlineMxn)}</Text>
            {change ? (
              <Text style={[type.label, numeric, { color: change.deltaMxn > 0 ? colors.statusUp : change.deltaMxn < 0 ? colors.statusDown : colors.textSecondary }]}>{`${formatPercent(change.deltaPct)} · ${range}`}</Text>
            ) : null}
          </View>
        </View>

        <Field label="Precio por idioma">
          {spanishKnown && spanishAvailable ? (
            <View style={styles.compare} accessibilityRole="radiogroup">
              {(
                [
                  ['EN', enQuote?.intercambio ?? null],
                  ['ES-LATAM', esQuote?.intercambio ?? null],
                ] as const
              ).map(([item, price]) => {
                const active = item === language
                return (
                  <Pressable
                    key={item}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => setLanguage(item)}
                    style={[styles.compareBox, { borderColor: active ? colors.accentBg : colors.borderSubtle, backgroundColor: active ? 'rgba(163,230,53,0.14)' : colors.bgSubtle }]}
                  >
                    <Text style={[type.caption, styles.caps, { color: colors.textSecondary }]}>{item}</Text>
                    <Text style={[type.title, numeric, { color: colors.textPrimary }]}>{pending ? '…' : money(price)}</Text>
                  </Pressable>
                )
              })}
            </View>
          ) : (
            <View style={[styles.compareBox, { borderColor: colors.accentBg, backgroundColor: 'rgba(163,230,53,0.14)' }]}>
              <Text style={[type.caption, styles.caps, { color: colors.textSecondary }]}>EN</Text>
              <Text style={[type.title, numeric, { color: colors.textPrimary }]}>{pending ? '…' : money(enQuote?.intercambio ?? null)}</Text>
            </View>
          )}
          <Text style={[type.caption, { color: colors.textSecondary }]}>
            {!spanishKnown
              ? ' '
              : sheetLanguageNotice({ userLang: prefs.cardLang, sheetLang: language, spanishAvailable }) ??
                (spanishAvailable
                  ? language === 'EN'
                    ? `Viendo precio EN · ${detail ? priceSourceLabel(detail, variantId, language) : 'TCGplayer'}`
                    : `ES-LATAM queda entre el ${percentText(LATAM_FLOOR)} y el ${percentText(LATAM_CEILING)} del precio EN. ${detail ? priceSourceLabel(detail, variantId, language) : 'TCGplayer + Cardmarket'}`
                  : 'Sin precio ES-LATAM todavía · Cotizada en EN')}
          </Text>
        </Field>

        {detail && detail.variants.length > 1 ? (
          <Choices label="Variante" options={detail.variants.map((item) => ({ value: item.id, label: variantLabel(item.id) }))} value={activeVariant} onChange={setVariantId} />
        ) : null}
        <Choices label="Condición" options={CONDITIONS.map((item) => ({ value: item, label: item }))} value={condition} onChange={setCondition} />

        <Panel title="Referencia de precios" action={<HelpButton label="Cómo se calculan estos precios" onPress={() => setGuideOpen(true)} />}>
          {pending ? (
            <ActivityIndicator color={colors.accentText} />
          ) : (
            <View>
              {(
                [
                  [PRICE_LEVEL_LABEL.mercado, quote?.intercambio],
                  [PRICE_LEVEL_LABEL.trato, quote?.efectivo],
                  [PRICE_LEVEL_LABEL.tienda, quote?.tienda],
                ] as const
              ).map(([label, value], index) => (
                <View key={label} style={[styles.priceLine, index > 0 ? { borderTopColor: colors.borderSubtle, borderTopWidth: 1 } : null]}>
                  <Text style={[type.body, { color: colors.textSecondary }]}>{label}</Text>
                  <Text style={[type.body, numeric, { color: colors.textPrimary }]}>{money(value)}</Text>
                </View>
              ))}
            </View>
          )}
          {quote?.intercambio == null && !pending ? (
            <Text style={[type.caption, { color: colors.textSecondary }]}>
              {(detail?.variants.length ?? 0) > 1 ? 'Esta variante no tiene precio de referencia.' : 'No hay precio de referencia para esta carta.'}
            </Text>
          ) : null}
        </Panel>

        <PriceChart
          title="Historial de precio"
          points={historyView}
          status={historyStatus}
          range={range}
          onRange={setRange}
          currency={prefs.currency}
          fx={fx}
          money={money}
          emptyNote="Todavía no hay suficiente historial para esta carta."
          onRetry={() => {
            setHistory(null)
            setHistoryAttempt((value) => value + 1)
          }}
        />

        <Panel title="Gradeadas">
          <Choices
            options={[{ value: 'raw', label: 'Raw' }, ...GRADING_COMPANIES.map((company) => ({ value: company, label: company, dimmed: gradedMissing(known, company) }))]}
            value={gradingCompany ?? 'raw'}
            onChange={(value) => {
              if (value === 'raw') {
                setGradingCompany(null)
                setGrade(null)
                return
              }
              const company = value as GradingCompany
              setGrade((current) => (gradingCompany === company && current ? current : (gradesFor(company)[0] ?? '10')))
              setGradingCompany(company)
            }}
          />
          {!gradingCompany && gradedOverviewText(known) ? (
            <Text style={[type.caption, { color: colors.textSecondary }]}>{gradedOverviewText(known)}</Text>
          ) : null}
          {gradingCompany ? <Choices label="Grado" options={gradesFor(gradingCompany).map((item) => ({ value: item, label: item }))} value={grade} onChange={setGrade} /> : null}
          {gradingCompany && grade ? (
            !signedIn && gradedMissing(known, gradingCompany) ? (
              <Text style={[type.caption, { color: colors.textSecondary }]}>{gradedEmptyText(null, gradingCompany, grade, known)}</Text>
            ) : !signedIn ? (
              <TextLink label="Inicia sesión para ver ventas de este grado" onPress={() => router.push('/acceso')} />
            ) : !gradedResult ? (
              <Text style={[type.caption, { color: colors.textSecondary }]}>Buscando referencia de ventas…</Text>
            ) : gradedResult.medianUsd != null && gradedResult.medianUsd > 0 ? (
              <View style={styles.gradedValue}>
                <Text style={[type.title, numeric, { color: colors.textPrimary }]}>{money(gradedResult.medianUsd * fx.usdToMxn)}</Text>
                <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{gradedSourceText(gradedResult.sampleCount, language)}</Text>
              </View>
            ) : (
              <Text style={[type.caption, { color: colors.textSecondary }]}>{gradedEmptyText(gradedResult, gradingCompany, grade, known)}</Text>
            )
          ) : null}
        </Panel>

        <Panel title="Mi colección">
          {session ? (
            <>
              {binder.binders.length > 0 ? (
                <Choices
                  label="Carpeta"
                  options={binder.binders.map((item) => ({ value: item.id, label: item.name }))}
                  value={binder.activeId}
                  onChange={(id) => {
                    void openBinder(id).catch((reason: unknown) => {
                      setNotice({ tone: 'error', text: friendlyError(reason, 'No pude cambiar la carpeta.') })
                    })
                  }}
                />
              ) : (
                <Text style={[type.caption, { color: colors.textSecondary }]}>Se guardará en una carpeta nueva: Principal.</Text>
              )}
              <View style={styles.collectionRow}>
                {stack ? (
                  <QuantityPill quantity={stack.quantity} pending={saving || !binder.cardsReady} onChange={(next) => void setQuantity(next)} />
                ) : (
                  <Button label="+ Agregar a carpeta" busy={saving} disabled={addBlocked} onPress={() => void setQuantity(1)} />
                )}
                <Text style={[type.caption, { color: colors.textSecondary, flex: 1 }]}>
                  {[saveLanguage, condition, variantLabel(activeVariant), gradingCompany && grade ? `${gradingCompany} ${grade}` : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {addBlockedReason ? <Text style={[type.caption, { color: colors.textSecondary }]}>{addBlockedReason}</Text> : null}
              {binder.error ? <Text style={[type.caption, { color: colors.statusDown }]}>{binder.error}</Text> : null}
            </>
          ) : (
            <TextLink label="Iniciar sesión para guardar" onPress={() => router.push('/acceso')} />
          )}
          {session ? (
            <TextLink
              label="Agregar a intercambio"
              onPress={() =>
                router.push({
                  pathname: '/cambios',
                  params: {
                    cardId,
                    name: detail ? sheetTitle(detail, language, null) : cardId,
                    price: quote?.intercambio != null ? String(quote.intercambio) : '',
                    language,
                    condition,
                    variant: activeVariant,
                  },
                })
              }
            />
          ) : null}
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        </Panel>

        <Panel title="Detalles">
          <View style={styles.details}>
            <Detail label="Número">{numberLabel}</Detail>
            <Detail label="Rareza">{rarityName || (pending ? '…' : '—')}</Detail>
            <Detail label="Idioma">{language}</Detail>
            <Detail label="Fuente de precio">
              {detail
                ? language === 'EN' && prefs.cardLang === 'ES-LATAM'
                  ? `Viendo precio EN · ${priceSourceLabel(detail, variantId, language)}`
                  : priceSourceLabel(detail, variantId, language)
                : '…'}
            </Detail>
          </View>
        </Panel>

        {shownPlay && hasCardPlay(shownPlay) ? <PlaySection play={shownPlay} language={language} /> : null}
      </ScrollView>
      <PriceGuideSheet visible={guideOpen} onClose={() => setGuideOpen(false)} />
    </SafeAreaView>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.field}>
      <Text style={[type.caption, styles.caps, { color: colors.textSecondary }]}>{label}</Text>
      {children}
    </View>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.detail}>
      <Text style={[type.caption, styles.caps, { color: colors.textSecondary, fontSize: 10 }]}>{label}</Text>
      <Text style={[type.body, { color: colors.textPrimary }]}>{children}</Text>
    </View>
  )
}

/** Datos de juego: TIPO, ETAPA y CATEGORÍA siempre en español, aunque la carta esté en EN. */
function PlaySection({ play, language }: { play: CardPlay; language: CardLanguage }) {
  const { colors } = useTheme()
  const facts = [
    play.hp ? { label: 'PS', value: String(play.hp) } : null,
    play.types.length ? { label: 'Tipo', value: energyTypes(play.types, 'ES-LATAM').join(', ') } : null,
    play.stage ? { label: 'Etapa', value: stageLabel(play.stage, 'ES-LATAM') } : null,
    play.category ? { label: 'Categoría', value: categoryLabel(play.category, 'ES-LATAM') } : null,
    play.evolveFrom ? { label: 'Evoluciona de', value: play.evolveFrom } : null,
  ].filter((item): item is { label: string; value: string } => item != null)
  const moves = (title: string, list: CardPlay['attacks']) =>
    list.length > 0 ? (
      <View style={styles.moves}>
        <Text style={[type.caption, styles.caps, { color: colors.textSecondary, fontSize: 10 }]}>{title}</Text>
        {list.map((move) => (
          <View key={`${title}-${move.name}`} style={styles.move}>
            <Text style={[type.label, { color: colors.textPrimary }]}>
              {move.name}
              {move.damage ? <Text style={[numeric, { color: colors.accentText }]}>{`  ${move.damage}`}</Text> : null}
            </Text>
            {move.effect ? <Text style={[type.body, { color: colors.textSecondary }]}>{formatCardEffectText(move.effect, language)}</Text> : null}
          </View>
        ))}
      </View>
    ) : null
  return (
    <Panel title="Datos de juego">
      {facts.length > 0 ? (
        <View style={styles.details}>
          {facts.map((item) => (
            <Detail key={item.label} label={item.label}>
              {item.value}
            </Detail>
          ))}
        </View>
      ) : null}
      {play.description ? <Text style={[type.body, { color: colors.textPrimary }]}>{formatCardEffectText(play.description, language)}</Text> : null}
      {moves('Habilidades', play.abilities)}
      {moves('Ataques', play.attacks)}
    </Panel>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, zIndex: 1 },
  round: { alignItems: 'center', borderRadius: radius.pill, height: 40, justifyContent: 'center', width: 40, borderWidth: 1, borderColor: 'transparent' },
  watch: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, height: 40, paddingHorizontal: space.md },
  body: { gap: space.lg, paddingBottom: space.xxl, paddingHorizontal: space.lg },
  hero: { alignItems: 'center' },
  art: { aspectRatio: 5 / 7, borderRadius: radius.container, maxWidth: 320, width: '78%' },
  artBlank: { alignItems: 'center', borderWidth: 1, justifyContent: 'center' },
  titleBlock: { gap: space.xs },
  headline: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  field: { gap: space.sm },
  compare: { flexDirection: 'row', gap: space.sm },
  compareBox: { borderRadius: radius.card, borderWidth: 1, flex: 1, gap: 4, padding: space.md },
  priceLine: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.sm },
  gradedValue: { gap: 2 },
  collectionRow: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  details: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  detail: { gap: 2, width: '50%' },
  moves: { gap: space.sm },
  move: { gap: 2 },
})
