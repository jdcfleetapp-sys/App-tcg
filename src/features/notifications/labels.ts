import type { FeedItem } from './feed'

export const KIND_LABEL: Record<string, string> = {
  release: 'Versión',
  announcement: 'Novedad',
  maintenance: 'Mantenimiento',
}

export function itemLabel(item: Pick<FeedItem, 'source' | 'kind'>): string {
  return item.source === 'personal' ? 'Para ti' : (KIND_LABEL[item.kind] ?? 'Novedad')
}

export function postDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}
