import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import type { CardLanguage } from '../../engine/priceEngine'
import { fetchWithTimeout } from '../../lib/fetchWithTimeout'
import { parseStoredVariants, type VariantFlags } from '../../services/cardVariants'
import { supabase } from '../../lib/supabase'
import {
  cardImageSources,
  collectionTarget,
  getSetLogoCandidates,
  quoteForCard,
  type CatalogSet,
  type SetCard,
  type SetQuote,
} from '../../services/sets'

export type ChecklistTemplate = 'checklist' | 'binder'
export type ChecklistMode = 'blank' | 'synced'
export type ChecklistFilter = 'todas' | 'faltantes'

export type ChecklistPdfInput = {
  set: CatalogSet
  title: string
  cards: SetCard[]
  quotes: SetQuote[]
  ownedIds: Set<string>
  language: CardLanguage
  template: ChecklistTemplate
  mode: ChecklistMode
  filter: ChecklistFilter
  onProgress: (done: number, total: number) => void
}

export type ChecklistVariantCard = {
  localId: string
  name: string
  nameEn?: string
  rarity?: string | null
  reverse?: boolean | null
  holo?: boolean | null
  normal?: boolean | null
  variantIds?: string[] | null
}

type PreparedCard = {
  number: string
  name: string
  owned: boolean
  image: string | null
  checks: string[]
}

type VariantMeta = {
  rarity: string | null
  reverse: boolean | null
  holo: boolean | null
  normal: boolean | null
  variantIds: string[]
}

const INK = '#111613'
const MUTED = '#5C6961'
const LINE = '#D5DDD8'
const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 28
const FOOTER_H = 50
const CONCURRENCY = 7
const UNIQUE_RARITY =
  /double rare|ultra rare|illustration|special illustration|hyper|ace spec|shiny|secret|full art|radiant|amazing|promo|rare holo (?:ex|v|vmax|vstar|gx)|holo rare (?:ex|v|vmax|vstar|gx)/i
const UNIQUE_NAME = /\s(?:ex|v|vmax|vstar|gx)$/i
const RARE_HOLO = /rare holo|holo rare|rara holo/i

export async function downloadSetChecklist(input: ChecklistPdfInput): Promise<void> {
  const synced = input.mode === 'synced'
  const cards = input.cards.filter((card) => {
    if (!synced || input.filter !== 'faltantes') return true
    return !input.ownedIds.has(card.id)
  })
  const prepared = await prepareCards(cards, input, collectionTarget(input.set))
  const logo = await loadFirstImage(getSetLogoCandidates(input.set, input.language), false)
  const brand = await loadBrandMark()
  const qr = await QRCode.toDataURL(`https://kardexia.app/expansiones/${encodeURIComponent(input.set.id)}`, {
    margin: 0,
    width: 128,
    color: { dark: INK, light: '#FFFFFF' },
  })

  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' })
  const perPage = input.template === 'binder' ? 9 : 20
  const pages = Math.max(1, Math.ceil(prepared.length / perPage))
  const ownedCount = input.cards.filter((card) => input.ownedIds.has(card.id)).length
  const progress = synced ? `${ownedCount} / ${input.cards.length}` : `${input.cards.length} cartas`
  const date = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date())

  for (let page = 0; page < pages; page += 1) {
    if (page > 0) doc.addPage()
    const top = drawHeader(doc, {
      title: input.title,
      progress,
      date,
      logo,
      brand,
      compact: page > 0,
    })
    const slice = prepared.slice(page * perPage, page * perPage + perPage)
    if (input.template === 'binder') drawBinder(doc, slice, top, synced)
    else drawChecklist(doc, slice, top, synced)
    drawFooter(doc, page + 1, pages, qr)
  }

  const kind = input.template === 'binder' ? 'binder' : 'checklist'
  doc.save(`kardexia-checklist-${input.set.id}-${kind}.pdf`)
}

export function getChecklistVariants(card: ChecklistVariantCard, setOfficialCount: number | null): string[] {
  const reverse = reverseFromMeta(card)
  const hasReverse = reverse ?? !isUniquePrint(card, setOfficialCount)
  if (!hasReverse) return ['Tengo']
  const rareHolo = card.holo === true || RARE_HOLO.test(card.rarity ?? '')
  return [rareHolo ? 'Holo' : 'Normal', 'Reverse']
}

export function sanitizePdfText(text: string): string {
  let out = ''
  for (const char of text.normalize('NFC')) {
    if (char === '♀') {
      out += '(F)'
      continue
    }
    if (char === '♂') {
      out += '(M)'
      continue
    }
    if (char === '“' || char === '”' || char === '„' || char === '«' || char === '»') {
      out += '"'
      continue
    }
    if (char === '‘' || char === '’' || char === '‚') {
      out += "'"
      continue
    }
    if (char === '–' || char === '—' || char === '−') {
      out += '-'
      continue
    }
    if (char === '…') {
      out += '...'
      continue
    }
    const code = char.charCodeAt(0)
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += char
    }
  }
  return out
}

async function prepareCards(cards: SetCard[], input: ChecklistPdfInput, total: number | null): Promise<PreparedCard[]> {
  const prepared: PreparedCard[] = new Array(cards.length)
  const meta = await loadVariantMeta(cards)
  let done = 0
  input.onProgress(0, cards.length)

  for (let start = 0; start < cards.length; start += CONCURRENCY) {
    const batch = cards.slice(start, start + CONCURRENCY)
    await Promise.all(
      batch.map(async (card, offset) => {
        const owned = input.ownedIds.has(card.id)
        const gray = input.mode === 'synced' && !owned
        const image = await loadFirstImage(cardImageSources(card, input.language), gray)
        const quote = quoteForCard(card, input.quotes)
        const info = meta.get(card.id)
        prepared[start + offset] = {
          number: collectorNumber(card, total),
          name: sanitizePdfText(input.language === 'EN' ? card.nameEn || card.name : card.name),
          owned,
          image,
          checks: getChecklistVariants(
            {
              localId: card.localId,
              name: card.name,
              nameEn: card.nameEn,
              rarity: info?.rarity || quote?.rarity || null,
              reverse: info?.reverse ?? null,
              holo: info?.holo ?? null,
              normal: info?.normal ?? null,
              variantIds: info?.variantIds ?? null,
            },
            input.set.cardCountOfficial,
          ),
        }
      }),
    )
    done = Math.min(cards.length, start + batch.length)
    input.onProgress(done, cards.length)
    await pause()
  }

  return prepared
}

async function loadVariantMeta(cards: SetCard[]): Promise<Map<string, VariantMeta>> {
  const meta = new Map<string, VariantMeta>()
  try {
    const { data } = await supabase
      .from('card_prices_cache')
      .select('card_id, rarity, variants_pricing')
      .in(
        'card_id',
        cards.map((card) => card.id),
      )
    for (const row of data ?? []) {
      const stored = parseStoredVariants(row.variants_pricing)
      const variantIds = stored ? [...new Set([...stored.declared, ...stored.variants.map((item) => item.id)])] : []
      meta.set(row.card_id, {
        rarity: typeof row.rarity === 'string' ? row.rarity : null,
        reverse: variantIds.length > 0 ? variantIds.some((id) => /reverse/i.test(id)) : null,
        holo: variantIds.length > 0 ? variantIds.some((id) => /holo/i.test(id) && !/reverse/i.test(id)) : null,
        normal: variantIds.length > 0 ? variantIds.includes('normal') : null,
        variantIds,
      })
    }
  } catch {
    // El PDF sigue con TCGdex o con las reglas de rareza.
  }

  for (let start = 0; start < cards.length; start += CONCURRENCY) {
    const batch = cards.slice(start, start + CONCURRENCY)
    await Promise.all(
      batch.map(async (card) => {
        const remote = await fetchTcgdexVariants(card.id)
        if (!remote) return
        const current = meta.get(card.id)
        meta.set(card.id, {
          rarity: remote.rarity || current?.rarity || null,
          reverse: remote.reverse,
          holo: remote.holo,
          normal: remote.normal,
          variantIds: remote.variantIds,
        })
      }),
    )
    await pause()
  }

  return meta
}

async function fetchTcgdexVariants(cardId: string): Promise<VariantMeta | null> {
  try {
    const response = await fetchWithTimeout(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`)
    if (!response.ok) return null
    const body = (await response.json()) as { rarity?: unknown; variants?: VariantFlags | null }
    const flags = body.variants
    if (!flags || typeof flags !== 'object') return null
    const variantIds: string[] = []
    if (flags.normal) variantIds.push('normal')
    if (flags.holo) variantIds.push('holofoil')
    if (flags.reverse) variantIds.push('reverse-holofoil')
    return {
      rarity: typeof body.rarity === 'string' ? body.rarity : null,
      reverse: flags.reverse === true,
      holo: flags.holo === true,
      normal: flags.normal === true,
      variantIds,
    }
  } catch {
    return null
  }
}

async function loadBrandMark(): Promise<string | null> {
  try {
    const bitmap = await loadBitmap('/brand/kardexia-icon.png')
    if (!bitmap) return null
    const size = 96
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const radius = 18
    ctx.beginPath()
    ctx.moveTo(radius, 0)
    ctx.arcTo(size, 0, size, size, radius)
    ctx.arcTo(size, size, 0, size, radius)
    ctx.arcTo(0, size, 0, 0, radius)
    ctx.arcTo(0, 0, size, 0, radius)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(bitmap, 0, 0, size, size)
    bitmap.close()
    const pixels = ctx.getImageData(0, 0, size, size)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const lum = pixels.data[i] * 0.3 + pixels.data[i + 1] * 0.59 + pixels.data[i + 2] * 0.11
      if (pixels.data[i + 3] < 16 || lum < 48) {
        pixels.data[i + 3] = 0
        continue
      }
      pixels.data[i] = 17
      pixels.data[i + 1] = 22
      pixels.data[i + 2] = 19
      pixels.data[i + 3] = 255
    }
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

async function loadFirstImage(urls: string[], gray: boolean): Promise<string | null> {
  for (const url of urls) {
    const data = await rasterize(url, gray)
    if (data) return data
  }
  return null
}

async function rasterize(url: string, gray: boolean): Promise<string | null> {
  try {
    const bitmap = await loadBitmap(url)
    if (!bitmap) return null
    const canvas = document.createElement('canvas')
    const maxW = 180
    const scale = Math.min(1, maxW / bitmap.width)
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    if (gray) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
      for (let i = 0; i < pixels.data.length; i += 4) {
        const value = pixels.data[i] * 0.3 + pixels.data[i + 1] * 0.59 + pixels.data[i + 2] * 0.11
        pixels.data[i] = value
        pixels.data[i + 1] = value
        pixels.data[i + 2] = value
      }
      ctx.putImageData(pixels, 0, 0)
    }
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    return null
  }
}

async function loadBitmap(url: string): Promise<ImageBitmap | null> {
  try {
    const response = await fetchWithTimeout(url, { mode: 'cors' })
    if (response.ok) return await createImageBitmap(await response.blob())
  } catch {
    // Algunos CDN no mandan CORS en fetch; se intenta con Image.
  }
  return loadBitmapFromImage(url)
}

function loadBitmapFromImage(url: string): Promise<ImageBitmap | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      createImageBitmap(image).then(resolve).catch(() => resolve(null))
    }
    image.onerror = () => resolve(null)
    image.src = url
  })
}

function drawHeader(
  doc: jsPDF,
  input: { title: string; progress: string; date: string; logo: string | null; brand: string | null; compact: boolean },
): number {
  const y = MARGIN
  const logoW = input.compact ? 54 : 78
  const logoH = input.compact ? 22 : 32
  if (input.logo) {
    try {
      doc.addImage(input.logo, 'JPEG', MARGIN, y, logoW, logoH)
    } catch {
      // El nombre del set alcanza si el logo no entra al PDF.
    }
  }
  const textX = input.logo ? MARGIN + logoW + 10 : MARGIN
  doc.setTextColor(INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(input.compact ? 11 : 14)
  drawText(doc, input.title, textX, y + (input.compact ? 12 : 14))
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(MUTED)
  drawText(doc, `${input.progress}  ·  ${input.date}`, textX, y + (input.compact ? 22 : 28))
  drawBrand(doc, input.brand, y, input.compact)
  const lineY = y + Math.max(logoH, input.compact ? 24 : 32) + 8
  doc.setDrawColor(LINE)
  doc.line(MARGIN, lineY, PAGE_W - MARGIN, lineY)
  return lineY + 12
}

function drawBrand(doc: jsPDF, brand: string | null, y: number, compact: boolean) {
  const mark = compact ? 14 : 18
  const baseline = y + (compact ? 12 : 16)
  doc.setTextColor(INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(compact ? 9 : 11)
  if (brand) {
    try {
      const markY = baseline - mark + 3
      doc.addImage(brand, 'PNG', PAGE_W - MARGIN - mark, markY, mark, mark)
      drawText(doc, 'Kardexia', PAGE_W - MARGIN - mark - 5, baseline, { align: 'right' })
      return
    } catch {
      // Si el isotipo no entra, queda el wordmark.
    }
  }
  drawText(doc, 'Kardexia', PAGE_W - MARGIN, baseline, { align: 'right' })
}

function drawChecklist(doc: jsPDF, cards: PreparedCard[], top: number, synced: boolean) {
  const cols = 4
  const rows = 5
  const gap = 8
  const width = (PAGE_W - MARGIN * 2 - gap * (cols - 1)) / cols
  const height = (PAGE_H - top - FOOTER_H - gap * (rows - 1)) / rows

  cards.forEach((card, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = MARGIN + col * (width + gap)
    const y = top + row * (height + gap)
    drawCardSlot(doc, card, x, y, width, height, synced, true)
  })
}

function drawBinder(doc: jsPDF, cards: PreparedCard[], top: number, synced: boolean) {
  const cols = 3
  const rows = 3
  const gap = 10
  const width = (PAGE_W - MARGIN * 2 - gap * (cols - 1)) / cols
  const height = (PAGE_H - top - FOOTER_H - gap * (rows - 1)) / rows

  cards.forEach((card, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = MARGIN + col * (width + gap)
    const y = top + row * (height + gap)
    drawCardSlot(doc, card, x, y, width, height, synced, false)
  })
}

function drawCardSlot(
  doc: jsPDF,
  card: PreparedCard,
  x: number,
  y: number,
  width: number,
  height: number,
  synced: boolean,
  compact: boolean,
) {
  doc.setDrawColor(LINE)
  doc.setFillColor(255, 255, 255)
  doc.roundedRect(x, y, width, height, 4, 4, 'S')

  const textBlock = compact ? 36 : 28
  const imageH = height - textBlock - 8
  const imageW = Math.min(width - 10, imageH * (2.5 / 3.5))
  const imageX = x + (width - imageW) / 2
  const imageY = y + 4

  if (card.image) {
    try {
      doc.addImage(card.image, 'JPEG', imageX, imageY, imageW, imageH)
    } catch {
      drawPlaceholder(doc, card, imageX, imageY, imageW, imageH)
    }
  } else {
    drawPlaceholder(doc, card, imageX, imageY, imageW, imageH)
  }

  if (synced && card.owned) {
    doc.setFillColor(17, 22, 19)
    doc.circle(x + width - 12, y + 12, 7, 'F')
    doc.setDrawColor(255, 255, 255)
    doc.setLineWidth(1.2)
    doc.line(x + width - 15.5, y + 12, x + width - 13, y + 14.5)
    doc.line(x + width - 13, y + 14.5, x + width - 8.5, y + 9)
    doc.setLineWidth(0.2)
  }

  doc.setTextColor(synced && !card.owned ? MUTED : INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(compact ? 7 : 8)
  drawText(doc, card.number, x + 5, y + height - (compact ? 26 : 16))
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(compact ? 6.5 : 7.5)
  drawText(doc, clipToWidth(doc, card.name, width - 10), x + 5, y + height - (compact ? 16 : 7))

  if (compact) drawPrintChecks(doc, card.checks, x + width - 5, y + height - 6)
}

function drawPlaceholder(doc: jsPDF, card: PreparedCard, x: number, y: number, w: number, h: number) {
  doc.setFillColor(245, 247, 245)
  doc.rect(x, y, w, h, 'F')
  doc.setTextColor(MUTED)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  drawText(doc, card.number, x + w / 2, y + h / 2 - 4, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  drawText(doc, clip(card.name, 18), x + w / 2, y + h / 2 + 8, { align: 'center' })
}

function drawFooter(doc: jsPDF, page: number, pages: number, qr: string) {
  const y = PAGE_H - 24
  const qrSize = 32
  doc.setDrawColor(LINE)
  doc.line(MARGIN, PAGE_H - 46, PAGE_W - MARGIN, PAGE_H - 46)
  doc.setTextColor(MUTED)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  drawText(doc, `Página ${page} de ${pages}`, MARGIN, y)
  drawText(doc, 'kardexia.app · @kardexiatcg', PAGE_W / 2, y, { align: 'center' })
  try {
    doc.addImage(qr, 'PNG', PAGE_W - MARGIN - qrSize, PAGE_H - 42, qrSize, qrSize)
  } catch {
    // El pie sigue sin QR si el código no se pudo dibujar.
  }
}

function collectorNumber(card: SetCard, total: number | null): string {
  const number = /^\d+$/.test(card.localId) ? card.localId.padStart(3, '0') : card.localId
  return total ? `${number}/${total}` : number
}

function drawPrintChecks(doc: jsPDF, labels: string[], right: number, baseline: number) {
  const box = 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6)
  doc.setTextColor(MUTED)
  doc.setDrawColor(INK)
  doc.setLineWidth(0.6)

  let cursor = right
  for (let index = labels.length - 1; index >= 0; index -= 1) {
    const label = sanitizePdfText(labels[index] ?? '')
    cursor -= doc.getTextWidth(label)
    drawText(doc, label, cursor, baseline)
    cursor -= box + 2
    doc.rect(cursor, baseline - 4.6, box, box)
    cursor -= 7
  }
  doc.setLineWidth(0.2)
}

function reverseFromMeta(card: ChecklistVariantCard): boolean | null {
  if (card.reverse === true || card.reverse === false) return card.reverse
  const ids = card.variantIds ?? []
  if (ids.length === 0) return null
  return ids.some((id) => /reverse/i.test(id))
}

function isUniquePrint(card: ChecklistVariantCard, setOfficialCount: number | null): boolean {
  const numeric = Number.parseInt(card.localId, 10)
  if (setOfficialCount != null && Number.isFinite(numeric) && numeric > setOfficialCount) return true
  const rarity = card.rarity ?? ''
  if (UNIQUE_RARITY.test(rarity)) return true
  return UNIQUE_NAME.test(card.name.trim()) || UNIQUE_NAME.test((card.nameEn ?? '').trim())
}

function clipToWidth(doc: jsPDF, value: string, maxWidth: number): string {
  const text = sanitizePdfText(value)
  if (doc.getTextWidth(text) <= maxWidth) return text
  let clipped = text
  while (clipped.length > 1 && doc.getTextWidth(`${clipped}...`) > maxWidth) {
    clipped = clipped.slice(0, -1)
  }
  return `${clipped}...`
}

function clip(value: string, max: number): string {
  const text = sanitizePdfText(value)
  return text.length > max ? `${text.slice(0, max - 1)}...` : text
}

function drawText(doc: jsPDF, text: string, x: number, y: number, options?: { align?: 'left' | 'center' | 'right' }) {
  doc.text(sanitizePdfText(text), x, y, options)
}

function pause(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}
