import { supabase } from '../lib/supabase'
import { announcementFrom, personalFrom, type Announcement, type PersonalNotice } from '../features/notifications/feed'

export const ANNOUNCEMENT_KINDS = ['release', 'announcement', 'maintenance'] as const
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number]

/** Se emite al publicar o desactivar un anuncio, para que la campana se actualice sin recargar. */
export const NOTICES_CHANGED = 'kardexia-notices-changed'

const LIMIT = 30
const ANNOUNCEMENT_COLUMNS = 'id,title,body,kind,action_url,is_active,created_at,expires_at'

export type NoticeData = { announcements: Announcement[]; readIds: Set<string>; personal: PersonalNotice[] }

export async function loadNotices(userId: string): Promise<NoticeData> {
  const [announcements, personal] = await Promise.all([
    // El filtro se repite aquí porque la base deja a los administradores ver también los desactivados.
    supabase
      .from('announcements')
      .select(ANNOUNCEMENT_COLUMNS)
      .eq('is_active', true)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order('created_at', { ascending: false })
      .limit(LIMIT),
    supabase
      .from('user_notifications')
      .select('id,title,body,kind,action_url,read_at,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(LIMIT),
  ])
  if (announcements.error || personal.error) throw new Error('No pude cargar tus avisos.')
  const rows = (announcements.data ?? []).map((row) => announcementFrom(row as Record<string, unknown>))
  const readIds = new Set<string>()
  if (rows.length > 0) {
    const { data, error } = await supabase
      .from('announcement_reads')
      .select('announcement_id')
      .eq('user_id', userId)
      .in('announcement_id', rows.map((row) => row.id))
    if (error) throw new Error('No pude cargar tus avisos.')
    for (const row of data ?? []) readIds.add(String(row.announcement_id))
  }
  return {
    announcements: rows,
    readIds,
    personal: (personal.data ?? []).map((row) => personalFrom(row as Record<string, unknown>)),
  }
}

/** `personal: 'all'` marca también los que no caben en la lista. */
export async function markNoticesRead(userId: string, announcementIds: string[], personal: string[] | 'all'): Promise<void> {
  const jobs: PromiseLike<{ error: unknown }>[] = []
  if (announcementIds.length > 0) {
    jobs.push(
      supabase
        .from('announcement_reads')
        .upsert(
          announcementIds.map((id) => ({ user_id: userId, announcement_id: id })),
          { onConflict: 'user_id,announcement_id', ignoreDuplicates: true },
        ),
    )
  }
  if (personal === 'all' || personal.length > 0) {
    const update = supabase
      .from('user_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null)
    jobs.push(personal === 'all' ? update : update.in('id', personal))
  }
  const results = await Promise.all(jobs)
  if (results.some((result) => result.error)) throw new Error('No pude marcar los avisos como leídos.')
}

/** Todos, también desactivados y vencidos. Solo devuelve algo distinto a un administrador. */
export async function listAnnouncements(): Promise<Announcement[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select(ANNOUNCEMENT_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw new Error('No pude cargar los anuncios.')
  return (data ?? []).map((row) => announcementFrom(row as Record<string, unknown>))
}

export async function publishAnnouncement(input: {
  kind: AnnouncementKind
  title: string
  body: string
  actionUrl: string | null
  expiresAt: string | null
}): Promise<void> {
  const { error } = await supabase.from('announcements').insert({
    kind: input.kind,
    title: input.title,
    body: input.body,
    action_url: input.actionUrl,
    expires_at: input.expiresAt,
  })
  if (error) throw new Error(error.code === '23514' ? 'Revisa los datos: alguno no tiene el formato esperado.' : 'No pude publicar el anuncio.')
  window.dispatchEvent(new Event(NOTICES_CHANGED))
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from('announcements').update({ is_active: active }).eq('id', id)
  if (error) throw new Error('No pude cambiar el anuncio.')
  window.dispatchEvent(new Event(NOTICES_CHANGED))
}
