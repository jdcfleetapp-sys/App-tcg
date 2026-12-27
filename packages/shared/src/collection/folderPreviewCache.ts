import type { BinderCardRow } from './binders.ts'

export type FolderPreview = {
  cards: BinderCardRow[]
  quantity: number
  value: number
  ready: boolean
  thumbs: { cardId: string; name: string; imageUrl: string | null; number: string; language?: string | null }[]
}

type CacheEntry = {
  key: string
  previews: Map<string, FolderPreview>
}

let memory: CacheEntry | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

export function folderPreviewKey(binderIds: string[]): string {
  return binderIds.join('|')
}

export function subscribeFolderPreviews(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function readFolderPreviews(key: string): Map<string, FolderPreview> | null {
  if (!memory || memory.key !== key) return null
  return memory.previews
}

export function peekFolderPreviews(): CacheEntry | null {
  return memory
}

export function writeFolderPreviews(key: string, previews: Map<string, FolderPreview>) {
  memory = { key, previews }
  notify()
}

export function patchFolderPreview(binderId: string, patch: Partial<FolderPreview>) {
  if (!memory) return
  const current = memory.previews.get(binderId)
  if (!current) return
  const next = new Map(memory.previews)
  next.set(binderId, { ...current, ...patch })
  memory = { ...memory, previews: next }
  notify()
}

/** El detalle acaba de recalcular el total: la lista usa la misma cifra. */
export function upsertFolderPreview(key: string, binderId: string, preview: FolderPreview) {
  const previews = memory && memory.key === key ? new Map(memory.previews) : new Map<string, FolderPreview>()
  previews.set(binderId, preview)
  memory = { key, previews }
  notify()
}

export function clearFolderPreviews() {
  memory = null
  notify()
}
