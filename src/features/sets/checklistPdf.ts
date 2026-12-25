import { plural } from '../../lib/plural'
import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import type { CardLanguage } from '../../engine/priceEngine'
import { fetchWithTimeout } from '../../lib/fetchWithTimeout'
import { publicHost, publicUrl } from '../../lib/publicUrl'
import {
  cardImageSources,
  collectionTarget,
  getSetLogoCandidates,
  type CatalogSet,
  type SetCard,
} from '../../services/sets'
import { variantLabel } from '../../services/cardVariants'
import { expansionSetPath } from './expansionRoute'
import type { SetEntry } from './setEntries'
import { getChecklistVariants, loadChecklistVariantMeta } from './checklistVariants'

export { getChecklistVariants, loadChecklistVariantMeta }
import type { ChecklistVariantMeta } from './checklistVariants'
export type { ChecklistVariantCard, ChecklistVariantMeta } from './checklistVariants'

export type ChecklistTemplate = 'checklist' | 'binder'
export type ChecklistMode = 'blank' | 'synced'
export type ChecklistFilter = 'todas' | 'faltantes'

export type ChecklistPdfInput = {
  set: CatalogSet
  title: string
  /** Una entrada por carta, o por variante si `masterSet`. */
  entries: SetEntry[]
  masterSet: boolean
  /** Lanzamiento de la expansión, en ISO. */
  releaseDate: string | null
  ownedKeys: Set<string>
  money: (mxn: number) => string
  language: CardLanguage
  template: ChecklistTemplate
  mode: ChecklistMode
  filter: ChecklistFilter
  onProgress: (done: number, total: number) => void
}

type PreparedCard = {
  number: string
  name: string
  /** `Reverse Holo`; vacío en Normal o si la fuente no la dice. */
  variant: string
  price: string
  /** Acabado del precio principal cuando la carta tiene varios. */
  basePriceOf: string
  owned: boolean
  image: string | null
  checks: PrintCheck[]
}

type PrintCheck = { label: string; price?: string }

const INK = '#111613'
const MUTED = '#5C6961'
const LINE = '#D5DDD8'
const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 28
const FOOTER_H = 50
const CONCURRENCY = 7

export async function downloadSetChecklist(input: ChecklistPdfInput): Promise<void> {
  const synced = input.mode === 'synced'
  const entries = input.entries.filter((entry) => {
    if (!synced || input.filter !== 'faltantes') return true
    return !input.ownedKeys.has(entry.key)
  })
  const prepared = await prepareCards(entries, input, collectionTarget(input.set))
  const logo = await loadFirstImage(getSetLogoCandidates(input.set, input.language), false)
  const brand = await loadBrandMark()
  const qr = await QRCode.toDataURL(
    publicUrl(expansionSetPath(input.set.id, input.language === 'JP' ? 'jp' : 'western')),
    {
      margin: 0,
      width: 128,
      color: { dark: INK, light: '#FFFFFF' },
    },
  )

  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' })
  const perPage = input.template === 'binder' ? 9 : 20
  const pages = Math.max(1, Math.ceil(prepared.length / perPage))
  const total = plural(input.entries.length, input.masterSet ? 'variante' : 'carta')
  const ownedCount = input.entries.filter((entry) => input.ownedKeys.has(entry.key)).length
  const count = synced ? `${ownedCount} / ${total}` : total
  const progress = input.masterSet ? `Master Set  ·  ${count}` : count
  const released = input.releaseDate ? new Date(`${input.releaseDate}T00:00:00`) : null
  const release = released && !Number.isNaN(released.getTime()) ? `Lanzamiento: ${formatDay(released)}` : ''
  const updated = `Actualizado: ${formatDay(new Date())}`

  for (let page = 0; page < pages; page += 1) {
    if (page > 0) doc.addPage()
    const top = drawHeader(doc, {
      title: input.title,
      progress: [progress, release].filter(Boolean).join('  ·  '),
      updated,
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
  doc.save(`kardexia-checklist-${input.set.id}-${kind}${input.masterSet ? '-master' : ''}.pdf`)
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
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

async function prepareCards(entries: SetEntry[], input: ChecklistPdfInput, total: number | null): Promise<PreparedCard[]> {
  const prepared: PreparedCard[] = new Array(entries.length)
  const meta = await loadChecklistVariantMeta(entries.filter((entry) => entry.variants.length === 0).map((entry) => entry.card))
  const priced = entries.some((entry) => entry.priceMxn != null)
  // Las variantes de una carta comparten foto: se descarga una sola vez por tono.
  const images = new Map<string, Promise<string | null>>()
  const imageOf = (card: SetCard, gray: boolean) => {
    const key = `${card.id}:${gray}`
    const pending = images.get(key) ?? loadFirstImage(cardImageSources(card, input.language), gray)
    images.set(key, pending)
    return pending
  }
  let done = 0
  input.onProgress(0, entries.length)

  for (let start = 0; start < entries.length; start += CONCURRENCY) {
    const batch = entries.slice(start, start + CONCURRENCY)
    await Promise.all(
      batch.map(async (entry, offset) => {
        const { card, variantId, variants } = entry
        const owned = input.ownedKeys.has(entry.key)
        prepared[start + offset] = {
          number: collectorNumber(card, total),
          name: sanitizePdfText(input.language === 'EN' ? card.nameEn || card.name : card.name),
          variant: variantId && (input.masterSet || variantId !== 'normal') ? sanitizePdfText(variantLabel(variantId)) : '',
          price: entry.priceMxn != null ? input.money(entry.priceMxn) : priced ? 'Sin precio' : '',
          basePriceOf: variants.length > 1 && variantId ? (SHORT_VARIANT[variantId] ?? variantLabel(variantId)) : '',
          owned,
          image: await imageOf(card, input.mode === 'synced' && !owned),
          checks: input.masterSet && variantId ? [{ label: 'Tengo' }] : baseChecks(entry, meta.get(card.id), input.set.cardCountOfficial, input.money),
        }
      }),
    )
    done = Math.min(entries.length, start + batch.length)
    input.onProgress(done, entries.length)
    await pause()
  }

  return prepared
}

const SHORT_VARIANT: Record<string, string> = {
  'reverse-holofoil': 'Reverse',
  unlimited: 'Ilim.',
  unlimitedHolofoil: 'Ilim.',
  shadowless: 'Shadowless',
  shadowlessHolofoil: 'Shadowless',
  '1stEdition': '1ª Ed.',
  '1stEditionHolofoil': '1ª Ed.',
}

/** Casillas de la vista base: los acabados reales, o las reglas por rareza si la fuente no los lista. */
function baseChecks(entry: SetEntry, info: ChecklistVariantMeta | undefined, officialCount: number | null, money: (mxn: number) => string): PrintCheck[] {
  const { card, variants, variantPrices } = entry
  if (variants.length === 1) return [{ label: 'Tengo' }]
  if (variants.length > 1) {
    return variants.map(({ id }, index) => {
      const price = variantPrices[index]
      return { label: SHORT_VARIANT[id] ?? variantLabel(id), price: price == null ? undefined : money(price) }
    })
  }
  return getChecklistVariants(
    {
      localId: card.localId,
      name: card.name,
      nameEn: card.nameEn,
      rarity: info?.rarity || entry.rarity || null,
      reverse: info?.reverse ?? null,
      holo: info?.holo ?? null,
      normal: info?.normal ?? null,
      variantIds: info?.variantIds ?? null,
    },
    officialCount,
  ).map((label) => ({ label }))
}

async function loadBrandMark(): Promise<string | null> {
  try {
    const bitmap = await loadBitmap('/brand/kardexia-mark.webp')
    if (!bitmap) return null
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, size, size)
    const radius = 56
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
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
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
  input: { title: string; progress: string; updated: string; logo: string | null; brand: string | null; compact: boolean },
): number {
  const y = MARGIN
  const logoW = input.compact ? 54 : 78
  const logoH = input.compact ? 22 : 32
  const mark = mm(input.compact ? 8.5 : 9)
  const headerH = Math.max(logoH, mark, input.compact ? 28 : 36)
  if (input.logo) {
    try {
      doc.addImage(input.logo, 'JPEG', MARGIN, y + (headerH - logoH) / 2, logoW, logoH)
    } catch {
      // El nombre del set alcanza si el logo no entra al PDF.
    }
  }
  const textX = input.logo ? MARGIN + logoW + 10 : MARGIN
  doc.setTextColor(INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(input.compact ? 11 : 14)
  drawText(doc, input.title, textX, y + (input.compact ? 14 : 16))
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(MUTED)
  drawText(doc, input.progress, textX, y + (input.compact ? 24 : 27))
  if (!input.compact) drawText(doc, input.updated, textX, y + 37)
  drawBrand(doc, input.brand, y, headerH, input.compact)
  const lineY = y + headerH + 8
  doc.setDrawColor(LINE)
  doc.line(MARGIN, lineY, PAGE_W - MARGIN, lineY)
  return lineY + 12
}

function mm(value: number): number {
  return (value * 72) / 25.4
}

function drawBrand(doc: jsPDF, brand: string | null, y: number, headerH: number, compact: boolean) {
  const mark = mm(compact ? 8.5 : 9)
  const gap = mm(2.5)
  const fontSize = compact ? 13 : 14
  doc.setTextColor(INK)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(fontSize)
  const textW = doc.getTextWidth('Kardexia')
  const lockupW = (brand ? mark + gap : 0) + textW
  const left = PAGE_W - MARGIN - lockupW
  const markY = y + (headerH - mark) / 2
  const baseline = markY + mark / 2 + fontSize * 0.35
  if (brand) {
    try {
      doc.addImage(brand, 'PNG', left, markY, mark, mark)
      drawText(doc, 'Kardexia', left + mark + gap, baseline)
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
  const numberY = y + height - (compact ? 26 : 16)
  drawText(doc, card.number, x + 5, numberY)
  doc.setFont('helvetica', 'normal')
  // Con varios acabados, cada casilla lleva su precio; si no caben, el de arriba dice de cuál es.
  const checks = compact ? fitChecks(doc, card.checks, width - 10) : { items: [], priced: false }
  const several = card.checks.length > 1 && !checks.priced
  const price = checks.priced ? '' : several && card.price && card.basePriceOf ? `${card.basePriceOf} ${card.price}` : card.price
  doc.setFontSize(compact ? 7 : 8)
  if (price) drawText(doc, price, x + width - 5, numberY, { align: 'right' })
  doc.setFontSize(compact ? 6.5 : 7.5)
  drawText(doc, fitName(doc, card.name, card.variant, width - 10), x + 5, y + height - (compact ? 16 : 7))

  if (compact) drawPrintChecks(doc, checks.items, x + width - 5, y + height - 6)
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
  drawText(doc, `${publicHost()} · @kardexiatcg`, PAGE_W / 2, y, { align: 'center' })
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

/** `Squirtle · Reverse Holo`: si no cabe se recorta el nombre, nunca la variante. */
export function fitName(doc: jsPDF, name: string, variant: string, maxWidth: number): string {
  if (!variant) return clipToWidth(doc, name, maxWidth)
  const suffix = ` · ${variant}`
  return `${clipToWidth(doc, name, maxWidth - doc.getTextWidth(suffix))}${suffix}`
}

const CHECK_BOX = 5.5
const CHECK_FONT = 6

function checkText({ label, price }: PrintCheck): string {
  return sanitizePdfText(price ? `${label} ${price}` : label)
}

/** Casillas con precio si caben; si no, solo el acabado; y si tampoco, una sola. */
function fitChecks(doc: jsPDF, checks: PrintCheck[], maxWidth: number): { items: string[]; priced: boolean } {
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(CHECK_FONT)
  const fits = (items: string[]) => items.reduce((sum, text) => sum + doc.getTextWidth(text) + CHECK_BOX + 9, -7) <= maxWidth
  const full = checks.map(checkText)
  if (checks.length > 1 && checks.some((check) => check.price) && fits(full)) return { items: full, priced: true }
  const labels = checks.map(({ label }) => sanitizePdfText(label))
  return { items: fits(labels) ? labels : ['Tengo'], priced: false }
}

function drawPrintChecks(doc: jsPDF, labels: string[], right: number, baseline: number) {
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(CHECK_FONT)
  doc.setTextColor(MUTED)
  doc.setDrawColor(INK)
  doc.setLineWidth(0.6)
  let cursor = right
  for (const label of [...labels].reverse()) {
    cursor -= doc.getTextWidth(label)
    drawText(doc, label, cursor, baseline)
    cursor -= CHECK_BOX + 2
    doc.rect(cursor, baseline - 4.6, CHECK_BOX, CHECK_BOX)
    cursor -= 7
  }
  doc.setLineWidth(0.2)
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
