import { useEffect, useRef, useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import { searchCards, type CardHit } from '../../services/tcgdex'
import { supabase } from '../../lib/supabase'

const FRAME_RATIO = 2.5 / 3.5
const STABLE_MS = 700

type Phase = 'live' | 'reading' | 'done'

type ScanPayload = {
  game: 'pokemon' | 'other'
  name: string
  localId: string
  setTotal: number | null
  language: string
}

export function ScannerPanel({
  onOpenCard,
}: {
  onOpenCard: (cardId: string, language: CardLanguage | null) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const phaseRef = useRef<Phase>('live')
  const autoRef = useRef(true)
  const captureRef = useRef<() => Promise<void>>(async () => {})
  const [phase, setPhase] = useState<Phase>('live')
  const [auto, setAuto] = useState(true)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    autoRef.current = auto
  }, [auto])

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    let stopped = false
    const video = videoRef.current
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Este navegador no puede abrir la cámara.')
      return
    }

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (video) {
          video.srcObject = stream
          await video.play()
        }
      } catch (error) {
        if (!stopped) setCameraError(cameraMessage(error))
      }
    }

    void start()
    return () => {
      stopped = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const sample = document.createElement('canvas')
    sample.width = 16
    sample.height = 22
    const sampleCtx = sample.getContext('2d', { willReadFrequently: true })
    let previous: Uint8ClampedArray | null = null
    let stableMs = 0
    let last = performance.now()
    let ticking = false

    const timer = window.setInterval(() => {
      if (ticking || phaseRef.current !== 'live' || !autoRef.current) {
        stableMs = 0
        previous = null
        return
      }
      const luma = readLuma(video, sample, sampleCtx)
      const now = performance.now()
      const elapsed = now - last
      last = now
      if (!luma || contrastOf(luma) < 28) {
        stableMs = 0
        previous = luma
        return
      }
      if (previous && meanDiff(previous, luma) < 14) stableMs += elapsed
      else stableMs = 0
      previous = luma
      if (stableMs >= STABLE_MS) {
        stableMs = 0
        ticking = true
        void captureRef.current().finally(() => {
          ticking = false
        })
      }
    }, 100)

    return () => window.clearInterval(timer)
  }, [])

  async function capture() {
    if (phaseRef.current === 'reading') return
    const video = videoRef.current
    if (!video) return
    phaseRef.current = 'reading'
    setPhase('reading')
    setMessage('Leyendo la carta…')
    const image = frameJpeg(video)
    if (!image) {
      phaseRef.current = 'live'
      setPhase('live')
      setMessage('Todavía no hay imagen de la cámara.')
      return
    }
    try {
      const scan = await scanCard(image)
      if (scan.game === 'other') {
        setMessage('Detectamos una carta de otro TCG — soporte próximamente')
        phaseRef.current = 'done'
        setPhase('done')
        return
      }
      setMessage('Buscando la carta…')
      const hits = await searchCards([scan.name, scan.localId].filter(Boolean).join(' '))
      const hit = pickScanHit(hits, scan.localId, scan.setTotal)
      if (!hit) {
        const label = [scan.name, scan.localId].filter(Boolean).join(' ') || 'esa carta'
        setMessage(`No encontré ${label} en el catálogo.`)
        phaseRef.current = 'done'
        setPhase('done')
        return
      }
      onOpenCard(hit.id, sheetLanguage(scan.language))
      setMessage(`${hit.name} · ${hit.numberLabel || '—'}`)
      phaseRef.current = 'done'
      setPhase('done')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No pude leer la carta.')
      phaseRef.current = 'done'
      setPhase('done')
    }
  }

  captureRef.current = capture

  function scanAgain() {
    setMessage(null)
    phaseRef.current = 'live'
    setPhase('live')
  }

  return (
    <section aria-label="Escanear carta" className="py-4">
      <div className="mx-auto aspect-[2.5/3.5] w-full max-w-[280px] overflow-hidden border-2 border-lime bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
      </div>
      {cameraError ? <p className="py-3 text-center font-mono text-xs text-alert">{cameraError}</p> : null}
      <p className="py-3 text-center text-sm text-muted">
        {auto
          ? 'La foto se toma sola cuando la carta queda quieta unos 0.7 s.'
          : 'Auto apagado. Usa el botón para capturar.'}
      </p>
      {message ? <p className="pb-3 text-center font-mono text-xs text-lime">{message}</p> : null}
      <div className="mx-auto grid max-w-sm grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={auto}
          onClick={() => setAuto((value) => !value)}
          className={`py-3 font-display tracking-wide uppercase ${auto ? 'bg-lime text-ink' : 'border border-line text-muted'}`}
        >
          Auto
        </button>
        <button
          type="button"
          onClick={() => void (phase === 'done' ? scanAgain() : capture())}
          disabled={phase === 'reading' || Boolean(cameraError)}
          className="border border-lime py-3 font-display tracking-wide uppercase disabled:opacity-50"
        >
          {phase === 'reading' ? 'Leyendo…' : phase === 'done' ? 'Escanear otra' : 'Capturar'}
        </button>
      </div>
    </section>
  )
}

function coverSource(videoWidth: number, videoHeight: number) {
  const videoRatio = videoWidth / videoHeight
  if (videoRatio > FRAME_RATIO) {
    const sw = videoHeight * FRAME_RATIO
    return { sx: (videoWidth - sw) / 2, sy: 0, sw, sh: videoHeight }
  }
  const sh = videoWidth / FRAME_RATIO
  return { sx: 0, sy: (videoHeight - sh) / 2, sw: videoWidth, sh }
}

function frameJpeg(video: HTMLVideoElement): string | null {
  if (!video.videoWidth || !video.videoHeight) return null
  const height = 512
  const width = Math.round(height * FRAME_RATIO)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  const source = coverSource(video.videoWidth, video.videoHeight)
  context.drawImage(video, source.sx, source.sy, source.sw, source.sh, 0, 0, width, height)
  const url = canvas.toDataURL('image/jpeg', 0.82)
  const comma = url.indexOf(',')
  return comma >= 0 ? url.slice(comma + 1) : null
}

function readLuma(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D | null,
): Uint8ClampedArray | null {
  if (!context || !video.videoWidth || !video.videoHeight) return null
  const source = coverSource(video.videoWidth, video.videoHeight)
  context.drawImage(video, source.sx, source.sy, source.sw, source.sh, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  const luma = new Uint8ClampedArray(canvas.width * canvas.height)
  for (let index = 0, pixel = 0; index < pixels.length; index += 4, pixel += 1) {
    luma[pixel] = Math.round((pixels[index] ?? 0) * 0.3 + (pixels[index + 1] ?? 0) * 0.59 + (pixels[index + 2] ?? 0) * 0.11)
  }
  return luma
}

function contrastOf(sample: Uint8ClampedArray): number {
  let min = 255
  let max = 0
  for (const value of sample) {
    if (value < min) min = value
    if (value > max) max = value
  }
  return max - min
}

function meanDiff(left: Uint8ClampedArray, right: Uint8ClampedArray): number {
  const count = Math.min(left.length, right.length)
  if (count === 0) return 999
  let total = 0
  for (let index = 0; index < count; index += 1) total += Math.abs((left[index] ?? 0) - (right[index] ?? 0))
  return total / count
}

function cameraMessage(error: unknown): string {
  if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')) {
    return 'Necesito permiso para usar la cámara.'
  }
  if (error instanceof DOMException && error.name === 'NotFoundError') {
    return 'No encontré una cámara en este dispositivo.'
  }
  return 'No pude abrir la cámara.'
}

function sheetLanguage(value: string): CardLanguage | null {
  const text = value.toLowerCase()
  if (text.startsWith('es')) return 'ES-LATAM'
  if (text.startsWith('en')) return 'EN'
  return null
}

function sameCollectorNumber(left: string, right: string): boolean {
  if (left.toLowerCase() === right.toLowerCase()) return true
  if (!/^\d+$/.test(left) || !/^\d+$/.test(right)) return false
  return Number(left) === Number(right)
}

function pickScanHit(hits: CardHit[], localId: string, setTotal: number | null): CardHit | null {
  if (hits.length === 0) return null
  const numbered = localId ? hits.filter((hit) => sameCollectorNumber(hit.localId, localId)) : hits
  if (localId && numbered.length === 0) return null
  const pool = numbered.length > 0 ? numbered : hits
  if (setTotal != null) {
    const suffix = `/${setTotal}`
    const sized = pool.filter((hit) => hit.numberLabel.endsWith(suffix))
    if (sized[0]) return sized[0]
  }
  return pool[0] ?? null
}

async function scanCard(image: string): Promise<ScanPayload> {
  const { data, error } = await supabase.functions.invoke('scan-card', { body: { image } })
  if (error) throw new Error(await readInvokeError(error))
  const body = data as {
    error?: string
    game?: string
    name?: string
    localId?: string
    setTotal?: number | null
    language?: string
  }
  if (body?.error) throw new Error(body.error)
  const game = String(body?.game ?? '').toLowerCase().includes('pokemon') ? 'pokemon' : 'other'
  return {
    game,
    name: typeof body?.name === 'string' ? body.name.trim() : '',
    localId: typeof body?.localId === 'string' ? body.localId.trim() : '',
    setTotal: typeof body?.setTotal === 'number' && Number.isFinite(body.setTotal) ? body.setTotal : null,
    language: typeof body?.language === 'string' ? body.language : 'other',
  }
}

async function readInvokeError(error: unknown): Promise<string> {
  const fallback = 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.'
  if (!error || typeof error !== 'object' || !('context' in error)) return fallback
  const context = (error as { context?: unknown }).context
  if (!(context instanceof Response)) return fallback
  try {
    const body = (await context.json()) as { error?: unknown }
    if (typeof body.error === 'string' && body.error.trim()) return body.error
  } catch {
    return fallback
  }
  return fallback
}
