import { supabase } from '../lib/supabase'
import { announcementFrom, personalFrom, type Announcement, type PersonalNotice } from '../features/notifications/feed'

export const ANNOUNCEMENT_KINDS = ['release', 'announcement', 'maintenance'] as const
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number]

/** Se emite al publicar, desactivar o leer avisos, para que la campana y `/novedades` coincidan sin recargar. */
export const NOTICES_CHANGED = 'kardexia-notices-changed'

const LIMIT = 30
const NEWS_LIMIT = 100
const COVERS = 'announcement-images'
const ANNOUNCEMENT_COLUMNS = 'id,title,body,summary,image_url,cta_label,kind,action_url,is_active,created_at,expires_at'

export type NoticeData = { announcements: Announcement[]; readIds: Set<string>; personal: PersonalNotice[] }

/** Anuncios vigentes y cuáles ya leyó la persona. */
export async function loadNews(userId: string, limit = NEWS_LIMIT): Promise<Omit<NoticeData, 'personal'>> {
  // El filtro se repite aquí porque la base deja a los administradores ver también los desactivados.
  const { data, error } = await supabase
    .from('announcements')
    .select(ANNOUNCEMENT_COLUMNS)
    .eq('is_active', true)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error('No pude cargar las novedades.')
  const announcements = (data ?? []).map((row) => announcementFrom(row as Record<string, unknown>))
  const readIds = new Set<string>()
  if (announcements.length > 0) {
    const reads = await supabase
      .from('announcement_reads')
      .select('announcement_id')
      .eq('user_id', userId)
      .in('announcement_id', announcements.map((row) => row.id))
    if (reads.error) throw new Error('No pude cargar las novedades.')
    for (const row of reads.data ?? []) readIds.add(String(row.announcement_id))
  }
  return { announcements, readIds }
}

export async function loadNotices(userId: string): Promise<NoticeData> {
  const [news, personal] = await Promise.all([
    loadNews(userId, LIMIT),
    supabase
      .from('user_notifications')
      .select('id,title,body,kind,action_url,read_at,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(LIMIT),
  ])
  if (personal.error) throw new Error('No pude cargar tus avisos.')
  return {
    ...news,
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
  window.dispatchEvent(new Event(NOTICES_CHANGED))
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
  summary: string | null
  /** Ya comprimida; se sube aquí para no dejar archivos sueltos si no se publica. */
  cover: Blob | null
  actionUrl: string | null
  ctaLabel: string | null
  expiresAt: string | null
}): Promise<void> {
  const bucket = supabase.storage.from(COVERS)
  const path = input.cover ? `${crypto.randomUUID()}.webp` : null
  if (input.cover && path) {
    const upload = await bucket.upload(path, input.cover, { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
    if (upload.error) throw new Error('No pude subir la portada. Intenta otra vez.')
  }
  const { error } = await supabase.from('announcements').insert({
    kind: input.kind,
    title: input.title,
    body: input.body,
    summary: input.summary,
    image_url: path ? bucket.getPublicUrl(path).data.publicUrl : null,
    cta_label: input.ctaLabel,
    action_url: input.actionUrl,
    expires_at: input.expiresAt,
  })
  if (error) {
    if (path) await bucket.remove([path])
    throw new Error(error.code === '23514' ? 'Revisa los datos: alguno no tiene el formato esperado.' : 'No pude publicar el anuncio.')
  }
  window.dispatchEvent(new Event(NOTICES_CHANGED))
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from('announcements').update({ is_active: active }).eq('id', id)
  if (error) throw new Error('No pude cambiar el anuncio.')
  window.dispatchEvent(new Event(NOTICES_CHANGED))
}
