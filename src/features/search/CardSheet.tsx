import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { LoadError } from '../../components/LoadError'
import { collectorLabel } from '../../lib/collectorNumber'
import { plural } from '../../lib/plural'
import { rarityLabel } from '../../lib/rarity'
import type { Session } from '@supabase/supabase-js'
import { Bookmark } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { PriceGuideModal } from '../../components/PriceGuideModal'
import { PRICE_LEVEL_LABEL } from '../../lib/priceLevels'
import { HoloCard } from '../../components/HoloCard'
import {
  addToActiveBinder,
  changeCardQuantity,
  reloadActiveBinder,
  selectActiveBinder,
  useActiveBinder,
} from '../../context/activeBinder'
import { usePreferences } from '../../context/PreferencesContext'
import { GRADING_COMPANIES, gradesFor, type GradingCompany } from '../../lib/grading'
import {
  type CardCondition,
  type CardLanguage,
  type PriceQuote,
} from '../../engine/priceEngine'
import { formatPercent, formatPortfolioAmount } from '../../lib/currency'
import { preferredVariant, resolveVariantId, variantLabel } from '../../services/cardVariants'
import { getFxRates, peekFxRates, type FxRates } from '../../services/fx'
import { getCardMarketSummary, type MarketSummary } from '../../services/market'
import { loadGradedAvailability, loadGradedPrice, type GradedAvailability, type GradedPriceResult } from '../../services/gradedPrices'
import { loadCardPriceHistory } from '../../services/priceHistory'
import { priceChange, type HistoryRange, type PriceHistoryPoint } from '../../lib/priceChange'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { sheetLanguageNotice } from '@kardexia/shared/catalog/exploreLanguage'
import { readableJapaneseSetName } from '../../data/japaneseSetNames'
import { hasSpanishCard, setIdFromCard } from '../../services/sets'
import { expansionSetPath } from '../sets/expansionRoute'
import { getCardDetail, hasCardPlay, loadCardPlay, type CardDetail, type CardPlay } from '../../services/tcgdex'
import { addCardWatch, isCardWatched, removeCardWatch } from '../../services/watchlist'
import { QuantityStepper } from '../binders/BinderBody'
import { AddToBinderDialog } from '../binders'
import { useMarketIntent } from '../market'
import { useTrade } from '../trade'
import { energyTypes, formatCardEffectText, stageLabel } from './formatCardEffectText'
import {
  gradedEmptyText,
  gradedMissing,
  gradedOverviewText,
  gradedSourceText,
  priceSourceLabel,
  setCaption,
  sheetArt,
  sheetHistory,
  sheetQuote,
  sheetStack,
  sheetTitle,
  sheetVariant,
} from '@kardexia/shared/catalog/cardSheet'
import type { CardPreview } from './cardPreview'
import { PriceHistoryCard } from './PriceHistoryCard'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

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
  initialVariant,
  session,
  onSignIn,
  onClose,
}: {
  cardId: string
  preview: CardPreview | null
  initialLanguage: CardLanguage | null
  initialVariant?: string | null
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
  const [attempt, setAttempt] = useState(0)
  const japaneseCard = isJapaneseCardId(cardId)
  const [language, setLanguage] = useState<CardLanguage>(japaneseCard ? 'JP' : (initialLanguage ?? prefs.cardLang))
  const [spanishAvailable, setSpanishAvailable] = useState(true)
  const [spanishReady, setSpanishReady] = useState(japaneseCard)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [variantId, setVariantId] = useState('normal')
  const [gradingCompany, setGradingCompany] = useState<GradingCompany | null>(null)
  const [grade, setGrade] = useState<string | null>(null)
  const [gradedQuote, setGradedQuote] = useState<GradedPriceResult | null>(null)
  const [gradedPending, setGradedPending] = useState(false)
  const [graded, setGraded] = useState<GradedAvailability | null>(null)
  const signedIn = session != null
  const [binderOpen, setBinderOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [savingCopy, setSavingCopy] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [priceGuideOpen, setPriceGuideOpen] = useState(false)
  const closePriceGuide = useCallback(() => setPriceGuideOpen(false), [])
  const [market, setMarket] = useState<MarketSummary | null>(null)
  const [fx, setFx] = useState<FxRates>(() => peekFxRates())
  const [history, setHistory] = useState<{ key: string; points: PriceHistoryPoint[]; status: 'ready' | 'error' } | null>(null)
  const [range, setRange] = useState<HistoryRange>('3M')
  const [watched, setWatched] = useState(false)
  const [watchPending, setWatchPending] = useState(false)
  const [play, setPlay] = useState<CardPlay | null>(null)

  // La lista de atrás puede estar a media página: la ficha siempre abre desde arriba.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [cardId])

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
      setSpanishReady(true)
      return
    }
    let active = true
    setSpanishAvailable(true)
    setSpanishReady(false)
    void hasSpanishCard(cardId)
      .then((ok) => {
        if (!active) return
        setSpanishAvailable(ok)
        setSpanishReady(true)
        if (!ok) setLanguage('EN')
      })
      .catch(() => {
        if (!active) return
        setSpanishAvailable(true)
        setSpanishReady(true)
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
        const opened = previewRef.current?.variantId ?? initialVariant
        const wanted = opened ? resolveVariantId(opened, next.variants) : null
        setVariantId(
          next.variants.find((item) => item.id === wanted)?.id ?? preferredVariant(next.variants)?.id ?? 'normal',
        )
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(friendlyError(reason, 'No pude abrir la carta.'))
      })
    return () => {
      active = false
    }
  }, [cardId, initialLanguage, initialVariant, attempt])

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

  // Cada serie queda con su carta, variante e idioma: mientras llega la nueva no se dibuja la anterior.
  const historyKey = `${cardId}:${variantId}:${language}`
  const historyReady = spanishReady && (detail != null || error != null)
  useEffect(() => {
    if (!historyReady) return
    let active = true
    const isBase = (preferredVariant(detail?.variants ?? [])?.id ?? 'normal') === variantId
    void loadCardPriceHistory(cardId, variantId, language, isBase)
      .then((rows) => {
        if (!active) return
        setHistory({ key: historyKey, points: rows, status: 'ready' })
      })
      .catch(() => {
        if (!active) return
        setHistory({ key: historyKey, points: [], status: 'error' })
      })
    return () => {
      active = false
    }
  }, [cardId, detail, historyKey, historyReady, language, variantId])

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

  // Tras la primera consulta de una carta se relee qué certificadoras tienen precio.
  const gradedChecked = graded?.checked === true
  useEffect(() => {
    if (gradedChecked) return
    let active = true
    void loadGradedAvailability(cardId)
      .then((next) => {
        if (active && next) setGraded(next)
      })
      .catch(() => {
        // Sin este dato las certificadoras se muestran todas iguales.
      })
    return () => {
      active = false
    }
  }, [cardId, gradedChecked, gradedQuote])

  const selected = sheetVariant(detail, variantId)
  const activeVariant = selected?.id ?? variantId
  const money = (mxn: number | null | undefined) => formatPortfolioAmount(mxn, prefs.currency, fx)
  function quoteFor(quoteLanguage: CardLanguage, quoteCondition = condition): PriceQuote | null {
    return sheetQuote(detail, variantId, { fx, condition: quoteCondition, language: quoteLanguage })
  }
  const quote = spanishReady ? quoteFor(language) : null
  const title = sheetTitle(detail, language, preview?.name)
  const japaneseSubtitle =
    language === 'JP'
      ? (detail?.nameJa || (preview?.name && /[\u3040-\u30ff\u3400-\u9fff]/.test(preview.name) ? preview.name : null))
      : null
  const enQuote = quoteFor('EN')
  const esQuote = quoteFor('ES-LATAM')
  const caption = detail ? setCaption(language, detail) : null
  const art = sheetArt(detail, preview, language)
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
  const pending = !spanishReady || (!detail && !error)
  // Hasta que llega la carta solo se nombra la variante que se tocó, nunca `Normal` por omisión.
  const openedVariant = preview?.variantId ?? initialVariant ?? null
  const shownVariant = detail || error ? activeVariant : openedVariant
  const saveLanguage: CardLanguage = japaneseCard ? 'JP' : spanishReady && !spanishAvailable ? 'EN' : language
  const addBlocked = savingCopy || !binder.cardsReady
  const addBlockedReason = savingCopy ? 'Guardando…' : !binder.cardsReady ? 'Cargando tu carpeta…' : null
  const headlineMxn = detail
    ? (quote?.intercambio ?? (selected ? null : (preview?.priceMxn ?? null)))
    : (preview?.priceMxn ?? null)
  // El historial es de cartas NM: con otra condición se lleva a la misma escala antes de compararlo con el precio de hoy.
  const nmMxn = condition === 'NM' || !detail ? null : quoteFor(language, 'NM')?.intercambio
  const shownHistory = history?.key === historyKey && historyReady ? history : null
  const historyStatus = shownHistory?.status ?? 'loading'
  const historyView = sheetHistory(shownHistory?.points ?? [], range, headlineMxn, nmMxn)
  const change = historyStatus === 'ready' ? priceChange(historyView) : null
  const setId = setIdFromCard(detail?.id || preview?.id || cardId)
  const stack = sheetStack(binder.cards, {
    cardId,
    language: saveLanguage,
    condition,
    variant: activeVariant,
    variants: detail?.variants ?? [],
    gradingCompany,
    grade,
  })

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
      setNotice(friendlyError(reason, 'No pude actualizar la watchlist.'))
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
        const spanish = japaneseCard ? false : spanishReady ? spanishAvailable : await hasSpanishCard(cardId)
        const languageToSave: CardLanguage = japaneseCard ? 'JP' : spanish ? language : 'EN'
        const saved = await addToActiveBinder({
          cardId,
          language: languageToSave,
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
      setNotice(friendlyError(reason, 'No pude actualizar la carpeta.'))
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
      {error ? <LoadError message={error} onRetry={() => setAttempt((value) => value + 1)} /> : null}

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
              {shownVariant ? ` · ${variantLabel(shownVariant)}` : <Bone className="ml-2 inline-block! h-3 w-10 align-middle" />}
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
              ) : null}
            </div>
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
          {art.high.length > 0 ? (
            <HoloCard
              key={`${cardId}-${language}`}
              sources={art.high}
              lowSources={art.low}
              alt={title}
              variant={shownVariant ?? undefined}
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
                {sheetLanguageNotice({ userLang: prefs.cardLang, sheetLang: language, spanishAvailable }) ? (
                  <p className="mt-2 text-xs text-muted">
                    {sheetLanguageNotice({ userLang: prefs.cardLang, sheetLang: language, spanishAvailable })}
                  </p>
                ) : null}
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
                <p className="mt-2 min-h-4 text-xs text-muted">{detail ? priceSourceLabel(detail, variantId, language) : null}</p>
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
                        setNotice(friendlyError(reason, 'No pude cambiar la carpeta.'))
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
                      disabled={addBlocked}
                      onClick={() => void setQuantity(1)}
                      className="rounded-full border border-line bg-subtle px-3 py-1.5 text-sm text-paper hover:bg-subtle-hover disabled:opacity-60"
                    >
                      + Agregar a carpeta
                    </button>
                  )}
                  {addBlockedReason ? <p className="mt-2 text-xs text-muted">{addBlockedReason}</p> : null}
                  {binder.error ? <p className="mt-2 text-xs text-alert">{binder.error}</p> : null}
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
              <ConditionGuideButton label="Cómo se calculan estos precios" onClick={() => setPriceGuideOpen(true)} />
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
                <PriceLine label={PRICE_LEVEL_LABEL.mercado} value={money(quote?.intercambio)} />
                <PriceLine label={PRICE_LEVEL_LABEL.trato} value={money(quote?.efectivo)} />
                <PriceLine label={PRICE_LEVEL_LABEL.tienda} value={money(quote?.tienda)} />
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
                  className={`rounded-full border px-2.5 py-1 font-sans text-[11px] ${choiceClass(gradingCompany === company)} ${
                    gradingCompany !== company && gradedMissing(graded, company) ? 'opacity-50' : ''
                  }`}
                >
                  {company}
                </button>
              ))}
            </div>
            {!gradingCompany && gradedOverviewText(graded) ? (
              <p className="mt-3 text-xs text-muted">{gradedOverviewText(graded)}</p>
            ) : null}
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
              !signedIn && gradedMissing(graded, gradingCompany) ? (
                <p className="mt-3 text-xs text-muted">{gradedEmptyText(null, gradingCompany, grade, graded)}</p>
              ) : !signedIn ? (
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
                    {gradedSourceText(gradedQuote.sampleCount, language)}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted">
                  {gradedEmptyText(gradedQuote, gradingCompany, grade, graded)}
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
                {detail
                  ? priceSourceLabel(detail, variantId, language)
                  : <Bone className="h-4 w-16" />}
              </Detail>
            </dl>
          </section>
          {hasCardPlay(play) && play ? <CardPlaySection play={play} language={language} labels={prefs.cardLang} /> : null}
        </div>
      </div>

      <ConditionGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      {priceGuideOpen ? <PriceGuideModal onClose={closePriceGuide} /> : null}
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
          initialLanguage={saveLanguage}
          spanishAvailable={spanishAvailable}
          initialCondition={condition}
          initialVariant={activeVariant}
          initialGradingCompany={gradingCompany}
          initialGrade={grade}
        />
      ) : null}
    </section>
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

function CardPlaySection({ play, language, labels }: { play: CardPlay; language: CardLanguage; labels: CardLanguage }) {
  const shown = labels === 'EN' ? 'EN' : 'ES-LATAM'
  const facts = [
    play.hp ? { label: 'PS', value: String(play.hp) } : null,
    play.types.length ? { label: 'Tipo', value: energyTypes(play.types, shown).join(', ') } : null,
    play.stage ? { label: 'Etapa', value: stageLabel(play.stage, shown) } : null,
    play.category ? { label: 'Categoría', value: play.category === 'Pokemon' && shown !== 'EN' ? 'Pokémon' : play.category } : null,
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
            {move.effect ? <ExpandableEffect text={formatCardEffectText(move.effect, language)} /> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ExpandableEffect({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 160
  return (
    <p className="mt-0.5 text-muted">
      {long && !open ? `${text.slice(0, 160).trim()}…` : text}
      {long ? (
        <button type="button" onClick={() => setOpen((current) => !current)} className="ml-1 text-accent-text hover:underline">
          {open ? 'Ver menos' : 'Ver más'}
        </button>
      ) : null}
    </p>
  )
}
