import AsyncStorage from '@react-native-async-storage/async-storage'
import type { CatalogIdentity } from '@kardexia/shared/collection/binderCatalog'
import type { BinderQuoteState } from '@kardexia/shared/collection/binderPricing'
import type { BinderCardRow, BinderRow, CachePrice } from '@kardexia/shared/collection/binders'
import { folderPreviewKey, peekFolderPreviews, writeFolderPreviews, type FolderPreview } from '@kardexia/shared/collection/folderPreviewCache'
import type { CardVariantPrice } from '@kardexia/shared/pricing/cardVariants'
import type { FxRates } from '@kardexia/shared/pricing/fx'
import type { MarketListing } from '@kardexia/shared'
import type { SellerStoreTotals } from '@kardexia/shared/market/sellerStats'
import type { MyProfile } from '../market/api'
import type { StoreContact } from '../market/storeContact'

const PREFIX = 'kx:user-snapshot:'

export type StoredQuotes = {
  cache: CachePrice[]
  identities: [string, CatalogIdentity][]
  variants: [string, CardVariantPrice[]][]
  fx: FxRates
}

export type StoreSnapshot = {
  listings: MarketListing[]
  totals: SellerStoreTotals
  canPublish: boolean
  contact?: StoreContact | null
}

export type ProfileSnapshot = {
  admin: boolean
  pro: boolean
  profile: MyProfile | null
}

export type UserSnapshot = {
  userId: string
  at: number
  binders: BinderRow[]
  activeId: string | null
  cardsByBinder: Record<string, BinderCardRow[]>
  previewKey: string
  previews: Record<string, FolderPreview>
  quotes: StoredQuotes | null
  profile: ProfileSnapshot | null
  store: StoreSnapshot | null
}

export function snapshotStorageKey(userId: string): string {
  return PREFIX + userId
}

export function serializeQuotes(state: BinderQuoteState): StoredQuotes {
  return {
    cache: [...state.cache.values()],
    identities: [...state.identities.entries()],
    variants: [...state.variants.entries()],
    fx: state.fx,
  }
}

export function restoreQuotes(stored: StoredQuotes): BinderQuoteState {
  return {
    cache: new Map(stored.cache.map((row) => [row.card_id, row])),
    identities: new Map(stored.identities),
    variants: new Map(stored.variants),
    fx: stored.fx,
  }
}

export function serializePreviews(previews: Map<string, FolderPreview>): Record<string, FolderPreview> {
  return Object.fromEntries(previews.entries())
}

export function restorePreviews(stored: Record<string, FolderPreview> | undefined): Map<string, FolderPreview> {
  return new Map(Object.entries(stored ?? {}))
}

export async function readUserSnapshot(userId: string): Promise<UserSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(snapshotStorageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as UserSnapshot
    if (!parsed || parsed.userId !== userId) return null
    return parsed
  } catch {
    return null
  }
}

export async function writeUserSnapshot(userId: string, patch: Partial<UserSnapshot>): Promise<void> {
  const current = (await readUserSnapshot(userId)) ?? emptySnapshot(userId)
  const next: UserSnapshot = { ...current, ...patch, userId, at: Date.now() }
  try {
    await AsyncStorage.setItem(snapshotStorageKey(userId), JSON.stringify(next))
  } catch {
    // Sin disco la app sigue con la memoria.
  }
}

export async function clearUserSnapshot(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(snapshotStorageKey(userId))
  } catch {
    // Cerrar sesión no depende del disco.
  }
}

export function emptySnapshot(userId: string): UserSnapshot {
  return {
    userId,
    at: 0,
    binders: [],
    activeId: null,
    cardsByBinder: {},
    previewKey: '',
    previews: {},
    quotes: null,
    profile: null,
    store: null,
  }
}

export function persistFolderMemory(userId: string, binders: BinderRow[], cardsByBinder: Record<string, BinderCardRow[]>, activeId: string | null) {
  const memory = peekFolderPreviews()
  const previewKey = folderPreviewKey(binders.map((binder) => binder.id))
  void writeUserSnapshot(userId, {
    binders,
    activeId,
    cardsByBinder,
    previewKey: memory?.key ?? previewKey,
    previews: memory ? serializePreviews(memory.previews) : {},
  })
}

export function applyStoredPreviews(snapshot: UserSnapshot) {
  if (!snapshot.previewKey || Object.keys(snapshot.previews).length === 0) return
  writeFolderPreviews(snapshot.previewKey, restorePreviews(snapshot.previews))
}
