import { useSyncExternalStore } from 'react'
import { isJapaneseCardId } from '@kardexia/shared/catalog/cardLanguage'
import type { CardHit } from '@kardexia/shared/catalog/tcgdex'
import { listBinderCards } from '@kardexia/shared/collection/binders'
import { saveCopy } from '@kardexia/shared/collection/saveCopy'
import { getFxRates, peekFxRates, type FxRates } from '@kardexia/shared/pricing/fx'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { requestPriceRefresh } from '@kardexia/shared/pricing/refreshPrices'
import { matchScan, scanLanguageFor, type ScanMatch, type ScanRead } from '@kardexia/shared/scanner/matchPipeline'
import { eachLimited } from '@kardexia/shared/scanner/pageBox'
import { settleSets, type PageCard as SettledCard } from '@kardexia/shared/scanner/pageConsensus'
import { chooseCard, paidOf, readyToAdd, replaceWithCards, saveScanItems, settlePage, type ScanItem } from '@kardexia/shared/scanner/scanBatch'
import { blankItem, dropFailedScan, loadQuote, newItemId, ScanCallError, ScanQuotaError, scanCard, scanPage } from '@kardexia/shared/scanner/scanClient'
import { createScanJobs, NO_JOBS, type ScanJobsView } from '@kardexia/shared/scanner/scanJobs'
import { activeScanMode, savedScanMode, saveScanMode, type ScanMode } from '@kardexia/shared/scanner/scanMode'
import { CARD_COOLDOWN_MS, createShutter, MAX_PENDING_PAGES, PAGE_COOLDOWN_MS } from '@kardexia/shared/scanner/shutter'
import { plural } from '@kardexia/shared/text/plural'
import { cropPageCard, cropShotCard, type CardShot, type PageShot } from './imagePrep'
import { SHOT_TAKEN, type SavedBatch } from './postSave'
import { friendlyError } from './scanErrors'
import { supabase } from '@kardexia/shared/platform/platform'
import { bindScanQuota, readRemaining, readUnlimited, saveRemaining, saveUnlimited, scansExhausted } from './scanQuota'

/** Idioma de una carta cuando la foto no lo deja claro. Es el predeterminado de la web. */
const DEFAULT_LANGUAGE: CardLanguage = 'ES-LATAM'
/** Cartas de una página que se buscan en el catálogo a la vez, como en la web. */
const PAGE_LOOKUPS = 3
const PRO_PAGE = 'Escanear una página completa es parte de Kardexia PRO.'

export type ScanSessionState = {
  items: ScanItem[]
  jobs: ScanJobsView
  /** Se está tomando o preparando una foto. */
  shutterBusy: boolean
  /** Lo último que dijo `scan-card` hoy; null mientras no ha dicho nada. */
  remaining: number | null
  unlimited: boolean
  notice: string
  fx: FxRates
  /** El modo guardado en este teléfono. El que se usa sale de `activeScanMode` con el plan. */
  mode: ScanMode
  saving: boolean
  /** Lo último que se guardó; se borra con la siguiente foto. */
  lastSaved: SavedBatch | null
}

let state: ScanSessionState = {
  items: [],
  jobs: NO_JOBS,
  shutterBusy: false,
  remaining: null,
  unlimited: false,
  notice: '',
  fx: peekFxRates(),
  mode: 'card',
  saving: false,
  lastSaved: null,
}
const listeners = new Set<() => void>()

function commit(patch: Partial<ScanSessionState>) {
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}

function setItems(change: (items: ScanItem[]) => ScanItem[]) {
  commit({ items: change(state.items) })
}

const jobs = createScanJobs((view) => commit({ jobs: view }))
const shutter = createShutter((busy) => commit({ shutterBusy: busy }))

export function useScanSession(): ScanSessionState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => state,
  )
}

export function scanSession(): ScanSessionState {
  return state
}

/** Lee el modo y las lecturas de hoy ya guardados en el teléfono. Se llama al terminar de leer el almacenamiento. */
export function startScanSession() {
  const now = Date.now()
  commit({ mode: savedScanMode(), remaining: readRemaining(now), unlimited: readUnlimited(now), fx: peekFxRates() })
  void getFxRates()
    .then((fx) => commit({ fx }))
    .catch(() => undefined)
}

export function usedMode(plan: { ready: boolean; pro: boolean }): ScanMode {
  return activeScanMode(state.mode, plan)
}

/** Cambia el modo. `Página` es de PRO: si la cuenta ya se sabe gratuita, solo avisa. */
export function chooseMode(next: ScanMode, plan: { ready: boolean; pro: boolean }): boolean {
  if (next === 'page' && plan.ready && !plan.pro) {
    commit({ notice: PRO_PAGE })
    return false
  }
  commit({ mode: next, notice: '' })
  saveScanMode(next)
  return true
}

export function setNotice(notice: string) {
  commit({ notice })
}

export function canShootPage(): boolean {
  return shutter.ready() && jobs.view().pages < MAX_PENDING_PAGES
}

function has(id: string): boolean {
  return state.items.some((item) => item.id === id)
}

function patchItem(id: string, patch: Partial<ScanItem>) {
  setItems((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)))
}

function dropItem(id: string) {
  jobs.dismiss(id)
  setItems((items) => items.filter((item) => item.id !== id))
}

export function bindScanUser(userId: string | null) {
  bindScanQuota(userId)
  const now = Date.now()
  commit({ remaining: readRemaining(now), unlimited: readUnlimited(now) })
  if (!userId || readUnlimited(now)) return
  // El tope ilimitado de admin lo aplica `scan-card`; `is_admin()` deja verlo al entrar, sin esperar la primera foto.
  void supabase.rpc('is_admin').then(({ data }) => {
    if (data !== true) return
    commit({ unlimited: true, remaining: null })
    saveUnlimited(Date.now())
  })
}

export function quotaBlocked(): boolean {
  return scansExhausted(state.remaining, state.unlimited)
}

function showRemaining(result: { unlimited: boolean; remaining: number | null }) {
  if (result.unlimited) {
    commit({ unlimited: true, remaining: null })
    saveUnlimited(Date.now())
  } else if (result.remaining != null) {
    commit({ unlimited: false, remaining: result.remaining })
    saveRemaining(result.remaining, Date.now())
  }
}

function outOfReads(message: string) {
  commit({ remaining: 0, unlimited: false, notice: message })
  saveRemaining(0, Date.now())
}

/** `1 carta`. El disparador queda libre cuando la foto ya está en el lote; la lectura sigue aparte. */
export function readCardPhoto(capture: () => Promise<CardShot>): Promise<void> {
  const id = newItemId()
  return jobs.track(id, 'card', () => readCardJob(id, capture))
}

async function readCardJob(id: string, capture: () => Promise<CardShot>) {
  let shot: CardShot | null
  try {
    shot = await shutter.shoot(CARD_COOLDOWN_MS, async () => {
      const taken = await capture()
      commit(SHOT_TAKEN)
      setItems((items) => [...items, { ...blankItem(id, taken.photoUri, DEFAULT_LANGUAGE), scanGroupId: id, photoCropped: false }])
      return taken
    })
  } catch (error) {
    commit({ notice: friendlyError(error, 'No pude preparar la foto. Inténtalo otra vez.') })
    return
  }
  if (!shot) return
  try {
    const { read, cardsVisible, box } = await scanCard(shot.cardBase64, shot.cornerBase64)
    if (cardsVisible >= 2) commit({ notice: 'Se ven varias cartas en la foto. Para leerlas todas usa Página.' })
    showRemaining(read)
    const cropped = await cropShotCard(shot, box)
    if (cropped) patchItem(id, { previewUrl: cropped, photoCropped: true })
    await resolveRead(id, read)
  } catch (error) {
    if (error instanceof ScanQuotaError) {
      dropItem(id)
      outOfReads(error.message)
      return
    }
    if (dropFailedScan(error) || error instanceof ScanCallError) {
      dropItem(id)
      commit({ notice: friendlyError(error, 'No pude leer la carta.') })
      return
    }
    const message = friendlyError(error, 'No pude leer la carta.')
    patchItem(id, { status: 'error', message })
    if (has(id)) commit({ notice: message })
  }
}

/** Busca en el catálogo una carta ya leída y la deja lista en el lote. */
async function resolveRead(id: string, read: ScanRead): Promise<ScanMatch | null> {
  if (read.game !== 'pokemon') {
    patchItem(id, { status: 'error', message: 'Esto no parece una carta de Pokémon TCG.', read })
    return null
  }
  if (!read.name && !read.number && !read.nameJa) {
    patchItem(id, { status: 'error', message: 'No pude leer esta carta. Repite la toma o usa 1 carta.', read })
    return null
  }
  const matched = await matchScan(read)
  await applyMatch(id, read, matched, scanLanguageFor(read.language, DEFAULT_LANGUAGE))
  return matched
}

async function applyMatch(id: string, read: ScanRead, matched: ScanMatch, readLanguage: CardLanguage) {
  const language = matched.selected && isJapaneseCardId(matched.selected.id) ? 'JP' : readLanguage
  const quote = matched.selected ? await loadQuote(matched.selected.id, language, state.fx) : null
  if (state.items.find((item) => item.id === id)?.chosen) return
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

/** `Página`: cada carta de la foto entra al lote por separado, con su propio recorte. */
export async function readPagePhoto(capture: () => Promise<PageShot>): Promise<void> {
  if (!canShootPage()) {
    commit({ notice: 'Espera a que termine una de las hojas que se están analizando.' })
    return
  }
  const pageId = newItemId()
  await jobs.track(pageId, 'page', () => readPageJob(pageId, capture))
}

async function readPageJob(pageId: string, capture: () => Promise<PageShot>) {
  const group = { scanGroupId: pageId, fromPage: true }
  try {
    const shot = await shutter.shoot(PAGE_COOLDOWN_MS, async () => {
      const taken = await capture()
      commit(SHOT_TAKEN)
      setItems((items) => [...items, { ...blankItem(pageId, taken.photoUri, DEFAULT_LANGUAGE), ...group }])
      return taken
    })
    if (!shot) return
    const result = await scanPage(shot.pageBase64, shot.size)
    showRemaining(result)
    // Quitó la foto del lote mientras se analizaba.
    if (!has(pageId)) return
    const reads = settlePage(result.cards.map((card) => card.read))
    const found = await Promise.all(
      result.cards.map(async (card, index) => {
        const read = reads[index]!
        const photo = await cropPageCard(shot, card.box)
        return { read, item: { ...blankItem(newItemId(), photo.uri, DEFAULT_LANGUAGE), ...group, read, photoCropped: photo.cropped } }
      }),
    )
    if (!has(pageId)) return
    setItems((items) => replaceWithCards(items, pageId, found.map((entry) => entry.item)))
    const settled: (SettledCard & { id: string })[] = []
    await eachLimited(found, PAGE_LOOKUPS, async ({ item, read }) => {
      try {
        const match = await resolveRead(item.id, read)
        settled.push({ id: item.id, read, match: match ?? { selected: null, confidence: 'review', candidates: [] } })
      } catch (error) {
        patchItem(item.id, { status: 'error', message: friendlyError(error, 'No pude buscar la carta.') })
        settled.push({ id: item.id, read, match: { selected: null, confidence: 'review', candidates: [] } })
      }
    })
    await applyPageSet(settled)
  } catch (error) {
    dropItem(pageId)
    if (error instanceof ScanQuotaError) outOfReads(error.message)
    else commit({ notice: friendlyError(error, 'No pude leer la página.') })
  }
}

/** Las cartas dudosas de la foto toman el set de la mayoría. Si la persona ya eligió otra, se respeta. */
async function applyPageSet(cards: (SettledCard & { id: string })[]) {
  const matches = await settleSets(cards).catch(() => [])
  await Promise.all(
    matches.map(async (match, index) => {
      const card = cards[index]!
      const current = state.items.find((item) => item.id === card.id)
      if (!match || !current || current.chosen || current.selectedId !== (card.match.selected?.id ?? null)) return
      await applyMatch(card.id, card.read, match, current.language).catch(() => undefined)
    }),
  )
}

/** La carta elegida en las alternativas o en el buscador, con su precio. */
export async function chooseCandidate(id: string, hit: CardHit) {
  const item = state.items.find((entry) => entry.id === id)
  if (!item) return
  const chosen = chooseCard(item, hit, DEFAULT_LANGUAGE)
  setItems((items) => items.map((entry) => (entry.id === id ? chooseCard(entry, hit, DEFAULT_LANGUAGE) : entry)))
  try {
    const quote = await loadQuote(hit.id, chosen.language, state.fx)
    // Eligió otra mientras llegaba el precio.
    if (state.items.find((entry) => entry.id === id)?.selectedId !== hit.id) return
    patchItem(id, { priceMxn: quote.priceMxn, variants: quote.variants, variant: quote.variant, rarity: quote.rarity })
  } catch (error) {
    patchItem(id, { message: friendlyError(error, 'No pude cargar el precio de esa carta.') })
  }
}

/** Idioma, variante, condición o cantidad. Otro idioma es otro precio. */
export async function changeItem(id: string, patch: Partial<Pick<ScanItem, 'language' | 'variant' | 'condition' | 'quantity'>>) {
  const item = state.items.find((entry) => entry.id === id)
  if (!item) return
  const variant = patch.variant ? item.variants.find((entry) => entry.id === patch.variant) : null
  patchItem(id, variant ? { ...patch, priceMxn: variant.priceMxn } : patch)
  if (!patch.language || patch.language === item.language || !item.selectedId) return
  try {
    const quote = await loadQuote(item.selectedId, patch.language, state.fx)
    patchItem(id, { priceMxn: quote.priceMxn, variants: quote.variants, variant: quote.variant, rarity: quote.rarity })
  } catch (error) {
    patchItem(id, { message: friendlyError(error, 'No pude cargar el precio de esa carta.') })
  }
}

export type Removed = { item: ScanItem; index: number }

/** Quita una carta del lote. Lo devuelto sirve para `Deshacer`. */
export function removeItem(id: string): Removed | null {
  const index = state.items.findIndex((item) => item.id === id)
  const item = state.items[index]
  if (!item) return null
  dropItem(id)
  return { item, index }
}

export function restoreItem({ item, index }: Removed) {
  if (has(item.id)) return
  setItems((items) => [...items.slice(0, index), item, ...items.slice(index)])
}

/** Sale del escáner: se descartan el lote y lo que se está analizando. */
export function discardBatch() {
  for (const item of state.items) jobs.dismiss(item.id)
  for (const id of state.items.map((item) => item.scanGroupId).filter((id): id is string => Boolean(id))) jobs.dismiss(id)
  commit({ items: [], notice: '', lastSaved: null })
}

/**
 * Guarda las cartas listas en esa carpeta, una por una, y las saca del lote al guardarse. Si una falla se
 * detiene ahí: al reintentar solo quedan las que faltan. Devuelve cuántas copias se guardaron.
 */
export async function saveBatchTo(binder: { id: string; name: string }): Promise<number> {
  const binderId = binder.id
  const batch = state.items.filter(readyToAdd)
  if (!batch.length || state.saving) return 0
  const wrong = batch.find((item) => paidOf(item, state.fx) === 'invalid')
  if (wrong) throw new Error('Revisa cuánto pagaste: hay un monto que no es válido.')
  const saved: ScanItem[] = []
  commit({ saving: true, notice: '' })
  try {
    let cards = await listBinderCards(binderId)
    await saveScanItems(
      batch,
      async (item) => {
        const paid = paidOf(item, state.fx)
        cards = await saveCopy(cards, binderId, {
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
        saved.push(item)
        dropItem(item.id)
      },
    )
    const copies = saved.reduce((sum, item) => sum + item.quantity, 0)
    if (copies > 0) commit({ lastSaved: { copies, binderId, binderName: binder.name } })
    return copies
  } catch (error) {
    const reason = friendlyError(error, 'No pude guardar el lote.')
    const copies = saved.reduce((sum, item) => sum + item.quantity, 0)
    throw new Error(copies > 0 ? `${copies === 1 ? 'Se guardó' : 'Se guardaron'} ${plural(copies, 'carta')}; aquí quedan las que faltan. ${reason}` : reason)
  } finally {
    requestPriceRefresh(saved.map((item) => item.selectedId!))
    commit({ saving: false })
  }
}
