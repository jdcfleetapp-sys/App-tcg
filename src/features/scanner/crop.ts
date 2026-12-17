const CARD_RATIO = 2.5 / 3.5
const CARD_MAX_HEIGHT = 960
const CORNER_LONG_SIDE = 512
const CORNER_SPAN = 0.5
const CORNER_INSET = 0.04
const JPEG_QUALITY = 0.85

export type CardShot = {
  cardBase64: string
  cornerBase64: string
  previewUrl: string
}

type Region = { sx: number; sy: number; sw: number; sh: number }

export async function captureGuide(video: HTMLVideoElement, frame: HTMLElement): Promise<CardShot> {
  const region = frameRegion(video, frame)
  if (!region) throw new Error('La cámara todavía no está lista.')
  return shotFromRegion(video, region)
}

export async function captureFile(file: File): Promise<CardShot> {
  const bitmap = await createImageBitmap(file)
  try {
    return shotFromRegion(bitmap, centerRegion(bitmap.width, bitmap.height))
  } finally {
    bitmap.close()
  }
}

export function guideLuma(video: HTMLVideoElement, frame: HTMLElement): Uint8ClampedArray | null {
  const region = frameRegion(video, frame)
  if (!region) return null
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 48
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(video, region.sx, region.sy, region.sw, region.sh, 0, 0, 48, 48)
  const pixels = ctx.getImageData(0, 0, 48, 48).data
  const luma = new Uint8ClampedArray(48 * 48)
  for (let index = 0; index < luma.length; index += 1) {
    const offset = index * 4
    luma[index] = pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114
  }
  return luma
}

export function lumaVariance(sample: Uint8ClampedArray): number {
  if (!sample.length) return 0
  let sum = 0
  for (const value of sample) sum += value
  const mean = sum / sample.length
  let acc = 0
  for (const value of sample) {
    const delta = value - mean
    acc += delta * delta
  }
  return acc / sample.length
}

export function meanAbsDiff(left: Uint8ClampedArray, right: Uint8ClampedArray): number {
  const count = Math.min(left.length, right.length)
  if (!count) return 999
  let sum = 0
  for (let index = 0; index < count; index += 1) sum += Math.abs(left[index] - right[index])
  return sum / count
}

function frameRegion(video: HTMLVideoElement, frame: HTMLElement): Region | null {
  const videoWidth = video.videoWidth
  const videoHeight = video.videoHeight
  const videoRect = video.getBoundingClientRect()
  const frameRect = frame.getBoundingClientRect()
  if (!videoWidth || !videoHeight || videoRect.width < 2 || videoRect.height < 2 || frameRect.width < 2) return null
  const cover = objectCover(videoWidth, videoHeight, videoRect.width, videoRect.height)
  const relX = (frameRect.left - videoRect.left) / videoRect.width
  const relY = (frameRect.top - videoRect.top) / videoRect.height
  const relW = frameRect.width / videoRect.width
  const relH = frameRect.height / videoRect.height
  const sx = clamp(cover.sx + relX * cover.sw, 0, videoWidth - 1)
  const sy = clamp(cover.sy + relY * cover.sh, 0, videoHeight - 1)
  return {
    sx,
    sy,
    sw: clamp(relW * cover.sw, 1, videoWidth - sx),
    sh: clamp(relH * cover.sh, 1, videoHeight - sy),
  }
}

function centerRegion(width: number, height: number): Region {
  const ratio = width / height
  if (ratio > CARD_RATIO) {
    const sw = height * CARD_RATIO
    return { sx: (width - sw) / 2, sy: 0, sw, sh: height }
  }
  const sh = width / CARD_RATIO
  return { sx: 0, sy: (height - sh) / 2, sw: width, sh }
}

function objectCover(srcW: number, srcH: number, destW: number, destH: number): Region {
  const srcRatio = srcW / srcH
  const destRatio = destW / destH
  if (srcRatio > destRatio) {
    const sw = srcH * destRatio
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH }
  }
  const sh = srcW / destRatio
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh }
}

async function shotFromRegion(source: CanvasImageSource, region: Region): Promise<CardShot> {
  const card = drawRegion(source, region, CARD_MAX_HEIGHT)
  const corner = cornerCanvas(card)
  const cardBlob = await canvasBlob(card)
  const cornerBlob = await canvasBlob(corner)
  const [cardBase64, cornerBase64] = await Promise.all([blobBase64(cardBlob), blobBase64(cornerBlob)])
  return { cardBase64, cornerBase64, previewUrl: URL.createObjectURL(cardBlob) }
}

function drawRegion(source: CanvasImageSource, region: Region, maxHeight: number): HTMLCanvasElement {
  const height = Math.max(1, Math.min(maxHeight, Math.round(region.sh)))
  const width = Math.max(1, Math.round(height * CARD_RATIO))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No pude recortar la carta.')
  ctx.drawImage(source, region.sx, region.sy, region.sw, region.sh, 0, 0, width, height)
  return canvas
}

function cornerCanvas(card: HTMLCanvasElement): HTMLCanvasElement {
  const sw = card.width * CORNER_SPAN
  const sh = card.height * CORNER_SPAN
  const sx = clamp(card.width * CORNER_INSET, 0, card.width - 1)
  const sy = clamp(card.height - sh - card.height * CORNER_INSET, 0, card.height - 1)
  const cropW = clamp(sw, 1, card.width - sx)
  const cropH = clamp(sh, 1, card.height - sy)
  const scale = CORNER_LONG_SIDE / Math.max(cropW, cropH)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(cropW * scale))
  canvas.height = Math.max(1, Math.round(cropH * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No pude recortar la esquina.')
  ctx.drawImage(card, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height)
  return canvas
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('No pude preparar la foto.'))),
      'image/jpeg',
      JPEG_QUALITY,
    )
  })
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : ''
      const comma = value.indexOf(',')
      resolve(comma >= 0 ? value.slice(comma + 1) : value)
    }
    reader.onerror = () => reject(new Error('No pude preparar la foto.'))
    reader.readAsDataURL(blob)
  })
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
