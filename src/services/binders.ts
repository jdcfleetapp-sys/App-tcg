import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { friendlyAuthError } from '../lib/authErrors'
import { isGradingCompany, type GradingCompany } from '../lib/grading'
import { publicUrl } from '../lib/publicUrl'
import { readAllRows } from '../lib/readAllRows'
import { supabase } from '../lib/supabase'

export const FREE_BINDER_LIMIT = 5
export const BINDER_CARD_BATCH = 120

export type BinderRow = {
  id: string
  name: string
  share_slug: string
  is_public: boolean
  created_at: string
}

export type BinderCardRow = {
  id: string
  binder_id: string
  card_id: string
  language: CardLanguage | null
  condition: CardCondition | null
  variant: string
  quantity: number
  price_paid_mxn: number | null
  grading_company: GradingCompany | null
  grade: string | null
  cert_number: string | null
  graded_value_mxn: number | null
  /** Privadas: nunca salen en una carpeta compartida. */
  notes?: string | null
}

export type NewBinderCard = {
  /** Id elegido por el navegador, para poder reintentar sin duplicar. */
  id?: string
  binderId: string
  cardId: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  pricePaidMxn: number | null
  gradingCompany?: GradingCompany | null
  grade?: string | null
  certNumber?: string | null
  gradedValueMxn?: number | null
}

export type CachePrice = {
  card_id: string
  name_en: string
  name_es: string | null
  set_name: string | null
  local_id: string | null
  rarity: string | null
  image_url: string | null
  tcg_usd: number | null
  cm_eur: number | null
  variants_pricing: unknown
  updated_at: string | null
}

const SLUG_ALPHABET = 'abcdefghijkmnopqrstuvwxyz23456789'

function makeShareSlug(): string {
  const bytes = new Uint8Array(10)
  crypto.getRandomValues(bytes)
  let slug = ''
  for (const byte of bytes) slug += SLUG_ALPHABET[byte % SLUG_ALPHABET.length]
  return slug
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : null
  }
  return null
}

function mapBinder(row: Record<string, unknown>): BinderRow {
  return {
    id: String(row.id),
    name: String(row.name),
    share_slug: String(row.share_slug),
    is_public: Boolean(row.is_public),
    created_at: String(row.created_at),
  }
}

export function mapCard(row: Record<string, unknown>): BinderCardRow {
  const language = row.language === 'ES-LATAM' || row.language === 'EN' || row.language === 'JP' ? row.language : null
  const condition =
    row.condition === 'NM' ||
    row.condition === 'LP' ||
    row.condition === 'MP' ||
    row.condition === 'HP' ||
    row.condition === 'DMG'
      ? row.condition
      : null
  return {
    id: String(row.id),
    binder_id: String(row.binder_id),
    card_id: String(row.card_id),
    language,
    condition,
    variant: typeof row.variant === 'string' && row.variant.trim() ? row.variant : 'normal',
    quantity: Math.max(1, Math.trunc(asNumber(row.quantity) ?? 1)),
    price_paid_mxn: asNumber(row.price_paid_mxn),
    grading_company: isGradingCompany(row.grading_company) ? row.grading_company : null,
    grade: typeof row.grade === 'string' && row.grade.trim() ? row.grade.trim() : null,
    cert_number: typeof row.cert_number === 'string' && row.cert_number.trim() ? row.cert_number.trim() : null,
    graded_value_mxn: asNumber(row.graded_value_mxn),
    notes: typeof row.notes === 'string' && row.notes.trim() ? row.notes : null,
  }
}

const BINDER_CARD_SELECT =
  'id,binder_id,card_id,language,condition,variant,quantity,price_paid_mxn,grading_company,grade,cert_number,graded_value_mxn,notes'

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '42501') return new Error('No tienes permiso para hacer eso.')
  if (error.code === '23503') {
    return new Error('Tu perfil todavía no está listo. Cierra sesión y vuelve a entrar con Google.')
  }
  if (error.code === '23514' && /carpetas/i.test(error.message)) {
    return new Error(`Puedes tener hasta ${FREE_BINDER_LIMIT} carpetas en la cuenta gratuita.`)
  }
  return new Error(error.message)
}

export function binderShareUrl(slug: string): string {
  return publicUrl(`/c/${slug}`)
}

export async function listMyBinders(): Promise<BinderRow[]> {
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) throw new Error(friendlyAuthError(userError))
  const userId = userData.user?.id
  if (!userId) throw new Error('No pude comprobar tu sesión. Vuelve a entrar.')

  const { data, error } = await supabase
    .from('binders')
    .select('id,name,share_slug,is_public,created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapBinder(row as Record<string, unknown>))
}

export async function createBinder(name: string, isPublic = false): Promise<BinderRow> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Escribe un nombre para la carpeta.')
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) throw new Error(friendlyAuthError(userError))
  const userId = userData.user?.id
  if (!userId) throw new Error('Inicia sesión con Google para crear carpetas.')

  let lastError: { message: string; code?: string } | null = null
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, error } = await supabase
      .from('binders')
      .insert({
        user_id: userId,
        name: trimmed.slice(0, 80),
        share_slug: makeShareSlug(),
        is_public: isPublic,
      })
      .select('id,name,share_slug,is_public,created_at')
      .single()
    if (!error && data) return mapBinder(data as Record<string, unknown>)
    lastError = error
    if (error?.code !== '23505') throw failure(error ?? { message: 'No pude crear la carpeta.' })
  }
  throw lastError ? failure(lastError) : new Error('No pude crear un link único. Intenta otra vez.')
}

export async function renameBinder(id: string, name: string): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Escribe un nombre para la carpeta.')
  const { error } = await supabase.from('binders').update({ name: trimmed.slice(0, 80) }).eq('id', id)
  if (error) throw failure(error)
}

export async function deleteBinder(id: string): Promise<void> {
  const { error } = await supabase.from('binders').delete().eq('id', id)
  if (error) throw failure(error)
}

export async function setBinderVisibility(id: string, isPublic: boolean): Promise<void> {
  const { error } = await supabase.from('binders').update({ is_public: isPublic }).eq('id', id)
  if (error) throw failure(error)
}

export type PublicBinderData = {
  name: string
  share_slug: string
  /** Nombre visible del dueño, si guardó uno. */
  ownerName: string | null
  cards: BinderCardRow[]
}

/**
 * Carpeta compartida por su enlace; null si es privada o no existe. La base nunca manda lo que se pagó,
 * el certificado, el valor gradeado ni las notas, así que esos campos quedan en null.
 */
export async function getPublicBinder(slug: string): Promise<PublicBinderData | null> {
  const { data, error } = await supabase.rpc('get_public_binder', { p_share_slug: slug })
  if (error) throw failure(error)
  if (!data) return null
  const row = data as { name?: unknown; share_slug?: unknown; owner_name?: unknown; cards?: unknown }
  const cards = Array.isArray(row.cards) ? (row.cards as Record<string, unknown>[]) : []
  return {
    name: String(row.name ?? ''),
    share_slug: String(row.share_slug ?? slug),
    ownerName: typeof row.owner_name === 'string' && row.owner_name ? row.owner_name : null,
    // Aunque la base llegara a mandarlos, estos datos nunca salen de aquí hacia una vista pública.
    cards: cards.map((card) => ({
      ...mapCard({ ...card, binder_id: '' }),
      price_paid_mxn: null,
      cert_number: null,
      graded_value_mxn: null,
      notes: null,
    })),
  }
}

export async function listBinderCards(binderId: string): Promise<BinderCardRow[]> {
  return readBinderCards([binderId])
}

export async function listBinderCardsForBinders(binderIds: string[]): Promise<BinderCardRow[]> {
  const unique = [...new Set(binderIds.filter(Boolean))]
  const rows: BinderCardRow[] = []
  for (let start = 0; start < unique.length; start += 20) {
    rows.push(...(await readBinderCards(unique.slice(start, start + 20))))
  }
  return rows
}

async function readBinderCards(binderIds: string[]): Promise<BinderCardRow[]> {
  const rows = await readAllRows((from, to) =>
    supabase
      .from('binder_cards')
      .select(BINDER_CARD_SELECT)
      .in('binder_id', binderIds)
      .order('created_at', { ascending: true })
      // Las cartas agregadas juntas comparten fecha: el id las mantiene en el mismo orden entre páginas.
      .order('id', { ascending: true })
      .range(from, to),
  ).catch((error: { message: string; code?: string }) => {
    throw failure(error)
  })
  return rows.map(mapCard)
}

export async function addBinderCard(input: NewBinderCard): Promise<BinderCardRow> {
  const { data, error } = await supabase
    .from('binder_cards')
    .insert({
      ...(input.id ? { id: input.id } : {}),
      binder_id: input.binderId,
      card_id: input.cardId,
      language: input.language,
      condition: input.condition,
      variant: input.variant.trim() || 'normal',
      quantity: input.quantity,
      price_paid_mxn: input.pricePaidMxn,
      grading_company: input.gradingCompany ?? null,
      grade: input.gradingCompany ? input.grade?.trim() || null : null,
      cert_number: input.certNumber?.trim() || null,
      graded_value_mxn: input.gradedValueMxn ?? null,
    })
    .select(BINDER_CARD_SELECT)
    .single()
  if (!error && data) return mapCard(data as Record<string, unknown>)
  // El intento anterior sí llegó aunque no se supo la respuesta: esa fila ya es esta carta.
  const saved = input.id && error?.code === '23505' ? await getBinderCard(input.id) : null
  if (saved) return saved
  throw failure(error ?? { message: 'No pude guardar la carta.' })
}

export async function insertBinderCards(
  rows: NewBinderCard[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const total = rows.length
  onProgress?.(0, total)
  for (let start = 0; start < rows.length; start += BINDER_CARD_BATCH) {
    const batch = rows.slice(start, start + BINDER_CARD_BATCH).map((input) => ({
      ...(input.id ? { id: input.id } : {}),
      binder_id: input.binderId,
      card_id: input.cardId,
      language: input.language,
      condition: input.condition,
      variant: input.variant.trim() || 'normal',
      quantity: input.quantity,
      price_paid_mxn: input.pricePaidMxn,
      grading_company: input.gradingCompany ?? null,
      grade: input.gradingCompany ? input.grade?.trim() || null : null,
      cert_number: input.certNumber?.trim() || null,
      graded_value_mxn: input.gradedValueMxn ?? null,
    }))
    // Con id propio, repetir un lote que sí llegó no crea otra fila.
    const { error } = rows.every((input) => input.id)
      ? await supabase.from('binder_cards').upsert(batch, { onConflict: 'id', ignoreDuplicates: true })
      : await supabase.from('binder_cards').insert(batch)
    if (error) throw failure(error)
    onProgress?.(Math.min(total, start + batch.length), total)
  }
}

/** Notas de esas filas. Las que no existen o no son de la persona no vienen. */
export async function listCardNotes(ids: string[]): Promise<Map<string, string | null>> {
  const notes = new Map<string, string | null>()
  for (let start = 0; start < ids.length; start += 60) {
    const { data, error } = await supabase.from('binder_cards').select('id,notes').in('id', ids.slice(start, start + 60))
    if (error) throw failure(error)
    for (const row of data ?? []) notes.set(String(row.id), typeof row.notes === 'string' ? row.notes : null)
  }
  return notes
}

export async function removeBinderCard(id: string): Promise<void> {
  const { error } = await supabase.from('binder_cards').delete().eq('id', id)
  if (error) throw failure(error)
}

async function getBinderCard(id: string): Promise<BinderCardRow | null> {
  const { data, error } = await supabase
    .from('binder_cards')
    .select(BINDER_CARD_SELECT)
    .eq('id', id)
    .maybeSingle()
  if (error) throw failure(error)
  if (!data) return null
  return mapCard(data as Record<string, unknown>)
}

export async function loadPriceCache(cardIds: string[]): Promise<Map<string, CachePrice>> {
  const unique = [...new Set(cardIds.filter(Boolean))]
  const map = new Map<string, CachePrice>()
  if (unique.length === 0) return map
  for (let start = 0; start < unique.length; start += 60) {
    const slice = unique.slice(start, start + 60)
    const { data, error } = await supabase
      .from('card_prices_cache')
      .select('card_id,name_en,name_es,set_name,local_id,rarity,image_url,tcg_usd,cm_eur,variants_pricing,updated_at')
      .in('card_id', slice)
    if (error) throw failure(error)
    for (const row of data ?? []) {
      const item = row as Record<string, unknown>
      const cardId = String(item.card_id)
      map.set(cardId, {
        card_id: cardId,
        name_en: String(item.name_en ?? cardId),
        name_es: typeof item.name_es === 'string' ? item.name_es : null,
        set_name: typeof item.set_name === 'string' ? item.set_name : null,
        local_id: typeof item.local_id === 'string' ? item.local_id : null,
        rarity: typeof item.rarity === 'string' ? item.rarity : null,
        image_url: typeof item.image_url === 'string' ? item.image_url : null,
        tcg_usd: asNumber(item.tcg_usd),
        cm_eur: asNumber(item.cm_eur),
        variants_pricing: item.variants_pricing ?? null,
        updated_at: typeof item.updated_at === 'string' ? item.updated_at : null,
      })
    }
  }
  return map
}
