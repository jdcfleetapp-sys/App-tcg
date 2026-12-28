import { friendlyError } from '@kardexia/shared/text/friendlyError'
import {
  addBinderCard,
  createBinder,
  deleteBinder,
  listBinderCards,
  listMyBinders,
  removeBinderCard,
  renameBinder,
  setBinderVisibility,
  type BinderCardRow,
  type BinderRow,
} from '@kardexia/shared/collection/binders'
import { draftFields, planCopyAdd, type BinderCardDraft, type CopyInput } from '@kardexia/shared/collection/binderCopies'
import { patchBinderCard } from '@kardexia/shared/collection/binderEdits'
import { forgetLocalNote } from '@kardexia/shared/collection/binderNotes'
import { clearFolderPreviews } from '@kardexia/shared/collection/folderPreviewCache'
import { safeGetItem, safeRemoveItem, safeSetItem } from '@kardexia/shared/lib/storage'
import { requestPriceRefresh } from '@kardexia/shared/pricing/refreshPrices'
import { useSyncExternalStore } from 'react'
import { persistFolderMemory, type UserSnapshot } from './userSnapshot'

/** La misma clave que la web: la carpeta activa es la que reciben `+` y `- 1 +`. */
const ACTIVE_KEY = 'app-tcg.activeBinderId'
const DEFAULT_NAME = 'Principal'

export type BinderState = {
  binders: BinderRow[]
  bindersReady: boolean
  activeId: string | null
  cards: BinderCardRow[]
  cardsReady: boolean
  error: string | null
}

const EMPTY: BinderState = { binders: [], bindersReady: false, activeId: null, cards: [], cardsReady: false, error: null }
let state: BinderState = EMPTY
let token = 0
const listeners = new Set<() => void>()
/** Última lectura de cada carpeta: al volver a abrirla no se vacía la pantalla. */
const cardsByBinder = new Map<string, BinderCardRow[]>()
let snapshotUserId: string | null = null

function persistSoon() {
  if (!snapshotUserId || !state.bindersReady) return
  persistFolderMemory(snapshotUserId, state.binders, Object.fromEntries(cardsByBinder), state.activeId)
}

export function bindSnapshotUser(userId: string | null) {
  snapshotUserId = userId
}

export function hydrateBindersFromSnapshot(snapshot: UserSnapshot) {
  cardsByBinder.clear()
  for (const [id, cards] of Object.entries(snapshot.cardsByBinder)) cardsByBinder.set(id, cards)
  const activeId = snapshot.activeId && snapshot.binders.some((binder) => binder.id === snapshot.activeId) ? snapshot.activeId : (snapshot.binders[0]?.id ?? null)
  const cards = activeId ? (cardsByBinder.get(activeId) ?? []) : []
  commit({
    binders: snapshot.binders,
    bindersReady: snapshot.binders.length > 0 || snapshot.at > 0,
    activeId,
    cards,
    cardsReady: activeId ? cardsByBinder.has(activeId) : true,
    error: null,
  })
}

export function cardsSnapshot(): Record<string, BinderCardRow[]> {
  return Object.fromEntries(cardsByBinder)
}

function commit(patch: Partial<BinderState>) {
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}

export function useBinders(): BinderState & { active: BinderRow | null } {
  const snapshot = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => state,
  )
  return { ...snapshot, active: snapshot.binders.find((binder) => binder.id === snapshot.activeId) ?? null }
}

export function binderState(): BinderState {
  return state
}

function remember(id: string | null) {
  if (id) safeSetItem(ACTIVE_KEY, id)
  else safeRemoveItem(ACTIVE_KEY)
}

function message(reason: unknown, fallback: string): string {
  return friendlyError(reason, fallback)
}

/** Sin sesión no hay carpetas. */
export function clearBinders() {
  token += 1
  clearFolderPreviews()
  cardsByBinder.clear()
  snapshotUserId = null
  state = EMPTY
  for (const listener of listeners) listener()
}

async function loadCards(id: string) {
  const mine = ++token
  const cached = cardsByBinder.get(id)
  if (cached) commit({ cards: cached, cardsReady: true })
  else commit({ cardsReady: false })
  try {
    const cards = await listBinderCards(id)
    if (mine !== token) return
    cardsByBinder.set(id, cards)
    commit({ cards, cardsReady: true, error: null })
    persistSoon()
  } catch (reason) {
    if (mine !== token) return
    if (cached) {
      commit({ cardsReady: true, error: message(reason, 'No pude abrir la carpeta.') })
      return
    }
    commit({ cards: [], cardsReady: true, error: message(reason, 'No pude abrir la carpeta.') })
  }
}

/** Lee las carpetas y abre la activa (la guardada, o la más reciente). */
export async function refreshBinders(): Promise<void> {
  try {
    const binders = await listMyBinders()
    const saved = state.activeId ?? safeGetItem(ACTIVE_KEY)
    const activeId = binders.some((binder) => binder.id === saved) ? saved : (binders[0]?.id ?? null)
    const changed = activeId !== state.activeId
    const cached = activeId ? cardsByBinder.get(activeId) : undefined
    commit(
      changed
        ? { binders, bindersReady: true, activeId, cards: cached ?? [], cardsReady: cached != null, error: null }
        : { binders, bindersReady: true, activeId, error: null },
    )
    remember(activeId)
    persistSoon()
    if (activeId && (changed || !state.cardsReady || cached != null)) await loadCards(activeId)
    if (!activeId) commit({ cards: [], cardsReady: true })
  } catch (reason) {
    commit({ bindersReady: true, error: message(reason, 'No pude cargar tus carpetas.') })
  }
}

/** Abre una carpeta: pasa a ser la activa. */
export async function openBinder(id: string): Promise<void> {
  if (id === state.activeId && state.cardsReady) {
    remember(id)
    return
  }
  const cached = cardsByBinder.get(id)
  commit({ activeId: id, cards: cached ?? [], cardsReady: cached != null })
  remember(id)
  await loadCards(id)
}

/** Vuelve a leer las cartas de la carpeta, si es la abierta (por ejemplo, al guardar un lote del escáner). */
export async function reloadBinder(id: string): Promise<void> {
  clearFolderPreviews()
  if (id === state.activeId) await loadCards(id)
}

export async function createFolder(name: string, isPublic = false): Promise<BinderRow> {
  const created = await createBinder(name, isPublic)
  clearFolderPreviews()
  commit({ binders: [created, ...state.binders], activeId: created.id, cards: [], cardsReady: true })
  remember(created.id)
  persistSoon()
  return created
}

export async function renameFolder(id: string, name: string): Promise<void> {
  await renameBinder(id, name)
  const trimmed = name.trim().slice(0, 80)
  commit({ binders: state.binders.map((binder) => (binder.id === id ? { ...binder, name: trimmed } : binder)) })
}

export async function deleteFolder(id: string): Promise<void> {
  await deleteBinder(id)
  clearFolderPreviews()
  const binders = state.binders.filter((binder) => binder.id !== id)
  if (state.activeId !== id) {
    commit({ binders })
    return
  }
  const next = binders[0]?.id ?? null
  token += 1
  commit({ binders, activeId: next, cards: [], cardsReady: !next })
  remember(next)
  if (next) await loadCards(next)
}

export async function setFolderVisibility(id: string, isPublic: boolean): Promise<void> {
  await setBinderVisibility(id, isPublic)
  commit({ binders: state.binders.map((binder) => (binder.id === id ? { ...binder, is_public: isPublic } : binder)) })
}

async function ensureActive(): Promise<BinderRow> {
  if (!state.bindersReady) await refreshBinders()
  const active = state.binders.find((binder) => binder.id === state.activeId)
  if (active) {
    if (!state.cardsReady) await loadCards(active.id)
    return active
  }
  return createFolder(DEFAULT_NAME)
}

/** Cambia una fila al momento y la guarda; si falla, vuelve a leer la carpeta. */
async function editRow(rowId: string, change: (row: BinderCardRow) => BinderCardRow | null, save: () => Promise<void>) {
  const binderId = state.activeId
  commit({
    cards: state.cards.flatMap((card) => {
      if (card.id !== rowId) return [card]
      const next = change(card)
      return next ? [next] : []
    }),
    error: null,
  })
  try {
    await save()
    clearFolderPreviews()
  } catch (reason) {
    if (binderId) await loadCards(binderId)
    throw reason
  }
}

/** Suma copias a la carpeta activa: crece la fila igual o crea otra. Devuelve la carpeta. */
export async function addCopy(input: CopyInput & { certNumber?: string | null; gradedValueMxn?: number | null }): Promise<BinderRow> {
  const binder = await ensureActive()
  const plan = planCopyAdd(state.cards, binder.id, input)
  if (plan.kind === 'quantity') {
    await changeQuantity(plan.rowId, plan.quantity)
    return binder
  }
  if (plan.kind === 'merge') {
    const { quantity, pricePaidMxn: price_paid_mxn } = plan
    await editRow(plan.rowId, (row) => ({ ...row, quantity, price_paid_mxn }), () => patchBinderCard(plan.rowId, { quantity, price_paid_mxn }))
    return binder
  }
  const saved = await addBinderCard({
    binderId: binder.id,
    cardId: input.cardId,
    language: input.language,
    condition: input.condition,
    variant: plan.variant,
    quantity: input.quantity ?? 1,
    pricePaidMxn: input.pricePaidMxn ?? null,
    gradingCompany: plan.gradingCompany,
    grade: plan.grade,
    certNumber: input.certNumber ?? null,
    gradedValueMxn: input.gradedValueMxn ?? null,
  })
  clearFolderPreviews()
  requestPriceRefresh([input.cardId])
  if (state.activeId === binder.id && !state.cards.some((card) => card.id === saved.id)) commit({ cards: [...state.cards, saved] })
  return binder
}

/** Menos de una copia quita la fila. */
export async function changeQuantity(rowId: string, quantity: number): Promise<void> {
  if (quantity < 1) await editRow(rowId, () => null, () => removeBinderCard(rowId))
  else await editRow(rowId, (row) => ({ ...row, quantity }), () => patchBinderCard(rowId, { quantity }))
}

export async function saveCard(rowId: string, draft: BinderCardDraft): Promise<void> {
  if (draft.quantity < 1) {
    await changeQuantity(rowId, 0)
    return
  }
  const fields = draftFields(draft)
  await editRow(rowId, (row) => ({ ...row, ...fields }), () => patchBinderCard(rowId, fields))
  forgetLocalNote(rowId)
}

/** Sigue siendo la misma fila: conserva certificación, costo, notas y cantidad. */
export async function moveCard(rowId: string, binderId: string): Promise<void> {
  if (!state.binders.some((binder) => binder.id === binderId)) throw new Error('No encontré esa carpeta.')
  await editRow(rowId, () => null, () => patchBinderCard(rowId, { binder_id: binderId }))
}

export async function removeCard(rowId: string): Promise<void> {
  await editRow(rowId, () => null, () => removeBinderCard(rowId))
}
