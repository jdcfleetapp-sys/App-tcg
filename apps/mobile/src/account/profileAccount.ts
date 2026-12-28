import { friendlyError } from '@kardexia/shared/text/friendlyError'
import type { MarketListing } from '@kardexia/shared'
import { loadProAccess } from '@kardexia/shared/account/proAccess'
import { sellerStoreTotals, type SellerStoreTotals } from '@kardexia/shared/market/sellerStats'
import { useSyncExternalStore } from 'react'
import { canPublishListings, getMyProfile, getSellerStatsSummary, getStoreContact, isAdminAccount, listMyListings, type MyProfile } from '../market/api'
import type { StoreContact } from '../market/storeContact'
import { readUserSnapshot, writeUserSnapshot, type StoreSnapshot } from '../collection/userSnapshot'

export type ProfileAccount = {
  userId: string | null
  roleReady: boolean
  /** No se pudo leer el acceso y tampoco hay uno guardado. */
  roleFailed: boolean
  admin: boolean
  pro: boolean
  profile: MyProfile | null
  storeReady: boolean
  listings: MarketListing[]
  totals: SellerStoreTotals
  canPublish: boolean
  /** WhatsApp y enlace de la tienda; `null` mientras no se conocen. */
  contact: StoreContact | null
  /** No se pudo leer el contacto y tampoco hay uno guardado. */
  contactFailed: boolean
  storeError: string | null
}

const EMPTY_TOTALS: SellerStoreTotals = { views: 0, whatsappClicks: 0, linkClicks: 0, active: 0 }

const EMPTY: ProfileAccount = {
  userId: null,
  roleReady: false,
  roleFailed: false,
  admin: false,
  pro: false,
  profile: null,
  storeReady: false,
  listings: [],
  totals: EMPTY_TOTALS,
  canPublish: false,
  contact: null,
  contactFailed: false,
  storeError: null,
}

let state: ProfileAccount = EMPTY
const listeners = new Set<() => void>()
let token = 0
let storeToken = 0

function commit(patch: Partial<ProfileAccount>) {
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}

export function useProfileAccount(): ProfileAccount {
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

export function profileAccount(): ProfileAccount {
  return state
}

export function clearProfileAccount() {
  token += 1
  storeToken += 1
  state = EMPTY
  for (const listener of listeners) listener()
}

export function patchProfileAccount(profile: MyProfile) {
  commit({ profile })
  if (state.userId) void persist(state.userId)
}

export function hydrateProfileAccount(userId: string, snapshot: { admin: boolean; pro: boolean; profile: MyProfile | null } | null, store: StoreSnapshot | null) {
  commit({
    userId,
    roleReady: snapshot != null,
    roleFailed: false,
    admin: snapshot?.admin ?? false,
    pro: snapshot?.pro ?? false,
    profile: snapshot?.profile ?? null,
    storeReady: store != null,
    listings: store?.listings ?? [],
    totals: store?.totals ?? EMPTY_TOTALS,
    canPublish: store?.canPublish ?? false,
    contact: store?.contact ?? null,
    contactFailed: false,
    storeError: null,
  })
}

async function persist(userId: string) {
  if (state.userId !== userId) return
  await writeUserSnapshot(userId, {
    profile: state.roleReady ? { admin: state.admin, pro: state.pro, profile: state.profile } : null,
    store: state.storeReady
      ? { listings: state.listings, totals: state.totals, canPublish: state.canPublish, contact: state.contact }
      : null,
  })
}

export async function refreshProfileAccount(userId: string): Promise<void> {
  const mine = ++token
  if (state.userId !== userId) {
    const snapshot = await readUserSnapshot(userId)
    if (mine !== token) return
    hydrateProfileAccount(userId, snapshot?.profile ?? null, snapshot?.store ?? null)
  }

  const [profile, admin, pro] = await Promise.all([
    getMyProfile(userId).catch(() => state.profile),
    isAdminAccount().catch(() => null),
    loadProAccess().catch(() => null),
  ])
  if (mine !== token) return
  // Sin red no se sabe el plan: se conserva el último conocido y nunca se muestra «Gratis» por un fallo.
  const known = admin != null && pro != null
  commit({
    userId,
    roleReady: state.roleReady || known,
    roleFailed: !state.roleReady && !known,
    admin: admin ?? state.admin,
    pro: pro ?? state.pro,
    profile: profile ?? null,
  })
  await persist(userId)
}

export async function refreshStoreAccount(userId: string): Promise<void> {
  const mine = ++storeToken
  try {
    const [listings, stats, canPublish, contact] = await Promise.all([
      listMyListings(userId),
      getSellerStatsSummary().catch(() => ({})),
      canPublishListings(),
      getStoreContact(userId).catch(() => null),
    ])
    if (mine !== storeToken || (state.userId && state.userId !== userId)) return
    commit({
      userId,
      storeReady: true,
      listings,
      totals: sellerStoreTotals(stats, listings),
      canPublish,
      contact: contact ?? state.contact,
      contactFailed: contact == null && state.contact == null,
      storeError: null,
    })
    await persist(userId)
  } catch (reason) {
    if (mine !== storeToken) return
    commit({
      storeReady: state.storeReady,
      storeError: friendlyError(reason, 'No pude cargar tu tienda.'),
    })
  }
}
