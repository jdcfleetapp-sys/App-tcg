import { loadBinderQuoteState } from '@kardexia/shared/collection/binderPricing'
import { listBinderCardsForBinders } from '@kardexia/shared/collection/binders'
import { folderPreviewKey, writeFolderPreviews } from '@kardexia/shared/collection/folderPreviewCache'
import { loadFolderPreviews } from '@kardexia/shared/collection/folderPreviews'
import { refreshProfileAccount, refreshStoreAccount, hydrateProfileAccount } from '../account/profileAccount'
import { bindSnapshotUser, binderState, cardsSnapshot, hydrateBindersFromSnapshot, refreshBinders } from './binderStore'
import { seedQuoteBag, seedQuotesForCards } from './useBinderQuotes'
import { applyStoredPreviews, persistFolderMemory, readUserSnapshot, restoreQuotes, serializeQuotes, writeUserSnapshot } from './userSnapshot'

/** Pinta el último snapshot y, en segundo plano, deja Carpetas y Perfil listos. */
export async function startUserSession(userId: string): Promise<void> {
  bindSnapshotUser(userId)
  const snapshot = await readUserSnapshot(userId)
  if (snapshot) {
    hydrateBindersFromSnapshot(snapshot)
    applyStoredPreviews(snapshot)
    if (snapshot.quotes) {
      const quotes = restoreQuotes(snapshot.quotes)
      seedQuoteBag(quotes)
      for (const cards of Object.values(snapshot.cardsByBinder)) seedQuotesForCards(cards, quotes)
    }
    hydrateProfileAccount(userId, snapshot.profile, snapshot.store)
  }
  void refreshBinders().then(() => prefetchCollection(userId))
  void refreshProfileAccount(userId)
  void refreshStoreAccount(userId)
}

async function prefetchCollection(userId: string) {
  const binders = binderState().binders
  if (binders.length === 0) {
    persistFolderMemory(userId, [], cardsSnapshot(), binderState().activeId)
    return
  }
  try {
    const key = folderPreviewKey(binders.map((binder) => binder.id))
    const previews = await loadFolderPreviews(binders, () => undefined)
    writeFolderPreviews(key, previews)
    const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
    const ids = [...new Set(cards.map((card) => card.card_id))]
    if (ids.length > 0) {
      const quotes = await loadBinderQuoteState(ids)
      seedQuoteBag(quotes)
      for (const binder of binders) {
        seedQuotesForCards(
          cards.filter((card) => card.binder_id === binder.id),
          quotes,
        )
      }
      await writeUserSnapshot(userId, { quotes: serializeQuotes(quotes) })
    }
    persistFolderMemory(userId, binders, cardsSnapshot(), binderState().activeId)
  } catch {
    persistFolderMemory(userId, binders, cardsSnapshot(), binderState().activeId)
  }
}
