import { collectorLabel } from '../../lib/collectorNumber'
import { plural } from '../../lib/plural'
import { rarityLabel } from '../../lib/rarity'
import type { Session } from '@supabase/supabase-js'
import { Bookmark } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { HoloCard } from '../../components/HoloCard'
import {
  addToActiveBinder,
  changeCardQuantity,
  reloadActiveBinder,
  selectActiveBinder,
  useActiveBinder,
} from '../../context/activeBinder'
import { usePreferences } from '../../context/PreferencesContext'
import { DISPLAY_CURRENCIES } from '../../services/fx'
import { GRADING_COMPANIES, gradesFor, sameSlab, type GradingCompany } from '../../lib/grading'
import {
  calculateCardPrices,
  formatDisplayAmount,
  type CardCondition,
  type CardLanguage,
  type DisplayCurrency,
  type PriceQuote,
} from '../../engine/priceEngine'
import { preferredVariant, resolveVariantId, variantLabel } from '../../services/cardVariants'
import { getFxRates, peekFxRates, type FxRates } from '../../services/fx'
import { getCardMarketSummary, type MarketSummary } from '../../services/market'
import { loadGradedPrice, type GradedPriceResult } from '../../services/gradedPrices'
import { loadCardPriceHistory } from '../../services/priceHistory'
import { formatPercent } from '../../lib/currency'
import { cardHistoryView, priceChange, type HistoryRange, type PriceHistoryPoint } from '../../lib/priceChange'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { readableJapaneseCardName } from '../../data/pokemonNamesJa'
import { readableJapaneseSetName } from '../../data/japaneseSetNames'
import { hasSpanishCard, setIdFromCard } from '../../services/sets'
import { expansionSetPath } from '../sets/expansionRoute'
import { getCardDetail, hasCardPlay, loadCardPlay, type CardDetail, type CardPlay } from '../../services/tcgdex'
import { addCardWatch, isCardWatched, removeCardWatch } from '../../services/watchlist'
import { QuantityStepper } from '../binders/BinderBody'
import { AddToBinderDialog } from '../binders'
import { useMarketIntent } from '../market'
import { useTrade } from '../trade'
import { cardAssetUrl } from './cardAssets'
import { formatCardEffectText } from './formatCardEffectText'
import type { CardPreview } from './cardPreview'
import { PriceHistoryCard } from './PriceHistoryCard'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

function cardImageForLanguage(
  detail: { imageUrl: string | null; imageFallbackUrl: string | null },
  language: CardLanguage,
): { src: string; fallback: string | null } {
  const primary = detail.imageUrl
  const alternate = detail.imageFallbackUrl
  const spanish = primary?.includes('/es/') ? primary : alternate?.includes('/es/') ? alternate : null
  const english =
    (primary?.includes('/en/') ? primary : null) ??
    (alternate?.includes('/en/') ? alternate : null) ??
    (spanish ? spanish.replace(/\/es\//, '/en/') : primary)
  if (language === 'JP') {
    const japanese =
      (primary?.includes('/ja/') ? primary : null) ??
      (alternate?.includes('/ja/') ? alternate : null) ??
      primary
    return { src: japanese ?? '', fallback: alternate && alternate !== japanese ? alternate : null }
  }
  if (language === 'EN') return { src: english ?? primary ?? '', fallback: null }
  return {
    src: spanish ?? english ?? primary ?? '',
    fallback: spanish && english && spanish !== english ? english : null,
  }
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function setCaption(language: CardLanguage, detail: CardDetail): { primary: string; secondary: string | null } {
  const es = detail.setNameEs?.trim() || ''
  const en = detail.setNameEn?.trim() || ''
  if (language === 'JP') {
    const setId = setIdFromCard(detail.id)
    return { primary: readableJapaneseSetName(setId, detail.setNameEn || detail.setName || en || es), secondary: null }
  }
  const primary = language === 'ES-LATAM' ? es || en || detail.setName : en || es || detail.setName
  const other = language === 'ES-LATAM' ? en : es
  const secondary = other && fold(other) !== fold(primary) ? other : null
  return { primary, secondary }
}

function openExpansions() {
  if (window.location.pathname !== '/expansiones') {
    history.pushState({ kardexia: 'sets' }, '', '/expansiones')
  }
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function openExpansion(setId: string, japanese = false) {
  const path = expansionSetPath(setId, japanese ? 'jp' : 'western')
  if (!window.location.pathname.startsWith('/expansiones')) {
    history.pushState({ kardexia: 'sets' }, '', japanese ? '/expansiones/jp' : '/expansiones')
  }
  if (window.location.pathname !== path) {
    history.pushState({ kardexia: 'set', setId }, '', path)
  }
  window.dispatchEvent(new PopStateEvent('popstate'))
}

export function CardSheet({
  cardId,
  preview,
  initialLanguage,
  session,
  onSignIn,
  onClose,
}: {
  cardId: string
  preview: CardPreview | null
  initialLanguage: CardLanguage | null
  session: Session | null
  onSignIn: () => void
  onClose: () => void
}) {
  const { add } = useTrade()
  const { requestBrowse, openPublish, canPublish } = useMarketIntent()
  const prefs = usePreferences()
  const binder = useActiveBinder()
  const previewRef = useRef(preview)
  previewRef.current = preview
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const japaneseCard = isJapaneseCardId(cardId)
  const [language, setLanguage] = useState<CardLanguage>(japaneseCard ? 'JP' : (initialLanguage ?? prefs.cardLang))
  const [spanishAvailable, setSpanishAvailable] = useState(true)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [variantId, setVariantId] = useState('normal')
  const [gradingCompany, setGradingCompany] = useState<GradingCompany | null>(null)
  const [grade, setGrade] = useState<string | null>(null)
  const [gradedQuote, setGradedQuote] = useState<GradedPriceResult | null>(null)
  const [gradedPending, setGradedPending] = useState(false)
  const signedIn = session != null
  const [binderOpen, setBinderOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [savingCopy, setSavingCopy] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [market, setMarket] = useState<MarketSummary | null>(null)
  const [fx, setFx] = useState<FxRates>(() => peekFxRates())
  const [historyPoints, setHistoryPoints] = useState<PriceHistoryPoint[] | null>(null)
  const [historyStatus, setHistoryStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [range, setRange] = useState<HistoryRange>('3M')
  const [watched, setWatched] = useState(false)
  const [watchPending, setWatchPending] = useState(false)
  const [play, setPlay] = useState<CardPlay | null>(null)

  useEffect(() => {
    let active = true
    void getFxRates().then((rates) => {
      if (active) setFx(rates)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!japaneseCard && spanishAvailable) setLanguage(prefs.cardLang)
  }, [japaneseCard, prefs.cardLang, spanishAvailable])

  useEffect(() => {
    if (japaneseCard) {
      setSpanishAvailable(false)
      return
    }
    let active = true
    setSpanishAvailable(true)
    void hasSpanishCard(cardId)
      .then((ok) => {
        if (!active) return
        setSpanishAvailable(ok)
        if (!ok) setLanguage('EN')
      })
      .catch(() => {
        if (active) setSpanishAvailable(true)
      })
    return () => {
      active = false
    }
  }, [cardId, japaneseCard])

  useEffect(() => {
    let active = true
    setDetail(null)
    setError(null)
    setLanguage(isJapaneseCardId(cardId) ? 'JP' : (initialLanguage ?? prefsRef.current.cardLang))
    setCondition('NM')
    setVariantId('normal')
    setGradingCompany(null)
    setGrade(null)
    setNotice(null)
    setBinderOpen(false)
    setPlay(null)
    void getCardDetail(cardId)
      .then((next) => {
        if (!active) return
        setDetail(next)
        const opened = previewRef.current?.variantId
        const wanted = opened ? resolveVariantId(opened, next.variants) : null
        setVariantId(
          next.variants.find((item) => item.id === wanted)?.id ?? preferredVariant(next.variants)?.id ?? 'normal',
        )
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'No pude abrir la carta.')
      })
    return () => {
      active = false
    }
  }, [cardId, initialLanguage])

  useEffect(() => {
    let active = true
    setMarket(null)
    if (!prefs.marketEnabled) {
      setMarket(null)
      return
    }
    void getCardMarketSummary(cardId, prefs.country)
      .then((summary) => {
        if (active) setMarket(summary)
      })
      .catch(() => {
        if (active) setMarket(null)
      })
    return () => {
      active = false
    }
  }, [cardId, prefs.country, prefs.marketEnabled])

  useEffect(() => {
    let active = true
    setPlay(null)
    void loadCardPlay(cardId, language)
      .then((next) => {
        if (active) setPlay(next)
      })
      .catch(() => {
        if (active) setPlay(null)
      })
    return () => {
      active = false
    }
  }, [cardId, language])

  useEffect(() => {
    if (!detail && !error) return
    let active = true
    setHistoryStatus('loading')
    const isBase = (preferredVariant(detail?.variants ?? [])?.id ?? 'normal') === variantId
    void loadCardPriceHistory(cardId, variantId, language, isBase)
      .then((rows) => {
        if (!active) return
        setHistoryPoints(rows)
        setHistoryStatus('ready')
      })
      .catch(() => {
        if (!active) return
        setHistoryPoints([])
        setHistoryStatus('error')
      })
    return () => {
      active = false
    }
  }, [cardId, detail, error, language, variantId])

  useEffect(() => {
    if (!session) {
      setWatched(false)
      return
    }
    let active = true
    void isCardWatched(cardId)
      .then((value) => {
        if (active) setWatched(value)
      })
      .catch(() => {
        if (active) setWatched(false)
      })
    return () => {
      active = false
    }
  }, [cardId, session])

  useEffect(() => {
    if (!gradingCompany || !grade || !detail || !signedIn) {
      setGradedQuote(null)
      setGradedPending(false)
      return
    }
    let active = true
    setGradedPending(true)
    void loadGradedPrice({
      cardId: detail.id,
      company: gradingCompany,
      grade,
    })
      .then((next) => {
        if (active) setGradedQuote(next)
      })
      .catch(() => {
        if (active) setGradedQuote({ available: false, medianUsd: null, sampleCount: 0 })
      })
      .finally(() => {
        if (active) setGradedPending(false)
      })
    return () => {
      active = false
    }
  }, [detail, gradingCompany, grade, signedIn])

  const selected =
    detail?.variants.find((item) => item.id === variantId) ?? preferredVariant(detail?.variants ?? [])
  const activeVariant = selected?.id ?? variantId
  // Con variantes conocidas nunca se usa el precio suelto de la carta: es el de la base.
  const selectedUsd = selected ? selected.tcgUsd : (detail?.tcgUsd ?? null)
  const selectedCm = selected ? selected.cmEur : (detail?.cmEur ?? null)
  const marketUsd = detail?.priceSource === 'tcgcsv' ? selectedUsd : null
  const money = (mxn: number | null | undefined) => formatDisplayAmount(mxn, prefs.currency, fx)
  function quoteFor(quoteLanguage: CardLanguage, quoteCondition = condition): PriceQuote | null {
    if (!detail) return null
    return calculateCardPrices({
      tcgUsd: selectedUsd,
      marketUsd,
      cmEur: selectedCm,
      usdToMxn: fx.usdToMxn,
      eurToMxn: fx.eurToMxn,
      rarity: detail.rarity,
      condition: quoteCondition,
      language: quoteLanguage,
    })
  }
  const quote = quoteFor(language)
  const title = detail
    ? language === 'JP'
      ? readableJapaneseCardName(detail.nameJa || detail.nameEn || detail.nameEs || 'Carta', detail.nameEn)
      : language === 'ES-LATAM'
        ? detail.nameEs || detail.nameEn || 'Carta'
        : detail.nameEn || detail.nameEs || 'Carta'
    : preview?.name || 'Carta'
  const japaneseSubtitle =
    language === 'JP'
      ? (detail?.nameJa || (preview?.name && /[\u3040-\u30ff\u3400-\u9fff]/.test(preview.name) ? preview.name : null))
      : null
  const enQuote = quoteFor('EN')
  const esQuote = quoteFor('ES-LATAM')
  const caption = detail ? setCaption(language, detail) : null
  const previewImage = preview?.imageUrl || preview?.imageFallbackUrl || ''
  const sheetImage = detail ? cardImageForLanguage(detail, language) : { src: previewImage, fallback: preview?.imageFallbackUrl ?? null }
  const lowImage = cardAssetUrl(previewImage || sheetImage.src, 'low') || previewImage || sheetImage.src || ''
  const highImage = cardAssetUrl(sheetImage.src || previewImage, 'high') || sheetImage.src || previewImage
  const setLabel =
    caption?.primary ||
    (language === 'JP' && preview?.setName
      ? readableJapaneseSetName(setIdFromCard(cardId), preview.setName)
      : preview?.setName || '—')
  const numberLabel =
    collectorLabel(detail?.numberLabel) || collectorLabel(detail?.localId) || collectorLabel(preview?.numberLabel) || '—'
  const rarityText =
    language === 'EN' || language === 'JP' ? preview?.rarity || detail?.rarity || null : detail?.rarity || preview?.rarity || null
  const rarityName = rarityLabel(rarityText, language === 'JP' ? prefs.cardLang : language)
  const pending = !detail && !error
  const headlineMxn = detail
    ? (quote?.intercambio ?? (selected ? null : (preview?.priceMxn ?? null)))
    : (preview?.priceMxn ?? null)
  // El historial es de cartas NM: con otra condición se lleva a la misma escala antes de compararlo con el precio de hoy.
  const nmMxn = condition === 'NM' || !detail ? null : quoteFor(language, 'NM')?.intercambio
  const conditionShare = nmMxn && headlineMxn != null ? headlineMxn / nmMxn : 1
  const historyView = cardHistoryView(
    (historyPoints ?? []).map((point) => ({ ...point, mxn: point.mxn * conditionShare })),
    range,
    headlineMxn,
  )
  const change = historyStatus === 'ready' ? priceChange(historyView) : null
  const setId = setIdFromCard(detail?.id || preview?.id || cardId)
  const stack =
    binder.cards.find(
      (card) =>
        card.card_id === cardId &&
        card.language === language &&
        card.condition === condition &&
        resolveVariantId(card.variant, detail?.variants ?? []) === activeVariant &&
        sameSlab(card, { gradingCompany, grade }),
    ) ?? null

  async function toggleWatch() {
    if (!session?.user.id) {
      onSignIn()
      return
    }
    setWatchPending(true)
    const next = !watched
    setWatched(next)
    try {
      if (next) await addCardWatch(session.user.id, cardId)
      else await removeCardWatch(cardId)
    } catch (reason: unknown) {
      setWatched(!next)
      setNotice(reason instanceof Error ? reason.message : 'No pude actualizar la watchlist.')
    } finally {
      setWatchPending(false)
    }
  }

  async function setQuantity(next: number) {
    if (!session) {
      onSignIn()
      return
    }
    setSavingCopy(true)
    setNotice(null)
    try {
      if (next < 1) {
        if (stack) await changeCardQuantity(stack.id, 0)
        return
      }
      if (!stack) {
        const saved = await addToActiveBinder({
          cardId,
          language,
          condition,
          variant: activeVariant,
          quantity: next,
          gradingCompany,
          grade,
          askPaidFor: title,
        })
        setNotice(`Sumada a ${saved.name}.`)
        return
      }
      await changeCardQuantity(stack.id, next)
    } catch (reason: unknown) {
      setNotice(reason instanceof Error ? reason.message : 'No pude actualizar la carpeta.')
    } finally {
      setSavingCopy(false)
    }
  }

  function addToTrade() {
    if (!session) {
      onSignIn()
      return
    }
    if (!detail || !quote) return
    add('give', {
      cardId: detail.id,
      name: title,
      setName: caption?.primary ?? detail.setName,
      numberLabel: detail.numberLabel,
      localId: detail.localId,
      variantId: activeVariant,
      variantLabel: variantLabel(activeVariant),
      language,
      condition,
      intercambio: quote.intercambio,
      imageUrl: detail.imageUrl ?? detail.imageFallbackUrl,
    })
    setNotice('Agregada.')
  }

  function publishListing() {
    if (!detail || !quote) return
    openPublish({
      cardId: detail.id,
      cardName: title,
      setName: caption?.primary ?? detail.setName,
      localId: detail.localId,
      officialImageUrl: detail.imageUrl ?? detail.imageFallbackUrl,
      language,
      condition,
      variant: activeVariant,
      binderCardId: stack?.id ?? null,
      suggested: {
        intercambio: quote.intercambio,
        efectivo: quote.efectivo,
        tienda: quote.tienda,
      },
    })
  }

  function goToSet() {
    openExpansion(setId, japaneseCard || language === 'JP')
    onClose()
  }

  return (
    <section aria-label="Ficha de carta" className="py-4">
      <button
        type="button"
        onClick={onClose}
        className="inline-flex items-center rounded-full border border-line px-3 py-1.5 text-sm font-medium text-paper transition hover:border-accent-text hover:text-accent-text"
      >
        ← Volver a resultados
      </button>
      {error ? <p className="py-3 font-sans text-xs text-alert">{error}</p> : null}

      <div className="mt-3 grid items-start gap-6 lg:grid-cols-12">
        <header className="order-1 flex flex-col gap-4 border-b border-line pb-4 lg:col-span-12 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <nav aria-label="Ruta de la carta" className="flex flex-wrap items-center gap-1 text-sm text-muted">
              <button type="button" onClick={() => { openExpansions(); onClose() }} className="hover:text-accent-text">
                Pokémon
              </button>
              <span aria-hidden="true">›</span>
              <button type="button" onClick={goToSet} className="hover:text-accent-text">
                {setLabel}
              </button>
              <span aria-hidden="true">›</span>
              <span className="text-paper">{title}</span>
            </nav>
            <h2 className="mt-2 font-display text-3xl leading-none tracking-tight text-paper uppercase sm:text-4xl">
              {title}
              {language === 'JP' ? (
                <span className="ml-2 align-middle rounded-full border border-line px-2 py-0.5 font-sans text-xs tracking-wide text-muted">
                  JP
                </span>
              ) : null}
            </h2>
            {japaneseSubtitle && japaneseSubtitle !== title ? (
              <p className="mt-1 text-sm text-muted">{japaneseSubtitle}</p>
            ) : null}
            <p className="mt-2 text-sm text-muted">
              <span className="font-sans tabular-nums">{numberLabel}</span>
              {rarityName ? ` · ${rarityName}` : pending ? ' · …' : ''}
              {` · ${variantLabel(activeVariant)}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <p className="font-display text-3xl leading-none text-paper tabular-nums transition-opacity duration-300">
                {headlineMxn == null && detail ? 'Sin precio' : money(headlineMxn)}
              </p>
              {change != null ? (
                <p className={`mt-1 font-sans text-sm tabular-nums ${change.deltaPct >= 0 ? 'text-up' : 'text-down'}`}>
                  {formatPercent(change.deltaPct)} · {range}
                </p>
              ) : (
                <p className="mt-1 text-xs text-muted">{prefs.currency}</p>
              )}
            </div>
            <SheetCurrencySelect value={prefs.currency} onChange={prefs.setCurrency} />
            <button
              type="button"
              aria-pressed={watched}
              disabled={watchPending}
              onClick={() => void toggleWatch()}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
                watched ? 'border-lime bg-lime font-semibold text-accent-fg' : 'border-line bg-subtle text-paper hover:bg-subtle-hover'
              }`}
            >
              <Bookmark size={16} fill={watched ? 'currentColor' : 'none'} aria-hidden="true" />
              Watchlist
            </button>
          </div>
        </header>

        <div className="order-2 lg:col-span-4">
          {lowImage || highImage ? (
            <HoloCard
              key={`${cardId}-${language}`}
              src={highImage || lowImage}
              lowSrc={lowImage || null}
              fallbackSrc={cardAssetUrl(sheetImage.fallback, 'high') || sheetImage.fallback}
              alt={title}
              variant={activeVariant}
              rarity={rarityText ?? undefined}
              className="mx-auto aspect-[2.5/3.5] w-full max-w-[360px] overflow-hidden rounded-2xl shadow-[0_12px_32px_rgba(0,0,0,0.16)]"
            />
          ) : (
            <div className="mx-auto grid aspect-[2.5/3.5] w-full max-w-[360px] place-items-center rounded-2xl bg-subtle px-4 text-center">
              <div>
                <p className="font-display text-sm tracking-wide uppercase">{title}</p>
                <p className="mt-1 font-sans text-xs text-accent-text tabular-nums">{numberLabel}</p>
              </div>
            </div>
          )}
          <div className="mt-4 space-y-4">
            {language === 'JP' ? (
              <Field label="Idioma">
                <p className="inline-flex rounded-full border border-line bg-subtle px-3 py-1.5 font-display text-sm tracking-wide text-paper uppercase">
                  JP
                </p>
              </Field>
            ) : !spanishAvailable ? (
              <Field label="Precio por idioma">
                <div className="rounded-xl border border-lime bg-lime/15 px-3 py-2">
                  <span className="block font-display text-xs tracking-wide text-muted uppercase">EN</span>
                  <span className="mt-1 block font-display text-lg leading-none text-paper tabular-nums">
                    {pending ? '…' : money(enQuote?.intercambio ?? null)}
                  </span>
                </div>
              </Field>
            ) : (
              <Field label="Precio por idioma">
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Comparar precios EN y ES-LATAM">
                  {(
                    [
                      ['EN', enQuote?.intercambio ?? null],
                      ['ES-LATAM', esQuote?.intercambio ?? null],
                    ] as const
                  ).map(([item, price]) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={language === item}
                      onClick={() => setLanguage(item)}
                      className={`rounded-xl border px-3 py-2 text-left ${
                        language === item ? 'border-lime bg-lime/15' : 'border-line bg-subtle hover:bg-subtle-hover'
                      }`}
                    >
                      <span className="block font-display text-xs tracking-wide text-muted uppercase">{item}</span>
                      <span className="mt-1 block font-display text-lg leading-none text-paper tabular-nums">
                        {pending ? '…' : money(price)}
                      </span>
                    </button>
                  ))}
                </div>
              </Field>
            )}
            {pending ? (
              <Field label="Variante">
                <Bone className="h-8 w-40" />
              </Field>
            ) : detail && detail.variants.length > 1 ? (
              <Field label="Variante">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Variante">
                  {detail.variants.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={activeVariant === item.id}
                      onClick={() => setVariantId(item.id)}
                      className={`rounded-full border px-3 py-1.5 font-sans text-[12px] ${choiceClass(activeVariant === item.id)}`}
                    >
                      {variantLabel(item.id)}
                    </button>
                  ))}
                </div>
              </Field>
            ) : null}
            <Field
              label={
                <span className="inline-flex items-center gap-2">
                  Condición
                  <ConditionGuideButton onClick={() => setGuideOpen(true)} />
                </span>
              }
            >
              <div className="flex flex-wrap gap-2" role="group" aria-label="Condición">
                {CONDITIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={condition === item}
                    onClick={() => setCondition(item)}
                    className={`rounded-full border px-3 py-1.5 font-sans text-[12px] ${choiceClass(condition === item)}`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </Field>
          </div>
        </div>

        <aside className="order-3 flex flex-col gap-4 lg:order-4 lg:col-span-3">
          <Panel title="Mi colección">
            {session ? (
              <>
                <label className="block text-[11px] tracking-wider text-muted uppercase">
                  Carpeta
                  <select
                    aria-label="Carpeta activa"
                    value={binder.active?.id ?? ''}
                    disabled={!binder.bindersReady || binder.binders.length === 0}
                    onChange={(event) => {
                      void selectActiveBinder(event.target.value).catch((reason: unknown) => {
                        setNotice(reason instanceof Error ? reason.message : 'No pude cambiar la carpeta.')
                      })
                    }}
                    className="mt-1 block w-full rounded-lg border border-line bg-subtle px-2 py-2 text-sm text-paper"
                  >
                    {binder.binders.length === 0 ? <option value="">Principal</option> : null}
                    {binder.binders.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="mt-3">
                  {stack && stack.quantity > 0 ? (
                    <QuantityStepper
                      className="inline-flex items-center rounded-full border border-line bg-subtle"
                      quantity={stack.quantity}
                      pending={savingCopy}
                      onChange={(next) => void setQuantity(next)}
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={savingCopy || pending}
                      onClick={() => void setQuantity(1)}
                      className="rounded-full border border-line bg-subtle px-3 py-1.5 text-sm text-paper hover:bg-subtle-hover disabled:opacity-60"
                    >
                      + Agregar a carpeta
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!detail}
                  onClick={() => setBinderOpen(true)}
                  className="mt-3 text-sm text-accent-text disabled:opacity-50"
                >
                  Editar detalles
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="rounded-full border border-line bg-subtle px-3 py-1.5 text-sm text-paper hover:bg-subtle-hover"
              >
                Iniciar sesión para guardar
              </button>
            )}
          </Panel>

          <Panel
            title="Referencia de precios"
            action={
              <PriceHint />
            }
          >
            {pending ? (
              <div className="space-y-2">
                <Bone className="h-5" />
                <Bone className="h-5" />
                <Bone className="h-5" />
              </div>
            ) : (
              <dl>
                <PriceLine label="Intercambio (100%)" value={money(quote?.intercambio)} />
                <PriceLine label="Efectivo (85%)" value={money(quote?.efectivo)} />
                <PriceLine label="Tienda (115%)" value={money(quote?.tienda)} />
              </dl>
            )}
            {quote?.intercambio == null && !pending ? (
              <p className="mt-2 text-sm text-muted">{(detail?.variants.length ?? 0) > 1
                  ? 'Esta variante no tiene precio de referencia.'
                  : 'No hay precio de referencia para esta carta.'}</p>
            ) : null}
            {prefs.marketEnabled && detail && market && market.activeCount > 0 ? (
              <button
                type="button"
                onClick={() => requestBrowse({ cardId: detail.id, name: title })}
                className="mt-3 text-left text-sm text-accent-text"
              >
                {plural(market.activeCount, 'copia')} en Mercado
              </button>
            ) : null}
          </Panel>

          <Panel title="Gradeadas">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Certificadora">
              <button
                type="button"
                aria-pressed={gradingCompany == null}
                onClick={() => {
                  setGradingCompany(null)
                  setGrade(null)
                }}
                className={`rounded-full border px-2.5 py-1 font-sans text-[11px] ${choiceClass(gradingCompany == null)}`}
              >
                Raw
              </button>
              {GRADING_COMPANIES.map((company) => (
                <button
                  key={company}
                  type="button"
                  aria-pressed={gradingCompany === company}
                  onClick={() => {
                    setGradingCompany(company)
                    setGrade((current) => (gradingCompany === company && current ? current : gradesFor(company)[0] ?? '10'))
                  }}
                  className={`rounded-full border px-2.5 py-1 font-sans text-[11px] ${choiceClass(gradingCompany === company)}`}
                >
                  {company}
                </button>
              ))}
            </div>
            {gradingCompany ? (
              <label className="mt-3 block text-xs text-muted">
                Grado
                <select
                  aria-label="Grado"
                  value={grade ?? ''}
                  onChange={(event) => setGrade(event.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
                >
                  {gradesFor(gradingCompany).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {gradingCompany && grade ? (
              !signedIn ? (
                <button type="button" onClick={onSignIn} className="mt-3 min-h-10 text-left text-sm text-accent-text hover:underline">
                  Inicia sesión para ver ventas de este grado
                </button>
              ) : gradedPending ? (
                <p className="mt-3 text-xs text-muted">Buscando referencia de ventas…</p>
              ) : gradedQuote?.medianUsd != null && gradedQuote.medianUsd > 0 ? (
                <div className="mt-3">
                  <p className="font-display text-lg leading-none text-paper tabular-nums">
                    {money(gradedQuote.medianUsd * fx.usdToMxn)}
                  </p>
                  <p className="mt-1 text-xs text-muted tabular-nums">
                    {language === 'ES-LATAM'
                      ? `Ref. ventas eBay (EN · ${gradedQuote.sampleCount} ${gradedQuote.sampleCount === 1 ? 'venta' : 'ventas'})`
                      : `Ref. ventas eBay (${gradedQuote.sampleCount} ${gradedQuote.sampleCount === 1 ? 'venta' : 'ventas'})`}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted">
                  {gradedQuote?.reason === 'daily_limit'
                    ? 'Llegaste al límite de consultas de hoy. Mañana puedes buscar más grados.'
                    : 'Sin referencia automática para este grado. Puedes registrarla en tu carpeta.'}
                </p>
              )
            ) : null}
          </Panel>

          <Panel title="Acciones">
            <div className="grid gap-2">
              <button
                type="button"
                disabled={!detail || !quote}
                onClick={addToTrade}
                className="rounded-full bg-lime px-3 py-2 font-display text-sm font-bold tracking-wide text-accent-fg uppercase disabled:opacity-60"
              >
                Agregar a intercambio
              </button>
              {prefs.marketEnabled && canPublish ? (
                <button
                  type="button"
                  disabled={!detail || !quote}
                  onClick={publishListing}
                  className="rounded-full border border-line bg-subtle px-3 py-2 font-display text-sm tracking-wide text-paper uppercase hover:bg-subtle-hover disabled:opacity-60"
                >
                  Publicar en Mercado
                </button>
              ) : null}
            </div>
            {notice ? (
              <p className={`mt-2 font-sans text-xs ${notice.startsWith('Sumada') || notice.startsWith('Guardada') || notice.startsWith('Agregada') ? 'text-up' : 'text-alert'}`}>
                {notice}
              </p>
            ) : null}
          </Panel>
        </aside>

        <div className="order-4 flex flex-col gap-4 lg:order-3 lg:col-span-5">
          <PriceHistoryCard
            points={historyView}
            status={historyStatus}
            range={range}
            onRange={setRange}
            currency={prefs.currency}
            fx={fx}
            currentMxn={headlineMxn}
            format={money}
          />
          <section aria-label="Detalles de la carta" className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="font-display text-sm font-semibold tracking-wide text-paper uppercase">Detalles</h3>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Detail label="Expansión">
                <button type="button" onClick={goToSet} className="text-left text-accent-text">
                  {setLabel}
                </button>
                {caption?.secondary ? <span className="mt-0.5 block text-[11px] text-muted">{caption.secondary}</span> : null}
              </Detail>
              <Detail label="Número">
                <span className="font-sans tabular-nums">{numberLabel}</span>
              </Detail>
              <Detail label="Rareza">{rarityName || (pending ? <Bone className="h-4 w-24" /> : '—')}</Detail>
              <Detail label="Idioma">{language}</Detail>
              <Detail label="Variante">{pending ? <Bone className="h-4 w-20" /> : variantLabel(activeVariant)}</Detail>
              <Detail label="Fuente de precio">
                {detail ? (detail.priceSource === 'tcgcsv' ? 'TCGCSV' : 'Híbrido') : <Bone className="h-4 w-16" />}
              </Detail>
            </dl>
          </section>
          {hasCardPlay(play) && play ? <CardPlaySection play={play} language={language} /> : null}
        </div>
      </div>

      <ConditionGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      {detail ? (
        <AddToBinderDialog
          open={binderOpen}
          session={session}
          onSignIn={onSignIn}
          onClose={() => setBinderOpen(false)}
          onSaved={(binderName) => {
            setNotice(`Guardada en ${binderName}.`)
            void reloadActiveBinder()
          }}
          cardId={detail.id}
          cardName={title}
          variants={detail.variants}
          rarity={detail.rarity}
          initialLanguage={language}
          initialCondition={condition}
          initialVariant={activeVariant}
          initialGradingCompany={gradingCompany}
          initialGrade={grade}
        />
      ) : null}
    </section>
  )
}

function SheetCurrencySelect({
  value,
  onChange,
}: {
  value: DisplayCurrency
  onChange: (value: DisplayCurrency) => void
}) {
  return (
    <label className="text-xs text-muted">
      Moneda
      <select
        aria-label="Moneda de la ficha"
        value={value}
        onChange={(event) => onChange(event.target.value as DisplayCurrency)}
        className="mt-1 block min-h-10 rounded-lg border border-line bg-subtle px-2 py-1 font-display text-[12px] tracking-wide text-paper uppercase"
      >
        {DISPLAY_CURRENCIES.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}

function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold tracking-wide text-paper uppercase">{title}</h3>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function PriceHint() {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Cómo se calculan estos precios"
        title="Se calculan automáticamente sobre el valor de mercado en tiempo real."
        onClick={() => setOpen((value) => !value)}
        className="grid h-5 w-5 place-items-center rounded-full border border-line text-[11px] text-muted hover:text-paper"
      >
        ?
      </button>
      {open ? (
        <span className="absolute top-6 right-0 z-10 w-52 rounded-lg border border-line bg-subtle px-2 py-1.5 text-left text-[11px] leading-snug text-paper shadow-sm">
          Se calculan automáticamente sobre el valor de mercado en tiempo real.
        </span>
      ) : null}
    </span>
  )
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-[11px] tracking-wider text-muted uppercase">{label}</div>
      {children}
    </div>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-sans text-[10px] tracking-wider text-muted uppercase">{label}</dt>
      <dd className="mt-1 text-paper">{children}</dd>
    </div>
  )
}

function PriceLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-2 last:border-b-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-sans text-sm text-paper tabular-nums">{value}</dd>
    </div>
  )
}

function choiceClass(active: boolean): string {
  return active
    ? 'border-lime bg-lime font-bold text-accent-fg'
    : 'border-line bg-subtle font-medium text-paper hover:bg-subtle-hover'
}

function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-md bg-line ${className ?? ''}`} />
}

function CardPlaySection({ play, language }: { play: CardPlay; language: CardLanguage }) {
  const facts = [
    play.hp ? { label: 'PS', value: String(play.hp) } : null,
    play.types.length ? { label: 'Tipo', value: play.types.join(', ') } : null,
    play.stage ? { label: 'Etapa', value: play.stage } : null,
    play.category ? { label: 'Categoría', value: play.category } : null,
    play.evolveFrom ? { label: 'Evoluciona de', value: play.evolveFrom } : null,
  ].filter((item): item is { label: string; value: string } => item != null)

  return (
    <section aria-label="Datos de juego" className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="font-display text-sm font-semibold tracking-wide text-paper uppercase">Datos de juego</h3>
      {facts.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          {facts.map((item) => (
            <Detail key={item.label} label={item.label}>
              {item.value}
            </Detail>
          ))}
        </dl>
      ) : null}
      {play.description ? <p className="mt-3 text-sm leading-relaxed text-paper">{formatCardEffectText(play.description, language)}</p> : null}
      {play.abilities.length > 0 ? <MoveList title="Habilidades" moves={play.abilities} language={language} /> : null}
      {play.attacks.length > 0 ? <MoveList title="Ataques" moves={play.attacks} language={language} /> : null}
    </section>
  )
}

function MoveList({ title, moves, language }: { title: string; moves: CardPlay['attacks']; language: CardLanguage }) {
  return (
    <div className="mt-3">
      <p className="font-sans text-[10px] tracking-wider text-muted uppercase">{title}</p>
      <ul className="mt-2 space-y-2">
        {moves.map((move) => (
          <li key={`${title}-${move.name}`} className="text-sm text-paper">
            <span className="font-medium">{move.name}</span>
            {move.damage ? <span className="ml-2 font-sans text-accent-text tabular-nums">{move.damage}</span> : null}
            {move.effect ? <p className="mt-0.5 text-muted">{formatCardEffectText(move.effect, language)}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
