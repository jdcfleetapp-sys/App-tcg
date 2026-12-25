import type { Session } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { sameSlab, type GradingCompany } from '../lib/grading'
import { patchBinderCard } from '../features/binders/binderEdits'
import { cleanNote, forgetLocalNote, joinNotes, readLocalNotes } from '../features/binders/binderNotes'
import { mergePaid } from '../features/binders/paidPrice'
import {
  addBinderCard,
  createBinder,
  deleteBinder,
  listBinderCards,
  listCardNotes,
  listMyBinders,
  removeBinderCard,
  renameBinder,
  setBinderVisibility,
  type BinderCardRow,
  type BinderRow,
} from '../services/binders'
import { friendlyAuthError } from '../lib/authErrors'
import { rememberReturnPath } from '../lib/authReturn'
import { safeGetItem, safeRemoveItem, safeSetItem } from '../lib/storage'
import { supabase } from '../lib/supabase'

const STORAGE_KEY = 'app-tcg.activeBinderId'
const DEFAULT_NAME = 'Principal'

type Snapshot = {
  session: Session | null
  authReady: boolean
  binders: BinderRow[]
  bindersReady: boolean
  /** No se pudieron leer: `binders` vacío no significa que la persona no tenga carpetas. */
  bindersFailed: boolean
  activeId: string | null
  cards: BinderCardRow[]
  cardsReady: boolean
  cardsFailed: boolean
  error: string | null
  /** Carta recién agregada con un clic, para ofrecer anotar cuánto costó. */
  justAdded: { rowId: string; name: string } | null
}

const empty: Snapshot = {
  session: null,
  authReady: false,
  binders: [],
  bindersReady: false,
  bindersFailed: false,
  activeId: null,
  cards: [],
  cardsReady: false,
  cardsFailed: false,
  error: null,
  justAdded: null,
}

let snapshot: Snapshot = empty
const listeners = new Set<() => void>()
let started = false
/** Lectura de la sesión y sus carpetas. */
let loadToken = 0
/** Lectura de las cartas de una carpeta: cada elección deja sin efecto a la anterior. */
let cardsToken = 0

function emit() {
  for (const listener of listeners) listener()
}

function commit(partial: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...partial }
  emit()
}

function remember(id: string | null) {
  if (id) safeSetItem(STORAGE_KEY, id)
  else safeRemoveItem(STORAGE_KEY)
}

function storedId(): string | null {
  return safeGetItem(STORAGE_KEY)
}

function message(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback
}

async function loadCards(binderId: string, background = false) {
  const token = ++cardsToken
  if (!background) commit({ cardsReady: false, error: null })
  try {
    const cards = await listBinderCards(binderId)
    if (token !== cardsToken) return
    commit({ cards, cardsReady: true, cardsFailed: false, activeId: binderId, error: null })
    void uploadLocalNotes(cards)
  } catch (reason: unknown) {
    if (token !== cardsToken) return
    if (background && snapshot.cardsReady) {
      commit({ error: message(reason, 'No pude abrir la carpeta.') })
      return
    }
    commit({ cards: [], cardsReady: true, cardsFailed: true, error: message(reason, 'No pude abrir la carpeta.') })
  }
}

/** Filas con una nota que ya se está subiendo, o que no aparecieron en la cuenta. */
const settledNotes = new Set<string>()

/**
 * Pasa a la cuenta las notas que quedaron en este navegador, también las de carpetas que no ha abierto: cerrar
 * sesión borra las locales. Cada copia local se quita solo cuando ya se guardó.
 */
async function uploadLocalNotes(cards: BinderCardRow[]) {
  const ids = Object.keys(readLocalNotes()).filter((id) => !settledNotes.has(id))
  if (ids.length === 0) return
  for (const id of ids) settledNotes.add(id)
  const saved = new Map(cards.map((card) => [card.id, card.notes ?? null]))
  const elsewhere = ids.filter((id) => !saved.has(id))
  if (elsewhere.length > 0) {
    try {
      for (const [id, notes] of await listCardNotes(elsewhere)) saved.set(id, notes)
    } catch {
      for (const id of elsewhere) settledNotes.delete(id)
    }
  }
  for (const id of ids) {
    // Se lee otra vez: mientras subían las anteriores pudo editar esta.
    const local = readLocalNotes()[id]
    if (!local || !saved.has(id) || rowEdits.has(id)) continue
    const row = snapshot.cards.find((card) => card.id === id)
    const before = row ? (row.notes ?? null) : (saved.get(id) ?? null)
    const notes = joinNotes(before, local)
    if (notes == null) continue
    try {
      if (notes !== before) await editRow(id, (card) => ({ ...card, notes }), () => patchBinderCard(id, { notes }))
      forgetLocalNote(id)
    } catch {
      // Sigue en este navegador y se intenta de nuevo en la siguiente lectura.
      settledNotes.delete(id)
    }
  }
}

async function loadForSession(session: Session | null, background = false) {
  const token = ++loadToken
  const sameUser = Boolean(session?.user.id && session.user.id === snapshot.session?.user.id)
  const keepView =
    Boolean(session) &&
    sameUser &&
    snapshot.bindersReady &&
    (background || snapshot.binders.length > 0)
  if (!sameUser) cardsToken += 1
  commit({ session, authReady: true, error: null })
  if (!session) {
    remember(null)
    commit({
      binders: [],
      bindersReady: true,
      bindersFailed: false,
      activeId: null,
      cards: [],
      cardsReady: true,
      cardsFailed: false,
    })
    return
  }

  if (!keepView) commit({ bindersReady: false, cardsReady: false })
  try {
    const binders = await listMyBinders()
    if (token !== loadToken) return
    const saved = storedId()
    const activeId =
      (keepView && snapshot.activeId && binders.some((binder) => binder.id === snapshot.activeId)
        ? snapshot.activeId
        : null) ??
      binders.find((binder) => binder.id === saved)?.id ??
      binders.find((binder) => binder.name === DEFAULT_NAME)?.id ??
      binders[0]?.id ??
      null
    if (keepView) {
      const sameFolder = activeId != null && activeId === snapshot.activeId && snapshot.cardsReady
      commit({ binders, bindersReady: true, bindersFailed: false, activeId })
      remember(activeId)
      if (activeId) await loadCards(activeId, sameFolder)
      else commit({ cards: [], cardsReady: true })
      return
    }
    commit({ binders, bindersReady: true, bindersFailed: false, activeId, cards: [], cardsReady: !activeId, cardsFailed: false })
    remember(activeId)
    if (activeId) await loadCards(activeId)
  } catch (reason: unknown) {
    if (token !== loadToken) return
    if (keepView) {
      commit({ error: message(reason, 'No pude cargar las carpetas.') })
      return
    }
    commit({
      binders: [],
      bindersReady: true,
      bindersFailed: true,
      cards: [],
      cardsReady: true,
      error: message(reason, 'No pude cargar las carpetas.'),
    })
  }
}

function ensureStarted() {
  if (started) return
  started = true
  void supabase.auth.getSession().then(({ data }) => {
    void loadForSession(data.session)
  })
  supabase.auth.onAuthStateChange((event, session) => {
    if (!session && event !== 'SIGNED_OUT' && snapshot.session) return
    const sameUser = Boolean(session?.user.id && session.user.id === snapshot.session?.user.id)
    if (sameUser && snapshot.bindersReady && (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN')) {
      commit({ session, authReady: true })
      void loadForSession(session, true)
      return
    }
    void loadForSession(session)
  })
}

export function subscribe(listener: () => void) {
  ensureStarted()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSnapshot() {
  return snapshot
}

export function useActiveBinder() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const active = current.binders.find((binder) => binder.id === current.activeId) ?? null
  return { ...current, active }
}

/**
 * Copias sin gradear que cuenta y cambia el control rápido. Una gradeada vale distinto y es única: solo se toca
 * desde la carpeta. Se prefiere la variante base si se conoce; `normal` es el valor de los registros viejos.
 */
export function stackForCard(cards: BinderCardRow[], cardId: string, baseVariant?: string | null): BinderCardRow | null {
  const raw = cards.filter((card) => card.card_id === cardId && !card.grading_company && !card.grade)
  if (baseVariant) {
    const rows = raw.filter((card) => card.variant === baseVariant || card.variant === 'normal')
    return rows.find((card) => card.condition === 'NM') ?? rows[0] ?? null
  }
  return (
    raw.find((card) => card.variant === 'normal' && card.language === 'ES-LATAM' && card.condition === 'NM') ??
    raw[0] ??
    null
  )
}

export async function signInWithGoogle() {
  rememberReturnPath()
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  if (error) throw new Error(friendlyAuthError(error))
}

export async function selectActiveBinder(id: string) {
  if (!snapshot.binders.some((binder) => binder.id === id)) return
  if (id === snapshot.activeId && snapshot.cardsReady && !snapshot.cardsFailed) {
    remember(id)
    return
  }
  remember(id)
  commit({ activeId: id })
  await loadCards(id)
}

export async function createNamedBinder(name: string, isPublic = false): Promise<BinderRow> {
  const created = await createBinder(name, isPublic)
  const binders = [created, ...snapshot.binders.filter((binder) => binder.id !== created.id)]
  remember(created.id)
  cardsToken += 1
  commit({ binders, activeId: created.id, cards: [], cardsReady: true, cardsFailed: false, error: null })
  return created
}

export async function changeBinderVisibility(id: string, isPublic: boolean) {
  await setBinderVisibility(id, isPublic)
  commit({ binders: snapshot.binders.map((binder) => (binder.id === id ? { ...binder, is_public: isPublic } : binder)) })
}

export async function refreshActiveBinderCards() {
  await reloadCards()
}

async function ensureActiveBinder(): Promise<BinderRow> {
  if (!snapshot.session) throw new Error('Inicia sesión con Google para guardar cartas.')
  const current = snapshot.binders.find((binder) => binder.id === snapshot.activeId)
  if (current) return current
  const first = snapshot.binders[0]
  if (first) {
    await selectActiveBinder(first.id)
    const picked = snapshot.binders.find((binder) => binder.id === snapshot.activeId)
    if (picked) return picked
  }
  defaultBinder ??= openDefaultBinder().finally(() => {
    defaultBinder = null
  })
  return defaultBinder
}

let defaultBinder: Promise<BinderRow> | null = null

/** Crea "Principal" solo si el servidor confirma que no hay carpetas; si no responde, falla sin crear nada. */
async function openDefaultBinder(): Promise<BinderRow> {
  const binders = await listMyBinders()
  const found = binders.find((binder) => binder.name === DEFAULT_NAME) ?? binders[0]
  if (!found) return createNamedBinder(DEFAULT_NAME)
  remember(found.id)
  commit({ binders, bindersFailed: false, activeId: found.id })
  await loadCards(found.id)
  return found
}

async function reloadCards() {
  if (snapshot.activeId) await loadCards(snapshot.activeId, snapshot.cardsReady)
}

export async function reloadActiveBinder() {
  if (!snapshot.session) return
  await loadForSession(snapshot.session, snapshot.bindersReady)
}

const pendingWrites = new Set<Promise<unknown>>()

function trackWrite<T>(write: Promise<T>): Promise<T> {
  pendingWrites.add(write)
  const done = () => pendingWrites.delete(write)
  write.then(done, done)
  return write
}

/** Espera a que terminen de guardarse las cartas: leer antes traería los datos viejos. */
export async function whenSaved(): Promise<void> {
  while (pendingWrites.size > 0) await Promise.allSettled([...pendingWrites])
}

type RowEdit = { saved: BinderCardRow | null; index: number; pending: number }

const rowEdits = new Map<string, RowEdit>()

/**
 * Muestra el cambio de una fila antes de guardarlo. Si falla, solo esa fila vuelve a lo último que sí se
 * guardó: las demás ediciones y la carpeta abierta quedan como están. `change` da null para quitarla.
 */
async function editRow(
  rowId: string,
  change: (row: BinderCardRow) => BinderCardRow | null,
  save: () => Promise<void>,
): Promise<void> {
  const index = snapshot.cards.findIndex((card) => card.id === rowId)
  const row = snapshot.cards[index]
  if (!row) return trackWrite(save())
  const next = change(row)
  const edit = rowEdits.get(rowId) ?? { saved: row, index, pending: 0 }
  edit.pending += 1
  rowEdits.set(rowId, edit)
  commit({
    cards: next ? snapshot.cards.map((card) => (card.id === rowId ? next : card)) : snapshot.cards.filter((card) => card.id !== rowId),
    error: null,
  })
  try {
    await trackWrite(save())
    edit.saved = next
  } catch (reason: unknown) {
    const current = snapshot.cards.find((card) => card.id === rowId) ?? null
    // Si la fila ya cambió otra vez o se abrió otra carpeta, no hay nada que devolver.
    if (current === next && edit.saved && snapshot.activeId === edit.saved.binder_id) {
      const saved = edit.saved
      commit({
        cards: current
          ? snapshot.cards.map((card) => (card.id === rowId ? saved : card))
          : [...snapshot.cards.slice(0, edit.index), saved, ...snapshot.cards.slice(edit.index)],
      })
    }
    throw reason
  } finally {
    edit.pending -= 1
    if (edit.pending === 0) rowEdits.delete(rowId)
  }
}

export async function changeCardQuantity(rowId: string, quantity: number) {
  if (quantity < 1) await editRow(rowId, () => null, () => removeBinderCard(rowId))
  else await editRow(rowId, (row) => ({ ...row, quantity }), () => patchBinderCard(rowId, { quantity }))
}

/** Cambia la fila de carpeta: conserva certificación, costo, notas y cantidad porque sigue siendo la misma. */
export async function moveBinderCard(rowId: string, binderId: string) {
  if (!snapshot.binders.some((binder) => binder.id === binderId)) throw new Error('No encontré esa carpeta.')
  await editRow(rowId, () => null, () => patchBinderCard(rowId, { binder_id: binderId }))
  // La abrió mientras se guardaba: la lectura pudo llegar antes que la carta.
  if (snapshot.activeId === binderId) await loadCards(binderId, true)
}

export async function saveCardPaid(rowId: string, pricePaidMxn: number | null) {
  await editRow(rowId, (row) => ({ ...row, price_paid_mxn: pricePaidMxn }), () => patchBinderCard(rowId, { price_paid_mxn: pricePaidMxn }))
}

export function dismissPaidPrompt() {
  if (snapshot.justAdded) commit({ justAdded: null })
}

async function whenReady(): Promise<void> {
  if (snapshot.authReady && snapshot.bindersReady && snapshot.cardsReady) return
  await new Promise<void>((resolve) => {
    function check() {
      if (!(snapshot.authReady && snapshot.bindersReady && snapshot.cardsReady)) return
      listeners.delete(check)
      resolve()
    }
    listeners.add(check)
    check()
  })
}

/** Fila que ya guarda esta misma copia: a esa se le suma la cantidad en lugar de crear otra. */
export function findSameCopy(
  cards: BinderCardRow[],
  binderId: string,
  copy: {
    cardId: string
    language: CardLanguage
    condition: CardCondition
    variant: string
    gradingCompany: GradingCompany | null
    grade: string | null
  },
): BinderCardRow | null {
  return (
    cards.find(
      (card) =>
        card.binder_id === binderId &&
        card.card_id === copy.cardId &&
        card.language === copy.language &&
        card.condition === copy.condition &&
        card.variant === copy.variant &&
        sameSlab(card, copy),
    ) ?? null
  )
}

export async function addToActiveBinder(input: {
  /** Id para la fila nueva: reintentar con el mismo no crea otra. */
  rowId?: string
  cardId: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity?: number
  pricePaidMxn?: number | null
  gradingCompany?: GradingCompany | null
  grade?: string | null
  certNumber?: string | null
  gradedValueMxn?: number | null
  /** Nombre de la carta: si queda en una fila nueva, se ofrece anotar cuánto costó. */
  askPaidFor?: string
}) {
  await whenReady()
  const binder = await ensureActiveBinder()
  const variant = input.variant.trim() || 'normal'
  const gradingCompany = input.gradingCompany ?? null
  const grade = gradingCompany ? input.grade?.trim() || null : null
  // Sin las cartas a la vista no se sabe si ya tiene esta copia, y se guardaría en otra fila.
  if (snapshot.cardsFailed) {
    await loadCards(binder.id)
    if (snapshot.cardsFailed) throw new Error(snapshot.error ?? 'No pude abrir la carpeta.')
  }
  if (input.rowId && snapshot.cards.some((card) => card.id === input.rowId)) return binder
  const existing = findSameCopy(snapshot.cards, binder.id, { ...input, variant, gradingCompany, grade })
  if (existing) {
    const added = input.quantity ?? 1
    const quantity = existing.quantity + added
    if (input.pricePaidMxn == null) {
      await changeCardQuantity(existing.id, quantity)
      return binder
    }
    const price_paid_mxn = mergePaid({ quantity: existing.quantity, paid: existing.price_paid_mxn }, { quantity: added, paid: input.pricePaidMxn })
    await editRow(existing.id, (row) => ({ ...row, quantity, price_paid_mxn }), () => patchBinderCard(existing.id, { quantity, price_paid_mxn }))
    return binder
  }
  const saved = await trackWrite(addBinderCard({
    id: input.rowId,
    binderId: binder.id,
    cardId: input.cardId,
    language: input.language,
    condition: input.condition,
    variant,
    quantity: input.quantity ?? 1,
    pricePaidMxn: input.pricePaidMxn ?? null,
    gradingCompany,
    grade,
    certNumber: input.certNumber ?? null,
    gradedValueMxn: input.gradedValueMxn ?? null,
  }))
  if (snapshot.activeId === binder.id && !snapshot.cards.some((card) => card.id === saved.id)) {
    commit({ cards: [...snapshot.cards, saved], error: null })
  }
  if (input.askPaidFor) commit({ justAdded: { rowId: saved.id, name: input.askPaidFor } })
  return binder
}

export async function addDefaultCopy(cardId: string, language: CardLanguage = 'ES-LATAM', variant = 'normal', askPaidFor?: string) {
  return addToActiveBinder({
    cardId,
    language,
    condition: 'NM',
    variant,
    askPaidFor,
  })
}

export type BinderCardDraft = {
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  pricePaidMxn: number | null
  gradingCompany: GradingCompany | null
  grade: string | null
  certNumber: string | null
  gradedValueMxn: number | null
  notes: string
}

export async function saveBinderCard(rowId: string, patch: BinderCardDraft) {
  if (patch.quantity < 1) {
    await changeCardQuantity(rowId, 0)
    return
  }
  const fields = {
    language: patch.language,
    condition: patch.condition,
    variant: patch.variant.trim() || 'normal',
    quantity: patch.quantity,
    price_paid_mxn: patch.pricePaidMxn,
    grading_company: patch.gradingCompany,
    grade: patch.gradingCompany ? patch.grade : null,
    cert_number: patch.certNumber,
    graded_value_mxn: patch.gradedValueMxn,
    notes: cleanNote(patch.notes),
  }
  await editRow(rowId, (row) => ({ ...row, ...fields }), () => patchBinderCard(rowId, fields))
  forgetLocalNote(rowId)
}

export async function renameActiveBinder(id: string, name: string) {
  await renameBinder(id, name)
  const trimmed = name.trim().slice(0, 80)
  commit({
    binders: snapshot.binders.map((binder) => (binder.id === id ? { ...binder, name: trimmed } : binder)),
    error: null,
  })
}

export async function removeActiveBinder(id: string) {
  await deleteBinder(id)
  const binders = snapshot.binders.filter((binder) => binder.id !== id)
  const next = snapshot.activeId === id ? (binders[0]?.id ?? null) : snapshot.activeId
  remember(next)
  if (next === snapshot.activeId) {
    commit({ binders, error: null })
    return
  }
  cardsToken += 1
  commit({ binders, activeId: next, cards: [], cardsReady: !next, cardsFailed: false, error: null })
  if (next) await loadCards(next)
}
