import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import type { CardLanguage } from '../../engine/priceEngine'
import { cardImageSources, collectionTarget, getSetLogoCandidates, type CatalogSet, type SetCard } from '../../services/sets'

export type ChecklistTemplate = 'checklist' | 'binder'
export type ChecklistMode = 'blank' | 'synced'
export type ChecklistFilter = 'todas' | 'faltantes'

export type ChecklistPdfInput = {
  set: CatalogSet
  title: string
  cards: SetCard[]
  ownedIds: Set<string>
  language: CardLanguage
  template: ChecklistTemplate
  mode: ChecklistMode
  filter: ChecklistFilter
  onProgress: (done: number, total: number) => void
}

type PreparedCard = {
  number: string
  name: string
  owned: boolean
  image: string | null
}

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
  const cards = input.cards.filter((card) => {
    if (!synced || input.filter !== 'faltantes') return true
    return !input.ownedIds.has(card.id)
  })
  const prepared = await prepareCards(cards, input, collectionTarget(input.set))
  const logo = await loadFirstImage(getSetLogoCandidates(input.set, input.language), false)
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

async function prepareCards(cards: SetCard[], input: ChecklistPdfInput, total: number | null): Promise<PreparedCard[]> {
  const prepared: PreparedCard[] = new Array(cards.length)
  let done = 0
  input.onProgress(0, cards.length)

  for (let start = 0; start < cards.length; start += CONCURRENCY) {
    const batch = cards.slice(start, start + CONCURRENCY)
    await Promise.all(
      batch.map(async (card, offset) => {
        const owned = input.ownedIds.has(card.id)
        const gray = input.mode === 'synced' && !owned
        const image = await loadFirstImage(cardImageSources(card, input.language), gray)
        prepared[start + offset] = {
          number: collectorNumber(card, total),
          name: input.language === 'EN' ? card.nameEn || card.name : card.name,
          owned,
          image,
        }
      }),
    )
    done = Math.min(cards.length, start + batch.length)
    input.onProgress(done, cards.length)
    await pause()
  }

  return prepared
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
    const response = await fetch(url, { mode: 'cors' })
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
  input: { title: string; progress: string; date: string; logo: string | null; compact: boolean },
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
  doc.text(input.title, textX, y + (input.compact ? 12 : 14))
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(MUTED)
  doc.text(`${input.progress}  ·  ${input.date}`, textX, y + (input.compact ? 22 : 28))
  doc.setFont('helvetica', 'bold')
  doc.text('Kardexia', PAGE_W - MARGIN, y + 12, { align: 'right' })
  const lineY = y + Math.max(logoH, input.compact ? 24 : 32) + 8
  doc.setDrawColor(LINE)
  doc.line(MARGIN, lineY, PAGE_W - MARGIN, lineY)
  return lineY + 12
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
  doc.text(card.number, x + 5, y + height - (compact ? 26 : 16))
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(compact ? 6.5 : 7.5)
  doc.text(clipToWidth(doc, card.name, width - 10), x + 5, y + height - (compact ? 16 : 7))

  if (compact) drawPrintChecks(doc, x + width - 5, y + height - 6)
}

function drawPlaceholder(doc: jsPDF, card: PreparedCard, x: number, y: number, w: number, h: number) {
  doc.setFillColor(245, 247, 245)
  doc.rect(x, y, w, h, 'F')
  doc.setTextColor(MUTED)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.text(card.number, x + w / 2, y + h / 2 - 4, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.text(clip(card.name, 18), x + w / 2, y + h / 2 + 8, { align: 'center' })
}

function drawFooter(doc: jsPDF, page: number, pages: number, qr: string) {
  const y = PAGE_H - 24
  const qrSize = 32
  doc.setDrawColor(LINE)
  doc.line(MARGIN, PAGE_H - 46, PAGE_W - MARGIN, PAGE_H - 46)
  doc.setTextColor(MUTED)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.text(`Página ${page} de ${pages}`, MARGIN, y)
  doc.text('kardexia.app · @kardexiatcg', PAGE_W / 2, y, { align: 'center' })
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

function drawPrintChecks(doc: jsPDF, right: number, baseline: number) {
  const box = 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6)
  doc.setTextColor(MUTED)
  doc.setDrawColor(INK)
  doc.setLineWidth(0.6)

  const reverse = 'Reverse'
  const normal = 'Normal'
  let cursor = right - doc.getTextWidth(reverse)
  doc.text(reverse, cursor, baseline)
  cursor -= box + 2
  doc.rect(cursor, baseline - 4.6, box, box)
  cursor -= 7 + doc.getTextWidth(normal)
  doc.text(normal, cursor, baseline)
  cursor -= box + 2
  doc.rect(cursor, baseline - 4.6, box, box)
  doc.setLineWidth(0.2)
}

function clipToWidth(doc: jsPDF, value: string, maxWidth: number): string {
  if (doc.getTextWidth(value) <= maxWidth) return value
  let clipped = value
  while (clipped.length > 1 && doc.getTextWidth(`${clipped}...`) > maxWidth) {
    clipped = clipped.slice(0, -1)
  }
  return `${clipped}...`
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}...` : value
}

function pause(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}
