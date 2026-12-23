import type { Session } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { sameSlab, type GradingCompany } from '../lib/grading'
import { patchBinderCard } from '../features/binders/binderEdits'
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
} from '../services/binders'
import { safeGetItem, safeRemoveItem, safeSetItem } from '../lib/storage'
import { supabase } from '../lib/supabase'

const STORAGE_KEY = 'app-tcg.activeBinderId'
const DEFAULT_NAME = 'Principal'

type Snapshot = {
  session: Session | null
  authReady: boolean
  binders: BinderRow[]
  bindersReady: boolean
  activeId: string | null
  cards: BinderCardRow[]
  cardsReady: boolean
  error: string | null
}

const empty: Snapshot = {
  session: null,
  authReady: false,
  binders: [],
  bindersReady: false,
  activeId: null,
  cards: [],
  cardsReady: false,
  error: null,
}

let snapshot: Snapshot = empty
const listeners = new Set<() => void>()
let started = false
let loadToken = 0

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

async function loadCards(binderId: string, token: number, background = false) {
  if (!background) commit({ cardsReady: false, error: null })
  try {
    const cards = await listBinderCards(binderId)
    if (token !== loadToken) return
    commit({ cards, cardsReady: true, activeId: binderId, error: null })
  } catch (reason: unknown) {
    if (token !== loadToken) return
    if (background && snapshot.cardsReady) {
      commit({ error: message(reason, 'No pude abrir la carpeta.') })
      return
    }
    commit({ cards: [], cardsReady: true, error: message(reason, 'No pude abrir la carpeta.') })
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
  commit({ session, authReady: true, error: null })
  if (!session) {
    remember(null)
    commit({
      binders: [],
      bindersReady: true,
      activeId: null,
      cards: [],
      cardsReady: true,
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
      commit({ binders, bindersReady: true, activeId })
      remember(activeId)
      if (activeId) await loadCards(activeId, token, sameFolder)
      else commit({ cards: [], cardsReady: true })
      return
    }
    commit({ binders, bindersReady: true, activeId, cards: [], cardsReady: !activeId })
    remember(activeId)
    if (activeId) await loadCards(activeId, token)
  } catch (reason: unknown) {
    if (token !== loadToken) return
    if (keepView) {
      commit({ error: message(reason, 'No pude cargar las carpetas.') })
      return
    }
    commit({
      binders: [],
      bindersReady: true,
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

function subscribe(listener: () => void) {
  ensureStarted()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return snapshot
}

export function useActiveBinder() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const active = current.binders.find((binder) => binder.id === current.activeId) ?? null
  return { ...current, active }
}

/** Copias de la variante base si se conoce; `normal` es el valor de los registros viejos. */
export function stackForCard(cards: BinderCardRow[], cardId: string, baseVariant?: string | null): BinderCardRow | null {
  if (baseVariant) {
    const rows = cards.filter(
      (card) => card.card_id === cardId && (card.variant === baseVariant || card.variant === 'normal'),
    )
    return rows.find((card) => card.condition === 'NM') ?? rows[0] ?? null
  }
  return (
    cards.find(
      (card) =>
        card.card_id === cardId &&
        card.variant === 'normal' &&
        card.language === 'ES-LATAM' &&
        card.condition === 'NM',
    ) ??
    cards.find((card) => card.card_id === cardId) ??
    null
  )
}

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
  if (error) throw new Error(error.message)
}

export async function selectActiveBinder(id: string) {
  if (!snapshot.binders.some((binder) => binder.id === id)) return
  if (id === snapshot.activeId && snapshot.cardsReady) {
    remember(id)
    return
  }
  remember(id)
  commit({ activeId: id })
  await loadCards(id, loadToken)
}

export async function createNamedBinder(name: string, isPublic = false): Promise<BinderRow> {
  const created = await createBinder(name, isPublic)
  const binders = [created, ...snapshot.binders.filter((binder) => binder.id !== created.id)]
  remember(created.id)
  commit({ binders, activeId: created.id, cards: [], cardsReady: true, error: null })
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
  return createNamedBinder(DEFAULT_NAME)
}

async function reloadCards() {
  const id = snapshot.activeId
  if (!id) return
  const cards = await listBinderCards(id)
  if (snapshot.activeId !== id) return
  commit({ cards, cardsReady: true })
}

export async function reloadActiveBinder() {
  if (!snapshot.session) return
  await loadForSession(snapshot.session, snapshot.bindersReady)
}

export async function changeCardQuantity(rowId: string, quantity: number) {
  const previous = snapshot
  if (quantity < 1) {
    commit({ cards: snapshot.cards.filter((card) => card.id !== rowId), error: null })
    try {
      await removeBinderCard(rowId)
    } catch (reason: unknown) {
      snapshot = previous
      emit()
      throw reason
    }
    return
  }
  commit({
    cards: snapshot.cards.map((card) => (card.id === rowId ? { ...card, quantity } : card)),
    error: null,
  })
  try {
    await patchBinderCard(rowId, { quantity })
  } catch (reason: unknown) {
    snapshot = previous
    emit()
    throw reason
  }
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
}) {
  await whenReady()
  const binder = await ensureActiveBinder()
  const variant = input.variant.trim() || 'normal'
  const gradingCompany = input.gradingCompany ?? null
  const grade = gradingCompany ? input.grade?.trim() || null : null
  const existing = findSameCopy(snapshot.cards, binder.id, { ...input, variant, gradingCompany, grade })
  if (existing) {
    await changeCardQuantity(existing.id, existing.quantity + (input.quantity ?? 1))
    return binder
  }
  await addBinderCard({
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
  })
  await reloadCards()
  return binder
}

export async function addDefaultCopy(cardId: string, language: CardLanguage = 'ES-LATAM', variant = 'normal') {
  return addToActiveBinder({
    cardId,
    language,
    condition: 'NM',
    variant,
  })
}

export async function saveBinderCard(
  rowId: string,
  patch: {
    language: CardLanguage
    condition: CardCondition
    variant: string
    quantity: number
    pricePaidMxn: number | null
    gradingCompany: GradingCompany | null
    grade: string | null
    certNumber: string | null
    gradedValueMxn: number | null
  },
) {
  if (patch.quantity < 1) {
    await changeCardQuantity(rowId, 0)
    return
  }
  const previous = snapshot
  commit({
    cards: snapshot.cards.map((card) =>
      card.id === rowId
        ? {
            ...card,
            language: patch.language,
            condition: patch.condition,
            variant: patch.variant.trim() || 'normal',
            quantity: patch.quantity,
            price_paid_mxn: patch.pricePaidMxn,
            grading_company: patch.gradingCompany,
            grade: patch.gradingCompany ? patch.grade : null,
            cert_number: patch.certNumber,
            graded_value_mxn: patch.gradedValueMxn,
          }
        : card,
    ),
    error: null,
  })
  try {
    await patchBinderCard(rowId, {
      language: patch.language,
      condition: patch.condition,
      variant: patch.variant.trim() || 'normal',
      quantity: patch.quantity,
      price_paid_mxn: patch.pricePaidMxn,
      grading_company: patch.gradingCompany,
      grade: patch.gradingCompany ? patch.grade : null,
      cert_number: patch.certNumber,
      graded_value_mxn: patch.gradedValueMxn,
    })
  } catch (reason: unknown) {
    snapshot = previous
    emit()
    throw reason
  }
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
  commit({ binders, activeId: next, cards: [], cardsReady: !next, error: null })
  if (next) await loadCards(next, loadToken)
}
