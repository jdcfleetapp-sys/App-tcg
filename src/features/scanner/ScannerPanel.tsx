import { ChevronDown, LoaderCircle, Undo2 } from 'lucide-react'
import { plural } from '../../lib/plural'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ActiveBinderBar } from '../binders/ActiveBinderBar'
import { addToActiveBinder, signInWithGoogle, useActiveBinder } from '../../context/activeBinder'
import { usePreferences } from '../../context/PreferencesContext'
import { formatDisplayAmount, type CardCondition, type CardLanguage, type DisplayCurrency } from '../../engine/priceEngine'
import { CONDITIONS } from '../../lib/conditions'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { PaidField } from '../binders/PaidField'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { supabase } from '../../lib/supabase'
import { preferredVariant, variantLabel, type CardVariantPrice } from '../../services/cardVariants'
import { requestPriceRefresh } from '../../services/refreshPrices'
import { quoteVariant } from '../../services/variantPrices'
import { getFxRates, peekFxRates, type FxRates } from '../../services/fx'
import { getCardDetail, type CardHit } from '../../services/tcgdex'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { PRO_PAGE_CARDS } from '../../services/subscription'
import { SUBSCRIPTION_PATH } from '../subscription/checkoutReturn'
import { useSubscription } from '../subscription/useSubscription'
import { applyContinuousFocus, applyResolution, applyTorch, readCameraCaps, refocusTrack, videoSize } from './camera'
import { captureFile, captureGuide, capturePage, capturePageFile, cropFromPage, guideLuma, lumaVariance, meanAbsDiff, type CardShot, type PageShot } from './crop'
import { eachLimited } from './pageBox'
import {
  applyTodayPrice,
  batchCounts,
  batchNotice,
  batchTotal,
  chooseCard,
  forgetScanBatch,
  leaveWarning,
  lastScanGroup,
  paidOf,
  paidText,
  readyToAdd,
  recallScanBatch,
  rememberScanBatch,
  replaceWithCards,
  saveScanItems,
  settlePage,
  todayPrice,
  withoutScanGroup,
  type ScanItem,
  type VariantChoice,
} from './scanBatch'
import { joinSuffix, matchScan, normalizeScanLanguage, printedNumber, readStamp, scanLanguageFor, type ScanMatch, type ScanRead } from './matchScan'
import { ScanSearch } from './ScanSearch'
import { droppedPhoto } from './galleryPhoto'
import { createScanJobs, NO_JOBS, type ScanJobsView } from './scanJobs'
import { activeScanMode, savedScanMode, saveScanMode, type ScanMode } from './scanMode'
import { dropPhoto, keepOnlyPhotos, keepPhoto, livePhoto, recallPhotos } from './scanPhotos'
import { cleanArtStyle, cleanBorder, cleanMechanic } from './traits'
import { CARD_COOLDOWN_MS, createShutter, MAX_PENDING_PAGES, PAGE_COOLDOWN_MS, type Shutter } from './shutter'
import { settleSets, type PageCard as SettledCard } from './pageConsensus'

const STABLE_DIFF = 28
const SCENE_CHANGE_DIFF = 40
const AUTO_STABLE_MS = 1200
const MIN_LUMA_VARIANCE = 140
const DUPLICATE_MS = 5000
const COOLDOWN_MS = 2500
const SAMPLE_MS = 120
const QUOTA_MESSAGE = 'Se agotaron las lecturas de hoy. El escaneo automático se apagó.'

/** Cartas de una página que se buscan en el catálogo a la vez. */
const PAGE_LOOKUPS = 3

type Screen = 'camera' | 'review'
type PageCard = { read: ScanRead; box: unknown }

type Quote = { rarity: string; priceMxn: number | null; variants: VariantChoice[]; variant: string }

export function ScannerPanel({
  onClose,
  onOpenCard,
}: {
  onClose: () => void
  onOpenCard: (cardId: string, language: CardLanguage | null, preview?: CardPreview | null) => void
}) {
  const { cardLang, currency } = usePreferences()
  const { session } = useActiveBinder()
  const { pro, ready: planReady, canBuy } = useSubscription()
  const videoRef = useRef<HTMLVideoElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const trayRef = useRef<HTMLDivElement>(null)
  const itemsRef = useRef<ScanItem[]>([])
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const recentAutoIds = useRef<Map<string, number>>(new Map())
  const focusTimer = useRef(0)
  const [items, setItems] = useState<ScanItem[]>(() => recallScanBatch().map((item) => ({ ...item, previewUrl: livePhoto(item.id) ?? '' })))
  const [screen, setScreen] = useState<Screen>(() => (items.length > 0 ? 'review' : 'camera'))
  const [auto, setAuto] = useState(false)
  const [mode, setMode] = useState<ScanMode>(savedScanMode)
  /** La foto de `1 carta` traía varias: se ofrece cambiar de modo sin interrumpir. */
  const [suggestPage, setSuggestPage] = useState(false)
  /** Se está tomando la foto o acaba de tomarse. */
  const [shutterBusy, setShutterBusy] = useState(false)
  /** Fotos de la cámara o de Galería que aún no entregan sus cartas. */
  const [jobs, setJobs] = useState<ScanJobsView>(NO_JOBS)
  const jobsRef = useRef<ReturnType<typeof createScanJobs> | null>(null)
  const scanJobs = (jobsRef.current ??= createScanJobs(setJobs))
  const shutterRef = useRef<Shutter | null>(null)
  const shutter = (shutterRef.current ??= createShutter(setShutterBusy))
  const [offerPro, setOfferPro] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [focusRing, setFocusRing] = useState<{ x: number; y: number } | null>(null)
  const [hold, setHold] = useState(0)
  const [awaitingSwap, setAwaitingSwap] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [remaining, setRemaining] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  /** Tras leer una página, el visor muestra el total del lote hasta el siguiente aviso. */
  const [showLot, setShowLot] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  /** La bandeja empieza cerrada: abierta tapa la parte baja del visor. */
  const [trayOpen, setTrayOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [fx, setFx] = useState<FxRates>(() => peekFxRates())
  const page = activeScanMode(mode, { ready: planReady, pro }) === 'page'
  const tunedForPage = useRef(false)
  const fxRef = useRef(fx)
  const langRef = useRef(cardLang)
  fxRef.current = fx
  langRef.current = cardLang

  itemsRef.current = items
  const detail = items.find((item) => item.id === detailId) ?? null
  const resolved = items.filter(readyToAdd)
  const batchCount = resolved.reduce((sum, item) => sum + item.quantity, 0)
  const totalMxn = batchTotal(items)
  const canNext = resolved.length > 0
  /** Con dos hojas en análisis se espera a que termine una. */
  const pagesFull = page && jobs.pages >= MAX_PENDING_PAGES
  const shutterLocked = shutterBusy || pagesFull
  const counts = batchCounts(items)
  const lotNotice = batchNotice(items)
  /** En el visor espera a que terminen las lecturas, para no contar a medias. */
  const cameraNotice = notice || (showLot && jobs.pending === 0 ? lotNotice : '')
  const warning = leaveWarning(items, jobs.pending)
  const lastGroup = lastScanGroup(items)
  const lastGroupId = lastGroup?.id
  /** En una página, las cartas reemplazan a la foto cuando termina la lectura. */
  const lastGroupReady = items.some((item) => item.scanGroupId === lastGroupId && item.status !== 'reading')
  const tone = hold > 0 ? '#3dbe7a' : '#ffffff'

  const totalLabel = useMemo(
    () => formatDisplayAmount(totalMxn > 0 ? totalMxn : null, currency, fx),
    [currency, fx, totalMxn],
  )
  const detailModal = detail ? (
    <ScanDetail
      key={detail.id}
      item={detail}
      currency={currency}
      fx={fx}
      onClose={() => setDetailId(null)}
      onChoose={(hit) => void chooseCandidate(detail, hit)}
    />
  ) : null

  useEffect(() => {
    void getFxRates().then(setFx).catch(() => undefined)
  }, [])

  useEffect(() => {
    const tray = trayRef.current
    if (!tray) return
    const first = [...tray.children].find((card) => card instanceof HTMLElement && card.dataset.scanGroup === lastGroupId)
    if (!first) return
    const left = tray.scrollLeft + first.getBoundingClientRect().left - tray.getBoundingClientRect().left
    tray.scrollTo({ left, behavior: 'smooth' })
  }, [lastGroupId, lastGroupReady, trayOpen])

  useEffect(() => {
    if (items.length === 0) setTrayOpen(false)
  }, [items.length])

  useEffect(() => rememberScanBatch(items), [items])

  useEffect(() => {
    if (screen !== 'camera' || !auto) setAwaitingSwap(false)
  }, [auto, screen])

  // Un lote recuperado vuelve sin fotos: se buscan las que este dispositivo guardó.
  useEffect(() => {
    let active = true
    const missing = itemsRef.current.filter((item) => !item.previewUrl).map((item) => item.id)
    void keepOnlyPhotos(itemsRef.current.map((item) => item.id))
    if (missing.length > 0) {
      void recallPhotos(missing).then((photos) => {
        if (active) setItems((current) => current.map((item) => ({ ...item, previewUrl: item.previewUrl || (photos.get(item.id) ?? '') })))
      })
    }
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!cameraReady || !track || tunedForPage.current === page) return
    tunedForPage.current = page
    void retuneCamera(track, page)
  }, [cameraReady, page])

  useEffect(() => {
    if (screen !== 'camera') return
    const video = videoRef.current
    if (!video) return
    let cancelled = false
    let stream: MediaStream | null = null
    setCameraError('')
    setCameraReady(false)

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            ...videoSize(false),
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const track = stream.getVideoTracks()[0] ?? null
        trackRef.current = track
        if (track) {
          const caps = readCameraCaps(track)
          if (!cancelled) setTorchAvailable(caps.torch)
          try {
            await applyContinuousFocus(track)
          } catch {
            // El teléfono no aceptó el enfoque continuo.
          }
          tunedForPage.current = false
        }
        video!.srcObject = stream
        video!.muted = true
        video!.playsInline = true
        await video!.play()
        if (!cancelled) setCameraReady(true)
      } catch {
        if (!cancelled) setCameraError('No pude abrir la cámara. Puedes elegir una foto de la galería.')
      }
    }

    void start()
    return () => {
      cancelled = true
      setCameraReady(false)
      setHold(0)
      setTorchOn(false)
      setTorchAvailable(false)
      const track = trackRef.current
      trackRef.current = null
      if (track) void applyTorch(track, false).catch(() => undefined)
      stream?.getTracks().forEach((item) => item.stop())
      if (video.srcObject) video.srcObject = null
    }
  }, [screen])

  useEffect(() => {
    if (screen !== 'camera' || !auto || !cameraReady) return
    const video = videoRef.current
    const frame = frameRef.current
    if (!video || !frame) return
    let previous: Uint8ClampedArray | null = null
    let lastCaptured: Uint8ClampedArray | null = null
    let stableFor = 0
    let last = performance.now()
    let lockedAt = 0
    let sawChange = false
    let changeStreak = 0
    const timer = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - last
      last = now
      const sample = guideLuma(video, frame)
      if (!sample || !previous) {
        previous = sample
        stableFor = 0
        setHold(0)
        return
      }
      const locked = lastCaptured != null
      if (locked && lastCaptured) {
        const changed = meanAbsDiff(sample, lastCaptured) >= SCENE_CHANGE_DIFF
        changeStreak = changed ? changeStreak + 1 : 0
        if (changeStreak >= 3 && !sawChange) {
          sawChange = true
          setAwaitingSwap(false)
        }
        const cooled = now - lockedAt >= COOLDOWN_MS
        if (!sawChange || !changed || !cooled || meanAbsDiff(previous, sample) > STABLE_DIFF) {
          stableFor = 0
        } else {
          stableFor += elapsed
          if (stableFor >= AUTO_STABLE_MS && shutter.ready() && lumaVariance(sample) >= MIN_LUMA_VARIANCE) {
            stableFor = 0
            lastCaptured = sample
            lockedAt = now
            sawChange = false
            changeStreak = 0
            void captureFromCamera('auto')
          }
        }
      } else if (meanAbsDiff(previous, sample) > STABLE_DIFF) {
        stableFor = 0
      } else {
        stableFor += elapsed
        if (stableFor >= AUTO_STABLE_MS && shutter.ready() && lumaVariance(sample) >= MIN_LUMA_VARIANCE) {
          stableFor = 0
          lastCaptured = sample
          lockedAt = now
          sawChange = false
          changeStreak = 0
          void captureFromCamera('auto')
        }
      }
      previous = sample
      setHold(locked && !sawChange ? 0 : Math.min(1, stableFor / AUTO_STABLE_MS))
    }, SAMPLE_MS)
    return () => window.clearInterval(timer)
  }, [auto, cameraReady, screen])

  async function captureFromCamera(source: 'auto' | 'manual' = 'manual') {
    const video = videoRef.current
    const frame = frameRef.current
    if (!video || !frame || !cameraReady || !shutter.ready()) return
    setTrayOpen(false)
    setSuggestPage(false)
    if (page) {
      await readPage(() => withTorch(() => capturePage(video, frame, trackRef.current)))
      return
    }
    if (source === 'auto') setAwaitingSwap(true)
    // En automático la foto real tardaría más que el cambio de carta.
    await readCard(() => (source === 'auto' ? captureGuide(video, frame) : withTorch(() => captureGuide(video, frame, trackRef.current))), source, 'No pude capturar la carta.')
  }

  /** Tomar la foto apaga la linterna en algunos teléfonos. */
  async function withTorch<T>(capture: () => Promise<T>): Promise<T> {
    try {
      return await capture()
    } finally {
      const track = trackRef.current
      if (torchOn && track) void applyTorch(track, true).catch(() => setTorchOn(false))
    }
  }

  async function captureFromFile(file: File) {
    if (!shutter.ready() || (page && scanJobs.view().pages >= MAX_PENDING_PAGES)) {
      setNotice('Espera a que termine la foto anterior y vuelve a elegir esta.')
      return
    }
    setTrayOpen(false)
    setSuggestPage(false)
    if (page) {
      await readPage(() => capturePageFile(file))
      return
    }
    await readCard(() => captureFile(file), 'manual', 'No pude leer esa foto.')
  }

  /** En computadora: soltar una foto sobre el escáner o pegarla con Ctrl+V. Sigue el mismo camino que Galería. */
  const takeFileRef = useRef<(file: File | null) => void>(() => undefined)
  takeFileRef.current = (file) => {
    if (file && !detail) void captureFromFile(file)
  }
  useEffect(() => {
    if (screen !== 'camera') return
    const onPaste = (event: ClipboardEvent) => {
      const file = droppedPhoto(event.clipboardData?.files)
      if (file) takeFileRef.current(file)
    }
    // Sin esto el navegador abre la foto y se sale de la app.
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    const onDrop = (event: DragEvent) => {
      const file = droppedPhoto(event.dataTransfer?.files)
      if (!file) return
      event.preventDefault()
      takeFileRef.current(file)
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [screen])

  /** El disparador queda libre cuando la carta ya está en el lote; la lectura sigue aparte. */
  async function readCard(capture: () => Promise<CardShot>, source: 'auto' | 'manual', failed: string) {
    const id = newItemId()
    await scanJobs.track(id, 'card', () => readCardJob(id, capture, source, failed))
  }

  async function readCardJob(id: string, capture: () => Promise<CardShot>, source: 'auto' | 'manual', failed: string) {
    let shot: CardShot | null
    try {
      shot = await shutter.shoot(CARD_COOLDOWN_MS, async () => {
        navigator.vibrate?.(25)
        const taken = await capture()
        setItems((current) => [...current, { ...blankItem(id, keepPhoto(id, taken.photo), langRef.current), scanGroupId: id }])
        return taken
      })
    } catch (error) {
      setNotice(scanErrorMessage(error, failed))
      return
    }
    if (!shot) return
    try {
      const { read, cardsVisible } = await scanCard(shot.cardBase64, shot.cornerBase64)
      if (cardsVisible >= 2) setSuggestPage(true)
      console.info('[scan-card]', { stamp: read.stamp, name: read.name, number: read.number, totalInSet: read.totalInSet, language: read.language })
      showRemaining(read)
      await resolveRead(id, read, source)
    } catch (error) {
      if (error instanceof ScanQuotaError) {
        dropItem(id)
        setAuto(false)
        setAwaitingSwap(false)
        setRemaining(0)
        setNotice(error.message)
        return
      }
      const message = scanErrorMessage(error, 'No pude leer la carta.')
      patchItem(id, { status: 'error', message })
      // La bandeja suele estar cerrada: sin esto el fallo no se ve.
      if (itemsRef.current.some((item) => item.id === id)) setNotice(message)
    }
  }

  /** Busca en el catálogo una carta ya leída y la deja lista en el lote. */
  async function resolveRead(id: string, read: ScanRead, source: 'auto' | 'manual'): Promise<ScanMatch | null> {
    if (read.game !== 'pokemon') {
      patchItem(id, { status: 'error', message: 'Esto no parece una carta de Pokémon TCG.', read })
      return null
    }
    if (!read.name && !read.number && !read.nameJa) {
      patchItem(id, { status: 'error', message: 'No pude leer esta carta. Repite la toma o usa 1 carta.', read })
      return null
    }
    const matched = await matchScan(read)
    if (source === 'auto' && matched.selected && !claimAutoCard(matched.selected.id)) {
      dropItem(id)
      showBrief('Ya está en el lote')
      return null
    }
    await applyMatch(id, read, matched, scanLanguageFor(read.language, langRef.current))
    return matched
  }

  async function applyMatch(id: string, read: ScanRead, matched: ScanMatch, readLanguage: CardLanguage) {
    const language = matched.selected && isJapaneseCardId(matched.selected.id) ? 'JP' : readLanguage
    const quote = matched.selected ? await loadQuote(matched.selected.id, language, fxRef.current) : null
    if (itemsRef.current.find((item) => item.id === id)?.chosen) return
    patchItem(id, {
      status: 'ready',
      read: matched.read ? { ...read, name: matched.read.name } : read,
      candidates: matched.candidates,
      selectedId: matched.selected?.id ?? null,
      confidence: matched.confidence,
      priceMxn: quote?.priceMxn ?? null,
      variants: quote?.variants ?? [{ id: 'normal', label: 'Normal', priceMxn: null }],
      variant: quote?.variant ?? 'normal',
      rarity: quote?.rarity,
      language,
      message: matched.selected ? '' : 'No encontré esa carta en el catálogo.',
    })
  }

  /** Una foto con varias cartas: cada una entra al lote por separado, con su propio recorte. */
  async function readPage(capture: () => Promise<PageShot>) {
    if (!shutter.ready() || scanJobs.view().pages >= MAX_PENDING_PAGES) return
    const pageId = newItemId()
    await scanJobs.track(pageId, 'page', () => readPageJob(pageId, capture))
  }

  async function readPageJob(pageId: string, capture: () => Promise<PageShot>) {
    const group = { scanGroupId: pageId, fromPage: true }
    try {
      const shot = await shutter.shoot(PAGE_COOLDOWN_MS, async () => {
        navigator.vibrate?.(25)
        setNotice('')
        setShowLot(false)
        const taken = await capture()
        setItems((current) => [...current, { ...blankItem(pageId, keepPhoto(pageId, taken.photo), langRef.current), ...group }])
        return taken
      })
      if (!shot) return
      const result = await scanPage(shot.pageBase64, shot.size)
      showRemaining(result)
      // Quitó la foto del lote mientras se analizaba.
      if (!itemsRef.current.some((item) => item.id === pageId)) return
      const reads = settlePage(result.cards.map((card) => card.read))
      const found = await Promise.all(
        result.cards.map(async (card, index) => {
          const id = newItemId()
          const photo = keepPhoto(id, await cropFromPage(shot.canvas, card.box))
          return { read: reads[index]!, item: { ...blankItem(id, photo, langRef.current), ...group, read: reads[index]! } }
        }),
      )
      // Deshizo la toma mientras se recortaban las cartas.
      if (!itemsRef.current.some((item) => item.id === pageId)) {
        found.forEach(({ item }) => dropPhoto(item.id))
        return
      }
      dropPhoto(pageId)
      setItems((current) => replaceWithCards(current, pageId, found.map((entry) => entry.item)))
      setNotice('')
      setShowLot(true)
      const settled: (SettledCard & { id: string })[] = []
      await eachLimited(found, PAGE_LOOKUPS, async ({ item, read }) => {
        try {
          const match = await resolveRead(item.id, read, 'manual')
          settled.push({ id: item.id, read, match: match ?? { selected: null, confidence: 'review', candidates: [] } })
        } catch (error) {
          patchItem(item.id, { status: 'error', message: scanErrorMessage(error, 'No pude buscar la carta.') })
          settled.push({ id: item.id, read, match: { selected: null, confidence: 'review', candidates: [] } })
        }
      })
      await applyPageSet(settled)
    } catch (error) {
      dropItem(pageId)
      if (error instanceof ScanQuotaError) setRemaining(0)
      setNotice(scanErrorMessage(error, 'No pude leer la página.'))
    }
  }

  /** Las cartas dudosas de la foto toman el set de la mayoría. Si la persona ya eligió otra, se respeta. */
  async function applyPageSet(cards: (SettledCard & { id: string })[]) {
    const matches = await settleSets(cards).catch(() => [])
    await Promise.all(
      matches.map(async (match, index) => {
        const card = cards[index]!
        const current = itemsRef.current.find((item) => item.id === card.id)
        if (!match || !current || current.chosen || current.selectedId !== (card.match.selected?.id ?? null)) return
        await applyMatch(card.id, card.read, match, current.language).catch(() => undefined)
      }),
    )
  }

  function showRemaining(result: { unlimited: boolean; remaining: number | null }) {
    if (result.unlimited) setRemaining(null)
    else if (result.remaining != null) setRemaining(result.remaining)
  }

  function changeMode(next: ScanMode) {
    setSuggestPage(false)
    if (next === 'page' && planReady && !pro) {
      setOfferPro(true)
      return
    }
    setOfferPro(false)
    setNotice('')
    setShowLot(false)
    setMode(next)
    saveScanMode(next)
    if (next === 'page') setAuto(false)
  }

  /** Cambiar la resolución puede soltar el enfoque y la linterna: se vuelven a pedir. */
  async function retuneCamera(track: MediaStreamTrack, forPage: boolean) {
    await applyResolution(track, forPage).catch(() => undefined)
    await applyContinuousFocus(track).catch(() => undefined)
    if (torchOn) await applyTorch(track, true).catch(() => setTorchOn(false))
  }

  function claimAutoCard(cardId: string): boolean {
    const now = Date.now()
    for (const [id, at] of recentAutoIds.current) {
      if (now - at >= DUPLICATE_MS) recentAutoIds.current.delete(id)
    }
    const previous = recentAutoIds.current.get(cardId)
    if (previous != null && now - previous < DUPLICATE_MS) return false
    recentAutoIds.current.set(cardId, now)
    return true
  }

  function showBrief(message: string) {
    setNotice(message)
    window.setTimeout(() => {
      setNotice((current) => (current === message ? '' : current))
    }, 1800)
  }

  async function toggleTorch() {
    const track = trackRef.current
    if (!track) return
    const next = !torchOn
    try {
      await applyTorch(track, next)
      setTorchOn(next)
    } catch {
      setNotice('Esta cámara no pudo encender la linterna.')
    }
  }

  function tapToFocus(event: PointerEvent<HTMLDivElement>) {
    const frame = frameRef.current
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    setFocusRing({ x: event.clientX - rect.left, y: event.clientY - rect.top })
    window.clearTimeout(focusTimer.current)
    focusTimer.current = window.setTimeout(() => setFocusRing(null), 700)
    const track = trackRef.current
    if (!track) return
    void refocusTrack(track).catch(() => undefined)
  }

  function patchItem(id: string, patch: Partial<ScanItem>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  function dropItem(id: string) {
    scanJobs.dismiss(id)
    dropPhoto(id)
    setItems((current) => current.filter((item) => item.id !== id))
    if (detailId === id) setDetailId(null)
  }

  function undoLastScan() {
    if (!lastGroup) return
    scanJobs.dismiss(lastGroup.id)
    items.filter((item) => item.scanGroupId === lastGroup.id).forEach((item) => dropPhoto(item.id))
    setItems((current) => withoutScanGroup(current, lastGroup.id))
    recentAutoIds.current.clear()
    setNotice('')
  }

  async function changeReviewItem(item: ScanItem, patch: Partial<ScanItem>) {
    patchItem(item.id, patch)
    if (!patch.language || patch.language === item.language || !item.selectedId) return
    try {
      const quote = await loadQuote(item.selectedId, patch.language, fx)
      patchItem(item.id, { priceMxn: quote.priceMxn, variants: quote.variants, variant: quote.variant, rarity: quote.rarity })
    } catch {
      patchItem(item.id, { message: 'No pude cargar el precio de esa carta.' })
    }
  }

  async function chooseCandidate(item: ScanItem, hit: CardHit) {
    const chosen = chooseCard(item, hit, cardLang)
    setItems((current) => current.map((entry) => (entry.id === item.id ? chooseCard(entry, hit, cardLang) : entry)))
    try {
      const quote = await loadQuote(hit.id, chosen.language, fx)
      // Eligió otra mientras llegaba el precio.
      if (itemsRef.current.find((entry) => entry.id === item.id)?.selectedId !== hit.id) return
      patchItem(item.id, { priceMxn: quote.priceMxn, variants: quote.variants, variant: quote.variant, rarity: quote.rarity })
    } catch {
      patchItem(item.id, { message: 'No pude cargar el precio de esa carta.' })
    }
  }

  async function saveBatch() {
    if (!session) {
      try {
        await signInWithGoogle()
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'No pude iniciar sesión.')
      }
      return
    }
    const batch = itemsRef.current.filter(readyToAdd)
    if (!batch.length || saving) return
    const wrong = batch.find((item) => paidOf(item, fx) === 'invalid')
    if (wrong) {
      setNotice(`Revisa cuánto pagaste por ${selectedHit(wrong)?.name ?? 'una carta'}: no es un monto válido.`)
      return
    }
    const saved: string[] = []
    setSaving(true)
    setNotice('')
    try {
      await saveScanItems(
        batch,
        (item) => {
          const paid = paidOf(item, fx)
          return addToActiveBinder({
            rowId: /^[0-9a-f-]{36}$/.test(item.id) ? item.id : undefined,
            cardId: item.selectedId!,
            language: item.language,
            condition: item.condition,
            variant: item.variant,
            quantity: item.quantity,
            pricePaidMxn: paid === 'invalid' ? null : paid,
          })
        },
        (item) => {
          saved.push(item.selectedId!)
          dropItem(item.id)
        },
      )
      setScreen('camera')
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'No pude agregar el lote.'
      setNotice(saved.length > 0 ? `${saved.length === 1 ? 'Se agregó' : 'Se agregaron'} ${plural(saved.length, 'carta')}; aquí quedan las que faltan. ${reason}` : reason)
    } finally {
      requestPriceRefresh(saved)
      setSaving(false)
    }
  }

  function leave() {
    forgetScanBatch()
    void keepOnlyPhotos([])
    onClose()
  }

  if (screen === 'review') {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-ink text-paper">
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pb-8 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <header className="flex items-center gap-3">
            <button type="button" onClick={() => setScreen('camera')} className="grid h-10 w-10 place-items-center text-2xl" aria-label="Volver al escáner">
              ←
            </button>
            <h1 className="font-display text-2xl tracking-wide uppercase">Revisar lote</h1>
          </header>
          <div className="mt-3">
            <ActiveBinderBar />
          </div>
          {jobs.pending > 0 ? (
            <p className="sticky top-2 z-10 mt-3 flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 text-sm" role="status" data-scan-pending>
              <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              <span>
                <strong className="font-semibold">{jobs.label}</strong> Las cartas nuevas aparecerán en esta lista.
              </span>
            </p>
          ) : null}
          {resolved.length > 0 ? (
            <button
              type="button"
              disabled={saving || !resolved.some((item) => !item.paidToday && !item.paid?.trim() && todayPrice(item, fx) != null)}
              onClick={() => setItems((current) => applyTodayPrice(current, fx))}
              className={`${SECONDARY_BUTTON} mt-3`}
            >
              Usar precio de hoy como costo pagado
            </button>
          ) : null}
          {resolved.length === 0 ? (
            <p className="mt-6 text-sm text-muted">No hay cartas listas para agregar.</p>
          ) : (
            <ul className="mt-4 flex flex-1 flex-col gap-3">
              {resolved.map((item) => (
                <ReviewRow
                  key={item.id}
                  item={item}
                  fx={fx}
                  onChange={(patch) => void changeReviewItem(item, patch)}
                  onOpen={() => {
                    if (item.selectedId) {
                      const hit = selectedHit(item)
                      onOpenCard(item.selectedId, item.language, hit ? {
                        id: hit.id,
                        name: hit.name,
                        imageUrl: hit.imageUrl,
                        imageFallbackUrl: hit.imageFallbackUrl,
                        setName: hit.setName,
                        numberLabel: hit.numberLabel,
                        rarity: null,
                        priceMxn: item.priceMxn,
                      } : null)
                    }
                  }}
                  onChangeCard={() => setDetailId(item.id)}
                  onRemove={() => dropItem(item.id)}
                />
              ))}
            </ul>
          )}
          {notice ? (
            <p className="mt-3 rounded-2xl border border-alert/50 bg-surface px-3 py-2.5 text-sm text-alert" role="alert">
              {notice}
            </p>
          ) : null}
          {lotNotice ? (
            <p className="mt-3 rounded-2xl border border-line bg-surface px-3 py-2.5 text-sm text-muted" role="status" data-lot-notice>
              {lotNotice}
            </p>
          ) : null}
          <button
            type="button"
            disabled={saving || batchCount < 1}
            onClick={() => void saveBatch()}
            className={`${PRIMARY_BUTTON} mt-4 min-h-12 text-base`}
          >
            {saving ? 'Agregando…' : session ? `Agregar ${batchCount} ${batchCount === 1 ? 'carta' : 'cartas'} a mi carpeta` : 'Inicia sesión para guardar'}
          </button>
        </div>
        {detailModal}
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 bg-black text-white">
      <video ref={videoRef} className="absolute inset-0 h-full w-full object-cover" playsInline muted autoPlay />
      {/* El marco vive entre el encabezado y los controles: nada lo tapa mientras la bandeja está cerrada. */}
      <div className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+3.75rem)] bottom-[calc(max(1rem,env(safe-area-inset-bottom))+12rem)] flex flex-col items-center justify-center px-4">
        <div className={`z-10 flex max-w-[92vw] ${page ? 'mb-4' : 'mb-2'} flex-col items-center gap-1 text-center text-[11px]`}>
          {shutterLocked ? (
            <p className="flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-white" role="status">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {page ? 'Procesando hoja…' : 'Procesando carta…'}
            </p>
          ) : suggestPage && !page && (pro || canBuy) ? (
            <button
              type="button"
              onClick={() => changeMode('page')}
              className="pointer-events-auto flex min-h-9 items-center gap-2 rounded-full bg-black/80 px-3 text-white"
              role="status"
            >
              Hay varias cartas en la foto
              <span className="rounded-full bg-lime px-2 py-0.5 font-medium text-accent-fg">Usar Página</span>
            </button>
          ) : cameraNotice ? (
            <p className={`rounded-2xl bg-black/70 px-3 py-1 ${notice ? 'text-[#ffb4a4]' : 'text-white'}`} role={notice ? 'alert' : 'status'}>
              {cameraNotice}
            </p>
          ) : (
            <p className="rounded-full bg-black/55 px-3 py-1 text-white/90">
              {awaitingSwap
                ? 'Carta capturada · Cambia de carta para escanear otra'
                : remaining != null
                  ? `${remaining === 1 ? 'Queda' : 'Quedan'} ${plural(remaining, 'lectura')}`
                  : page
                    ? `Llena el marco con la página · Hasta ${PRO_PAGE_CARDS} cartas`
                    : 'Centra el frente de la carta'}
            </p>
          )}
          {page ? (
            <p className="max-w-[19rem] text-balance text-white/70 [@media(max-height:700px)]:hidden">Para Full Arts con brillo intenso, inclina un poco la carpeta o usa 1 carta.</p>
          ) : null}
        </div>
        <div
          ref={frameRef}
          onPointerDown={tapToFocus}
          className={`pointer-events-auto relative aspect-[2.5/3.5] rounded-[1.25rem] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] ${page ? 'w-[min(94vw,calc((100dvh-21rem)/1.4))] [@media(max-height:700px)]:w-[min(94vw,calc((100dvh-19rem)/1.4))]' : 'h-[min(54dvh,430px,calc(100dvh-20rem))] max-w-[86vw]'}`}
        >
          {page ? (
            <>
              <span className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 overflow-hidden rounded-[1.25rem] border border-white/35" data-page-grid aria-hidden>
                {Array.from({ length: 9 }, (_, index) => (
                  <span key={index} className={`border-white/20 ${index % 3 < 2 ? 'border-r' : ''} ${index < 6 ? 'border-b' : ''}`} />
                ))}
              </span>
              <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-lime px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-accent-fg">PÁGINA</span>
            </>
          ) : null}
          <span className="absolute top-2 left-2 h-7 w-7 rounded-tl-lg border-t-2 border-l-2" style={{ borderColor: tone }} />
          <span className="absolute top-2 right-2 h-7 w-7 rounded-tr-lg border-t-2 border-r-2" style={{ borderColor: tone }} />
          <span className="absolute bottom-2 left-2 h-7 w-7 rounded-bl-lg border-b-2 border-l-2" style={{ borderColor: tone }} />
          <span className="absolute right-2 bottom-2 h-7 w-7 rounded-br-lg border-r-2 border-b-2" style={{ borderColor: tone }} />
          <span className="absolute inset-x-4 bottom-3 h-0.5 overflow-hidden rounded-full bg-white/25">
            <span className="block h-full bg-[#3dbe7a]" style={{ width: `${hold * 100}%` }} />
          </span>
          {focusRing ? (
            <span
              className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
              style={{ left: focusRing.x, top: focusRing.y }}
            />
          ) : null}
          {cameraError ? <p className="pointer-events-none absolute inset-4 grid place-items-center text-center text-sm">{cameraError}</p> : null}
        </div>
      </div>

      <header className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => (warning ? setLeaving(true) : leave())}
          className="grid h-10 w-10 place-items-center rounded-full bg-black/45 text-xl" aria-label="Salir del escáner">
          ←
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-sm text-white/80">Escáner Pokémon TCG</p>
        {torchAvailable ? (
          <button
            type="button"
            onClick={() => void toggleTorch()}
            className={`rounded-full px-3 py-1 font-mono text-[11px] tracking-wide ${torchOn ? 'bg-lime text-accent-fg' : 'bg-black/45 text-white'}`}
            aria-pressed={torchOn}
          >
            Luz
          </button>
        ) : null}
        {page ? null : (
          <button
            type="button"
            onClick={() => setAuto((value) => !value)}
            className={`rounded-full px-3 py-1 font-mono text-[11px] tracking-wide ${auto ? 'bg-lime text-accent-fg' : 'bg-black/45 text-white'}`}
            aria-pressed={auto}
          >
            Auto {auto ? 'ON' : 'OFF'}
          </button>
        )}
      </header>

      <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black via-black/85 to-transparent px-4 pt-10 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {items.length || jobs.pending ? (
          <>
            {trayOpen && items.length ? (
              <div id="scan-tray" ref={trayRef} className="mb-3 flex gap-2 overflow-x-auto pb-1">
                {items.map((item) => (
                  <TrayCard key={item.id} item={item} currency={currency} fx={fx} onOpen={() => setDetailId(item.id)} onRemove={() => dropItem(item.id)} />
                ))}
              </div>
            ) : null}
            <div className="mb-3 flex items-center justify-center gap-2 text-xs whitespace-nowrap">
              <button
                type="button"
                onClick={() => setTrayOpen((open) => !open)}
                aria-expanded={trayOpen}
                aria-controls="scan-tray"
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-black/70 px-3 font-medium text-white tabular-nums"
              >
                {jobs.pending > 0 ? (
                  <span className="flex items-center gap-1.5" role="status" data-scan-pending>
                    <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-lime" aria-hidden />
                    {jobs.label}
                    {counts.cards > 0 ? <span className="text-white/70">{`${counts.cards} ${counts.cards === 1 ? 'carta' : 'cartas'}`}</span> : null}
                  </span>
                ) : (
                  <span>{`${counts.cards} ${counts.cards === 1 ? 'carta' : 'cartas'} · ${totalLabel}`}</span>
                )}
                {counts.alerts > 0 && jobs.pending === 0 ? (
                  <span className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-semibold text-black">
                    {counts.alerts}
                    <span className="sr-only"> por revisar</span>
                  </span>
                ) : null}
                <ChevronDown className={`h-4 w-4 shrink-0 ${trayOpen ? '' : 'rotate-180'}`} aria-hidden />
              </button>
              {lastGroup ? (
                <button
                  type="button"
                  onClick={undoLastScan}
                  aria-label={lastGroup.fromPage ? 'Deshacer última página' : 'Deshacer último escaneo'}
                  className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 text-[11px] text-white/90"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden />
                  Deshacer
                </button>
              ) : null}
            </div>
          </>
        ) : null}
        {offerPro ? (
          <p className="mb-2 text-center text-xs text-white/90" role="status">
            Escanea hasta {PRO_PAGE_CARDS} cartas en una foto con{' '}
            <a href={SUBSCRIPTION_PATH} className="text-lime underline">
              Kardexia PRO
            </a>
            .
          </p>
        ) : null}
        {pro || page || (planReady && canBuy) ? (
          <div role="group" aria-label="Qué escanear" className="mx-auto mb-3 flex w-fit rounded-full bg-white/10 p-1 text-xs">
            {(['card', 'page'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => changeMode(option)}
                aria-pressed={page === (option === 'page')}
                className={`rounded-full px-3 py-1.5 ${page === (option === 'page') ? 'bg-white text-black' : 'text-white/80'}`}
              >
                {option === 'card' ? '1 carta' : pro || !planReady ? 'Página' : 'Página · PRO'}
              </button>
            ))}
          </div>
        ) : null}
        <div className="grid grid-cols-3 items-center">
          <div>
            <button type="button" disabled={shutterLocked} onClick={() => fileRef.current?.click()} className="rounded-full bg-white/10 px-3 py-2 text-xs disabled:opacity-40" aria-label="Galería">
              Galería
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void captureFromFile(file)
              }}
            />
          </div>
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              void captureFromCamera()
            }}
            disabled={!cameraReady || shutterLocked}
            aria-busy={shutterLocked}
            className={`mx-auto grid h-20 w-20 place-items-center rounded-full border-4 border-white/85 ${shutterLocked ? '' : 'disabled:opacity-40'}`}
            aria-label="Capturar"
          >
            <span className={`grid h-14 w-14 place-items-center rounded-full ${shutterLocked ? 'bg-white/25' : 'bg-white'}`}>
              {shutterLocked ? <LoaderCircle className="h-8 w-8 animate-spin text-white" aria-hidden /> : null}
            </span>
          </button>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!canNext}
              onClick={() => setScreen('review')}
              className={`rounded-full px-2.5 py-2 font-display text-[13px] tracking-wide whitespace-nowrap uppercase ${canNext ? 'bg-lime text-accent-fg' : 'bg-white/10 text-white/35'}`}
            >
              Siguiente{' '}
              {jobs.pending > 0 ? <LoaderCircle className="inline h-4 w-4 animate-spin align-[-3px]" aria-label="Todavía hay fotos en análisis" /> : '→'}
            </button>
          </div>
        </div>
      </div>

      {detailModal}
      {leaving && warning ? (
        <ConfirmDialog title="¿Salir del escáner?" confirmLabel="Descartar y salir" cancelLabel="Seguir aquí" danger onConfirm={leave} onClose={() => setLeaving(false)}>
          {warning}
        </ConfirmDialog>
      ) : null}
    </div>
  )
}

function TrayCard({
  item,
  currency,
  fx,
  onOpen,
  onRemove,
}: {
  item: ScanItem
  currency: DisplayCurrency
  fx: FxRates
  onOpen: () => void
  onRemove: () => void
}) {
  const hit = selectedHit(item)
  const name = hit?.name || item.read?.name || 'Carta'
  const number = printedNumber(item.read, hit)
  return (
    <div data-scan-group={item.scanGroupId} className="flex w-40 shrink-0 flex-col rounded-2xl border border-white/15 bg-black/85 p-2 text-left">
      <button type="button" onClick={onOpen} className="flex min-h-16 gap-2 text-left">
        {item.status === 'reading' ? (
          <img src={item.previewUrl} alt="" className="h-16 w-11 rounded-md object-cover" />
        ) : (
          <CardImage
            src={hit?.imageUrl ?? null}
            fallbackSrc={hit?.imageFallbackUrl ?? item.previewUrl}
            name={name}
            number={number}
            className="h-16 w-11 rounded-md object-cover"
            lang={item.language}
            imageMarket={hit?.imageMarket}
            placeholder
          />
        )}
        <span className="min-w-0 flex-1">
          {item.status === 'reading' ? (
            <span className="text-sm text-white/80">Analizando...</span>
          ) : item.status === 'error' ? (
            <span className="line-clamp-3 text-xs text-[#ffb4a4]">{item.message}</span>
          ) : (
            <>
              <span className="line-clamp-2 text-sm leading-tight">{number ? `${name} • ${number}` : name}</span>
              {hit?.setName ? <span className="mt-0.5 block truncate text-[10px] text-white/70">{hit.setName}</span> : null}
              <span className="mt-1 block font-sans text-[11px] text-[#a3e635] tabular-nums">{formatDisplayAmount(item.priceMxn, currency, fx)}</span>
            </>
          )}
          {item.status === 'ready' ? <LanguageBadge language={item.language} tone="tray" /> : null}
          {item.status === 'ready' && item.confidence === 'review' ? (
            <span className="mt-1 inline-block rounded-full bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] text-black">Revisar</span>
          ) : null}
        </span>
      </button>
      <button type="button" onClick={onRemove} className="mt-1 self-end px-1 text-sm text-white/70" aria-label="Quitar del lote">
        ×
      </button>
    </div>
  )
}

function ScanDetail({
  item,
  currency,
  fx,
  onClose,
  onChoose,
}: {
  item: ScanItem
  currency: DisplayCurrency
  fx: FxRates
  onClose: () => void
  onChoose: (hit: CardHit) => void
}) {
  const hit = selectedHit(item)
  const [searching, setSearching] = useState(false)
  const visible = useVisibleArea(searching)
  if (searching) {
    return (
      <div
        style={visible ?? undefined}
        className="fixed inset-x-0 top-0 z-[60] flex h-dvh items-end bg-black/70 pt-[max(0.75rem,env(safe-area-inset-top))] sm:items-center sm:justify-center"
        role="dialog"
        aria-modal="true"
        aria-label="Buscar carta"
      >
        <div className="flex h-full max-h-[48rem] w-full max-w-lg flex-col rounded-t-3xl bg-ink px-4 pt-3 pb-[env(safe-area-inset-bottom)] text-paper sm:rounded-3xl">
          <ScanSearch
            initialQuery={item.read?.name || hit?.name || ''}
            language={item.language}
            previewUrl={item.previewUrl}
            currency={currency}
            fx={fx}
            onBack={() => setSearching(false)}
            onClose={onClose}
            onPick={(picked) => {
              onChoose(picked)
              setSearching(false)
            }}
          />
        </div>
      </div>
    )
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/70 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="Detalle de escaneo">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-ink p-4 text-paper sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl tracking-wide uppercase">Detalle de escaneo</h2>
          <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center text-xl" aria-label="Cerrar">
            ×
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <figure>
            {item.previewUrl ? (
              <img src={item.previewUrl} alt="Tu foto" className="aspect-[2.5/3.5] w-full rounded-xl object-cover" />
            ) : (
              <div className="grid aspect-[2.5/3.5] w-full place-items-center rounded-xl border border-dashed border-line bg-subtle px-3 text-center text-xs text-muted">Este dispositivo ya no guarda la foto de esta carta.</div>
            )}
            <figcaption className="mt-1 text-center font-mono text-[10px] tracking-wide text-muted uppercase">Tu foto</figcaption>
          </figure>
          <figure>
            <CardImage
              src={hit?.imageUrl ?? null}
              fallbackSrc={hit?.imageFallbackUrl ?? null}
              name={hit?.name || item.read?.name || 'Carta'}
              number={printedNumber(item.read, hit)}
              className="aspect-[2.5/3.5] w-full rounded-xl object-cover"
              lang={item.language}
              imageMarket={hit?.imageMarket}
              size="high"
              placeholder
            />
            <figcaption className="mt-1 text-center font-mono text-[10px] tracking-wide text-muted uppercase">Coincidencia</figcaption>
          </figure>
        </div>
        {item.message ? <p className="mt-3 font-mono text-xs text-muted">{item.message}</p> : null}
        <p className="mt-3">
          <LanguageBadge language={item.language} />
        </p>
        <p className="mt-4 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Resultados alternativos</p>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {item.candidates.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              onClick={() => onChoose(candidate)}
              className={`w-24 shrink-0 rounded-xl border p-1 text-left ${candidate.id === item.selectedId ? 'border-lime' : 'border-line'}`}
            >
              <CardImage
                src={candidate.imageUrl}
                fallbackSrc={candidate.imageFallbackUrl}
                name={candidate.name}
                number={candidate.numberLabel}
                className="aspect-[2.5/3.5] w-full rounded-lg object-cover"
                lang={item.language}
                imageMarket={candidate.imageMarket}
                placeholder
              />
              <span className="mt-1 block truncate text-[11px]">{candidate.name}</span>
              <span className="block truncate font-mono text-[10px] text-muted">{candidate.setName}</span>
              <span className="block truncate font-mono text-[10px] text-muted">{candidate.numberLabel}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setSearching(true)} className={`${SECONDARY_BUTTON} mt-4 w-full`}>
          Buscar manualmente
        </button>
      </div>
    </div>
  )
}

/** La parte de la pantalla que deja libre el teclado. En iOS `dvh` no lo descuenta. */
function useVisibleArea(active: boolean): { top: number; height: number } | null {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!active || !viewport) return
    const update = () => setArea({ top: viewport.offsetTop, height: viewport.height })
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [active])
  return area
}

const REVIEW_FIELD = `${CONTROL} h-10`

function ReviewRow({
  item,
  fx,
  onChange,
  onOpen,
  onChangeCard,
  onRemove,
}: {
  item: ScanItem
  fx: FxRates
  onChange: (patch: Partial<ScanItem>) => void
  onOpen: () => void
  onChangeCard: () => void
  onRemove: () => void
}) {
  const hit = selectedHit(item)
  const name = hit?.name || item.read?.name || 'Carta'
  const number = printedNumber(item.read, hit)
  const canSwitch = item.confidence === 'review' || item.candidates.length > 1
  return (
    <li className="relative rounded-2xl border border-line bg-surface p-3">
      <button type="button" onClick={onRemove} className="absolute top-1 right-1 grid h-9 w-9 place-items-center rounded-full text-lg leading-none text-muted hover:text-paper" aria-label="Quitar del lote">
        ×
      </button>
      <div className="flex gap-3 pr-6">
        <CardImage
          src={hit?.imageUrl ?? null}
          fallbackSrc={hit?.imageFallbackUrl ?? item.previewUrl}
          name={name}
          number={number}
          className="h-20 w-14 rounded-md object-cover"
          lang={item.language}
          imageMarket={hit?.imageMarket}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-xl tracking-wide uppercase">{name}</p>
          <p className="font-mono text-xs text-muted">{[number, hit?.setName].filter(Boolean).join(' · ') || item.message || 'Sin coincidencia'}</p>
          <LanguageBadge language={item.language} />
          {item.confidence === 'review' && item.status === 'ready' ? (
            <button type="button" onClick={onChangeCard} className="mt-1 ml-1.5 inline-block rounded-full bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] text-black">
              Revisar
            </button>
          ) : null}
        </div>
      </div>
      {item.selectedId ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">
              Idioma
              <select
                value={item.language}
                onChange={(event) => {
                  const next = event.target.value
                  onChange({ language: next === 'EN' || next === 'JP' ? next : 'ES-LATAM' })
                }}
                className={REVIEW_FIELD}
              >
                <option value="ES-LATAM">ES-LATAM</option>
                <option value="EN">EN</option>
                <option value="JP">JP</option>
              </select>
            </label>
            <label className="text-xs text-muted">
              Condición
              <select
                value={item.condition}
                onChange={(event) => onChange({ condition: event.target.value as CardCondition })}
                className={REVIEW_FIELD}
              >
                {CONDITIONS.map((condition) => (
                  <option key={condition} value={condition}>
                    {condition}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              Variante
              <select
                value={item.variant}
                onChange={(event) => {
                  const next = item.variants.find((variant) => variant.id === event.target.value)
                  onChange({ variant: event.target.value, priceMxn: next?.priceMxn ?? null })
                }}
                className={REVIEW_FIELD}
              >
                {item.variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              Cantidad
              <input
                type="number"
                min={1}
                value={item.quantity}
                onChange={(event) => onChange({ quantity: Math.max(1, Number(event.target.value) || 1) })}
                className={REVIEW_FIELD}
              />
            </label>
            <div className="col-span-2">
              <PaidField
                value={paidText(item, fx)}
                onChange={(paid) => onChange({ paid, paidToday: false })}
                onToday={() => onChange({ paid: '', paidToday: true })}
                todayMxn={todayPrice(item, fx)}
                perCopy={item.quantity > 1}
                inputClassName={`${REVIEW_FIELD} tabular-nums`}
              />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-4">
            <button type="button" onClick={onOpen} className="min-h-9 text-sm text-accent-text hover:underline">
              Abrir ficha
            </button>
            {canSwitch ? (
              <button type="button" onClick={onChangeCard} className="min-h-9 text-sm text-paper hover:underline">
                Cambiar
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <p className="mt-2 font-mono text-xs text-muted">{item.status === 'reading' ? 'Analizando...' : item.message}</p>
      )}
    </li>
  )
}

function newItemId(): string {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `scan-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function selectedHit(item: ScanItem): CardHit | null {
  return item.candidates.find((hit) => hit.id === item.selectedId) ?? null
}

function blankItem(id: string, previewUrl: string, language: CardLanguage): ScanItem {
  return {
    id,
    status: 'reading',
    previewUrl,
    message: '',
    read: null,
    candidates: [],
    selectedId: null,
    confidence: 'review',
    priceMxn: null,
    variants: [{ id: 'normal', label: 'Normal', priceMxn: null }],
    language,
    condition: 'NM',
    variant: 'normal',
    quantity: 1,
  }
}

function LanguageBadge({ language, tone = 'sheet' }: { language: CardLanguage; tone?: 'tray' | 'sheet' }) {
  return (
    <span
      className={
        tone === 'tray'
          ? 'mt-1 mr-1 inline-block rounded-full border border-white/25 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-white/80'
          : 'mt-1 inline-block rounded-full border border-line px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-muted'
      }
    >
      {language}
    </span>
  )
}

async function loadQuote(cardId: string, language: CardLanguage, fx: FxRates): Promise<Quote> {
  const detail = await getCardDetail(cardId)
  const chosen = preferredVariant(detail.variants)
  const price = (variant: CardVariantPrice | null) =>
    quoteVariant(variant, { rarity: detail.rarity, condition: 'NM', language, fx }).intercambio
  const source = detail.variants.length ? detail.variants : [{ id: 'normal', tcgUsd: detail.tcgUsd, cmEur: detail.cmEur }]
  return {
    rarity: detail.rarity,
    priceMxn: price(chosen ?? source[0]),
    variant: chosen?.id ?? 'normal',
    variants: source.map((item) => ({ id: item.id, label: variantLabel(item.id), priceMxn: price(item), tcgUsd: item.tcgUsd, cmEur: item.cmEur })),
  }
}

class ScanQuotaError extends Error {}

function scanErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : ''
  if (/memory|allocation|out of memory|quotaexceeded/i.test(message)) {
    return 'El teléfono se quedó sin memoria al leer la foto. Intenta de nuevo.'
  }
  return message || fallback
}

/** Sin tope, una conexión que se corta dejaría el indicador girando para siempre. */
const SCAN_TIMEOUT_MS = 90_000

async function scanCard(cardImageBase64: string, cornerImageBase64: string): Promise<{ read: ScanRead; cardsVisible: number }> {
  const { data, error } = await supabase.functions.invoke('scan-card', {
    body: { cardImageBase64, cornerImageBase64 },
    signal: AbortSignal.timeout(SCAN_TIMEOUT_MS),
  })
  if (error) {
    if (isQuotaError(error)) throw new ScanQuotaError(QUOTA_MESSAGE)
    throw new Error(await readInvokeError(error))
  }
  const body = data as ScanBody
  if (body?.error) throw new Error(body.error)
  return { read: toScanRead(body), cardsVisible: positiveInt(body?.cardsVisible) ?? 1 }
}

async function scanPage(pageImageBase64: string, imageSize: string): Promise<{ cards: PageCard[]; remaining: number | null; unlimited: boolean }> {
  const { data, error } = await supabase.functions.invoke('scan-card', {
    body: { mode: 'page', cardImageBase64: pageImageBase64, imageSize },
    signal: AbortSignal.timeout(SCAN_TIMEOUT_MS),
  })
  if (error) {
    if (isQuotaError(error)) throw new ScanQuotaError(await readInvokeError(error))
    throw new Error(await readInvokeError(error))
  }
  const body = data as { cards?: unknown; remaining?: number | null; unlimited?: boolean } | null
  const cards = Array.isArray(body?.cards) ? (body.cards as (ScanBody & { box?: unknown })[]) : []
  if (!cards.length) throw new Error('No encontré cartas en esa foto. Llena el marco con la página y evita los reflejos.')
  const unlimited = body?.unlimited === true
  return {
    cards: cards.map((card) => ({ read: toScanRead(card), box: card.box })),
    unlimited,
    remaining: !unlimited && typeof body?.remaining === 'number' ? body.remaining : null,
  }
}

type ScanBody = {
  error?: string
  game?: string
  name?: string
  number?: string | null
  totalInSet?: number | null
  setCode?: string | null
  hp?: number | null
  firstAttack?: string | null
  visualRarity?: string | null
  energyType?: string | null
  borderColor?: string | null
  cardMechanic?: string | null
  artStyle?: string | null
  cardsVisible?: number | null
  stamp?: string | null
  stampDigits?: string | null
  stampConfidence?: string | null
  confidence?: string | null
  languageConfidence?: string | null
  specialStamp?: string | null
  language?: string | null
  nameJa?: string | null
  remaining?: number | null
  unlimited?: boolean
}

function toScanRead(body: ScanBody): ScanRead {
  const stamp = readStamp(body?.stampDigits, body?.stamp ?? body?.specialStamp, body?.stampConfidence)
  const stampUnsure = stamp == null && readStamp(null, body?.stamp ?? body?.specialStamp, null) != null
  const game = String(body?.game ?? '').toLowerCase().includes('pokemon') ? 'pokemon' : 'other'
  return {
    game,
    ...joinSuffix(typeof body?.name === 'string' ? body.name.trim() : '', cleanNumber(body?.number)),
    totalInSet: positiveInt(body?.totalInSet),
    setCode: cleanSetCode(body?.setCode),
    hp: positiveInt(body?.hp),
    firstAttack: cleanLabel(body?.firstAttack),
    visualRarity: cleanLabel(body?.visualRarity),
    energyType: cleanLabel(body?.energyType),
    borderColor: cleanBorder(body?.borderColor),
    cardMechanic: cleanMechanic(body?.cardMechanic),
    artStyle: cleanArtStyle(body?.artStyle),
    stamp,
    stampUnsure,
    unsure: isLow(body?.confidence),
    language: normalizeScanLanguage(body?.language),
    languageUnsure: isLow(body?.languageConfidence),
    nameJa: typeof body?.nameJa === 'string' && body.nameJa.trim() ? body.nameJa.trim() : null,
    unlimited: body?.unlimited === true,
    remaining: body?.unlimited === true || typeof body?.remaining !== 'number' ? null : body.remaining,
  }
}

function isLow(value: unknown): boolean {
  return typeof value === 'string' && value.trim().toLowerCase() === 'low'
}

function cleanNumber(value: unknown): string | null {
  if (value == null) return null
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value : ''
  const head = raw.trim().replace(/^#/, '').split('/')[0]?.trim() ?? ''
  if (!head || /^(null|none|n\/a)$/i.test(head)) return null
  if (/^\d+$/.test(head)) return String(Number(head))
  return head
}

function cleanSetCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  if (!/^[A-Za-z0-9]{2,10}$/.test(code)) return null
  return code
}

function cleanLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text || /^(null|none|n\/a)$/i.test(text)) return null
  return text
}

function positiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value)
  return null
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const context = (error as { context?: unknown }).context
  return context instanceof Response && context.status === 429
}

async function readInvokeError(error: unknown): Promise<string> {
  const network = 'No hay conexión para analizar la imagen.'
  const server = 'Error del servidor al analizar la imagen.'
  const quota = 'Límite diario de escaneos alcanzado'
  const light = 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.'
  if (!error || typeof error !== 'object') return network
  const named = error as { name?: string; context?: unknown }
  const cause = named.context as { name?: string } | undefined
  if (named.name === 'TimeoutError' || named.name === 'AbortError' || cause?.name === 'TimeoutError' || cause?.name === 'AbortError') {
    return 'El análisis tardó demasiado. Revisa tu conexión y vuelve a intentarlo.'
  }
  if (named.name === 'FunctionsFetchError') return network
  const context = named.context
  if (!(context instanceof Response)) return network
  let bodyError = ''
  try {
    const body = (await context.clone().json()) as { error?: unknown }
    if (typeof body.error === 'string') bodyError = body.error.trim()
  } catch {
    bodyError = ''
  }
  const genericLight = bodyError.includes('más luz') || bodyError.includes('mas luz')
  if (context.status === 429) return genericLight ? quota : bodyError || quota
  if (context.status >= 500) return genericLight ? server : bodyError || server
  if (bodyError) return bodyError
  if (context.status >= 400) return server
  return light
}
