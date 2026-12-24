import { internalPath } from '../../lib/internalPath'
import { announcementImageUrl } from '../../lib/trustedAvatar'

export type Announcement = {
  id: string
  title: string
  body: string
  kind: string
  summary: string | null
  imageUrl: string | null
  ctaLabel: string | null
  actionUrl: string | null
  isActive: boolean
  createdAt: string
  expiresAt: string | null
}

export type PersonalNotice = {
  id: string
  title: string
  body: string
  kind: string
  actionUrl: string | null
  read: boolean
  createdAt: string
}

export type FeedItem = {
  id: string
  source: 'announcement' | 'personal'
  kind: string
  title: string
  body: string
  summary: string | null
  imageUrl: string | null
  ctaLabel: string | null
  actionUrl: string | null
  createdAt: string
  read: boolean
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function announcementFrom(row: Record<string, unknown>): Announcement {
  return {
    id: text(row.id),
    title: text(row.title),
    body: text(row.body),
    kind: text(row.kind),
    summary: text(row.summary) || null,
    imageUrl: announcementImageUrl(row.image_url),
    ctaLabel: text(row.cta_label) || null,
    actionUrl: internalPath(row.action_url),
    isActive: row.is_active === true,
    createdAt: text(row.created_at),
    expiresAt: text(row.expires_at) || null,
  }
}

export function personalFrom(row: Record<string, unknown>): PersonalNotice {
  return {
    id: text(row.id),
    title: text(row.title),
    body: text(row.body),
    kind: text(row.kind),
    actionUrl: internalPath(row.action_url),
    read: Boolean(row.read_at),
    createdAt: text(row.created_at),
  }
}

/**
 * Novedades y avisos personales en una sola lista, del más reciente al más antiguo. Los anuncios anteriores a la
 * cuenta salen como leídos: quien acaba de registrarse no debe encontrar pendientes de meses atrás.
 */
export function buildFeed(
  data: { announcements: Announcement[]; readIds: ReadonlySet<string>; personal: PersonalNotice[] },
  accountCreatedAt: string | null | undefined,
): FeedItem[] {
  const joined = Date.parse(accountCreatedAt ?? '')
  const items: FeedItem[] = [
    ...data.announcements.map((row) => ({
      id: row.id,
      source: 'announcement' as const,
      kind: row.kind,
      title: row.title,
      body: row.body,
      summary: row.summary,
      imageUrl: row.imageUrl,
      ctaLabel: row.ctaLabel,
      actionUrl: row.actionUrl,
      createdAt: row.createdAt,
      read: data.readIds.has(row.id) || Date.parse(row.createdAt) < joined,
    })),
    ...data.personal.map((row) => ({ ...row, summary: null, imageUrl: null, ctaLabel: null, source: 'personal' as const })),
  ]
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
}

export function unreadCount(items: FeedItem[]): number {
  return items.filter((item) => !item.read).length
}

/** Texto del globo: `null` si no hay nada pendiente. */
export function badgeLabel(unread: number): string | null {
  if (unread <= 0) return null
  return unread > 9 ? '9+' : String(unread)
}

/** `item` marca solo ese; sin él, todos. */
export function withRead(items: FeedItem[], item?: FeedItem): FeedItem[] {
  return items.map((row) =>
    !row.read && (!item || (row.id === item.id && row.source === item.source)) ? { ...row, read: true } : row,
  )
}
