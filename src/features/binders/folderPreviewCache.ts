import type { BinderCardRow } from '../../services/binders'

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

export function folderPreviewKey(binderIds: string[]): string {
  return binderIds.join('|')
}

export function readFolderPreviews(key: string): Map<string, FolderPreview> | null {
  if (!memory || memory.key !== key) return null
  return memory.previews
}

export function writeFolderPreviews(key: string, previews: Map<string, FolderPreview>) {
  memory = { key, previews }
}

export function patchFolderPreview(binderId: string, patch: Partial<FolderPreview>) {
  if (!memory) return
  const current = memory.previews.get(binderId)
  if (!current) return
  const next = new Map(memory.previews)
  next.set(binderId, { ...current, ...patch })
  memory = { ...memory, previews: next }
}

export function clearFolderPreviews() {
  memory = null
}
