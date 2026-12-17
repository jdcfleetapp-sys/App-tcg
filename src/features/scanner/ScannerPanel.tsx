import { useEffect, useRef, useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import { searchCards, type CardHit } from '../../services/tcgdex'
import { CardImage } from '../search/CardImage'
import { supabase } from '../../lib/supabase'

const FRAME_RATIO = 2.5 / 3.5
const STABLE_MS = 700
const SAMPLE_SIZE = 48
const STABLE_DIFF = 28

type Phase = 'live' | 'reading' | 'done'

type ScanPayload = {
  game: 'pokemon' | 'other'
  name: string
  number: string | null
  setCode: string | null
  language: string
}

type ScanMiss = {
  name: string
  number: string | null
  language: string
  candidates: CardHit[]
}

export function ScannerPanel({
  onOpenCard,
  onSearchCatalog,
}: {
  onOpenCard: (cardId: string, language: CardLanguage | null) => void
  onSearchCatalog: (query: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const phaseRef = useRef<Phase>('live')
  const autoRef = useRef(true)
  const captureRef = useRef<() => Promise<void>>(async () => {})
  const [phase, setPhase] = useState<Phase>('live')
  const [auto, setAuto] = useState(true)
  const [moving, setMoving] = useState(false)
  const [hold, setHold] = useState(0)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [tone, setTone] = useState<'info' | 'alert'>('info')
  const [miss, setMiss] = useState<ScanMiss | null>(null)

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
    sample.width = SAMPLE_SIZE
    sample.height = SAMPLE_SIZE
    const sampleCtx = sample.getContext('2d', { willReadFrequently: true })
    let previous: Uint8ClampedArray | null = null
    let stableMs = 0
    let last = performance.now()
    let ticking = false
    let paintedMoving = false
    let paintedHold = 0

    function paint(nextMoving: boolean, nextHold: number) {
      if (paintedMoving !== nextMoving) {
        paintedMoving = nextMoving
        setMoving(nextMoving)
      }
      if (Math.abs(paintedHold - nextHold) >= 0.04 || (nextHold === 0 && paintedHold !== 0)) {
        paintedHold = nextHold
        setHold(nextHold)
      }
    }

    const timer = window.setInterval(() => {
      if (ticking || phaseRef.current !== 'live' || !autoRef.current) {
        stableMs = 0
        previous = null
        paint(false, 0)
        return
      }
      const luma = readLuma(video, sample, sampleCtx)
      const now = performance.now()
      const elapsed = now - last
      last = now
      if (!luma || contrastOf(luma) < 28) {
        stableMs = 0
        previous = luma
        paint(false, 0)
        return
      }
      const diff = previous ? meanDiff(previous, luma) : STABLE_DIFF
      previous = luma
      if (diff < STABLE_DIFF) {
        stableMs += elapsed
        paint(false, Math.min(1, stableMs / STABLE_MS))
      } else {
        stableMs = 0
        paint(true, 0)
      }
      if (stableMs >= STABLE_MS) {
        stableMs = 0
        paint(false, 1)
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
    setMiss(null)
    setTone('info')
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
      const found = await findCatalogMatch(scan)
      if (found.hit) {
        onOpenCard(found.hit.id, sheetLanguage(scan.language))
        setMessage(`${found.hit.name} · ${found.hit.numberLabel || '—'}`)
        phaseRef.current = 'done'
        setPhase('done')
        return
      }
      setMessage(null)
      setMiss({
        name: scan.name,
        number: scan.number,
        language: scan.language,
        candidates: found.candidates,
      })
      phaseRef.current = 'done'
      setPhase('done')
    } catch (error) {
      setTone('alert')
      setMessage(error instanceof Error ? error.message : 'No pude leer la carta.')
      phaseRef.current = 'done'
      setPhase('done')
    }
  }

  captureRef.current = capture

  function scanAgain() {
    setMessage(null)
    setMiss(null)
    setTone('info')
    phaseRef.current = 'live'
    setPhase('live')
  }

  const steady = phase === 'live' && auto && !moving && hold > 0
  const frameClass = steady ? 'border-[#3dbe7a]' : phase === 'live' && auto && moving ? 'border-[#f5c451]' : 'border-line'

  return (
    <section aria-label="Escanear carta" className="py-2">
      <div
        className={`relative mx-auto aspect-[2.5/3.5] h-[min(55dvh,calc(100dvh-30rem))] w-auto max-w-[min(100%,17.5rem)] overflow-hidden border-2 bg-black ${frameClass}`}
      >
        <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
        <button
          type="button"
          aria-pressed={auto}
          onClick={() => setAuto((value) => !value)}
          className="absolute top-2 right-2 flex items-center gap-1.5 bg-ink/80 px-2 py-1 font-mono text-[11px] tracking-wide text-paper uppercase"
        >
          <span className={`flex h-4 w-7 items-center rounded-full border px-0.5 ${auto ? 'border-lime bg-lime' : 'border-line'}`}>
            <span className={`h-2.5 w-2.5 rounded-full transition-transform ${auto ? 'translate-x-3 bg-ink' : 'bg-muted'}`} />
          </span>
          Auto
        </button>
        {cameraError ? (
          <p className="absolute inset-x-2 bottom-3 text-center font-mono text-[11px] leading-snug text-alert">{cameraError}</p>
        ) : null}
        {steady ? (
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/50" aria-hidden="true">
            <div className="h-full bg-[#3dbe7a] transition-[width] duration-100" style={{ width: `${Math.round(hold * 100)}%` }} />
          </div>
        ) : null}
      </div>
      <p className="px-2 py-2 text-center text-sm text-muted">
        {auto
          ? 'El marco pasa a verde cuando la carta está quieta. También puedes disparar a mano.'
          : 'Auto apagado. Pulsa Escanear ahora.'}
      </p>
      {message ? (
        <p className={`pb-2 text-center font-mono text-xs ${tone === 'alert' ? 'text-alert' : 'text-lime'}`}>{message}</p>
      ) : null}
      {miss ? (
        <div className="mx-auto mb-3 w-full max-w-sm">
          <p className="text-center text-sm text-paper">{scanHeading(miss.name, miss.number)}</p>
          {miss.candidates.length > 0 ? (
            <ul className="mt-2 border border-line">
              {miss.candidates.map((hit) => (
                <li key={hit.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onOpenCard(hit.id, sheetLanguage(miss.language))}
                    className="flex w-full items-center gap-3 px-2 py-2 text-left"
                  >
                    <CardImage
                      src={hit.imageUrl}
                      fallbackSrc={hit.imageFallbackUrl}
                      name={hit.name}
                      number={hit.numberLabel}
                      className="h-14 w-10 shrink-0 object-contain"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-lg leading-none tracking-wide uppercase">{hit.name}</span>
                      <span className="mt-1 block truncate text-[12px] text-muted">{hit.setName}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-lime">{hit.numberLabel || '—'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-center text-sm text-muted">No hay candidatos en el catálogo.</p>
          )}
          <button
            type="button"
            onClick={scanAgain}
            className="mt-2 w-full border border-lime py-2.5 font-display tracking-wide uppercase"
          >
            Escanear otra
          </button>
          {miss.name ? (
            <button
              type="button"
              onClick={() => onSearchCatalog(miss.name)}
              className="mt-2 w-full py-2 font-mono text-[11px] tracking-wide text-muted uppercase"
            >
              Buscar &quot;{miss.name}&quot; en el catálogo
            </button>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => void (phase === 'done' ? scanAgain() : capture())}
        disabled={phase === 'reading' || Boolean(cameraError)}
        className="mx-auto flex w-full max-w-sm items-center justify-center gap-3 bg-lime py-3.5 font-display text-xl tracking-wide text-ink uppercase disabled:opacity-50"
      >
        <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-ink" aria-hidden="true">
          <span className="h-3 w-3 rounded-full bg-ink" />
        </span>
        {phase === 'reading' ? 'Leyendo…' : phase === 'done' ? 'Escanear otra' : 'Escanear ahora'}
      </button>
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

function collectorNumber(value: string): string {
  const head = value.trim().replace(/^#/, '').split('/')[0]?.trim() ?? ''
  if (!head) return ''
  if (/^\d+$/.test(head)) return String(Number(head))
  return head.toLowerCase()
}

function sameCollectorNumber(cardNumber: string, scanned: string): boolean {
  const left = collectorNumber(cardNumber)
  const right = collectorNumber(scanned)
  if (!left || !right) return false
  return left === right
}

function scanHeading(name: string, number: string | null): string {
  const label = name && number ? `${name} (${number})` : name || 'la carta'
  return `Leí "${label}" · Elige la carta correcta:`
}

function dedupeHits(hits: CardHit[]): CardHit[] {
  const seen = new Set<string>()
  const rows: CardHit[] = []
  for (const hit of hits) {
    if (seen.has(hit.id)) continue
    seen.add(hit.id)
    rows.push(hit)
  }
  return rows
}

async function findCatalogMatch(scan: ScanPayload): Promise<{ hit: CardHit | null; candidates: CardHit[] }> {
  if (!scan.number) {
    const byName = scan.name ? await searchCards(scan.name) : []
    return { hit: null, candidates: dedupeHits(byName).slice(0, 8) }
  }
  const byBoth = scan.name ? await searchCards(`${scan.name} ${scan.number}`) : await searchCards(scan.number)
  const exact = dedupeHits(byBoth.filter((hit) => sameCollectorNumber(hit.localId, scan.number ?? '')))
  if (exact.length === 1) return { hit: exact[0] ?? null, candidates: [] }
  if (exact.length > 1) return { hit: null, candidates: exact.slice(0, 8) }
  const byName = scan.name ? await searchCards(scan.name) : []
  return { hit: null, candidates: dedupeHits(byName).slice(0, 8) }
}

async function scanCard(image: string): Promise<ScanPayload> {
  const { data, error } = await supabase.functions.invoke('scan-card', { body: { image } })
  if (error) throw new Error(await readInvokeError(error))
  const body = data as {
    error?: string
    game?: string
    name?: string
    number?: string | null
    setCode?: string | null
    localId?: string
    language?: string
  }
  if (body?.error) throw new Error(body.error)
  const game = String(body?.game ?? '').toLowerCase().includes('pokemon') ? 'pokemon' : 'other'
  const rawNumber = body?.number ?? body?.localId
  return {
    game,
    name: typeof body?.name === 'string' ? body.name.trim() : '',
    number: cleanScannedNumber(rawNumber),
    setCode: cleanScannedSetCode(body?.setCode),
    language: typeof body?.language === 'string' ? body.language : 'other',
  }
}

function cleanScannedNumber(value: unknown): string | null {
  if (value == null) return null
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value : ''
  const head = raw.trim().replace(/^#/, '').split('/')[0]?.trim() ?? ''
  if (!head || /^(null|none|n\/a)$/i.test(head)) return null
  if (/^\d+$/.test(head)) return String(Number(head))
  return head
}

function cleanScannedSetCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  if (!/^[A-Z0-9]{2,10}$/.test(code)) return null
  return code
}

async function readInvokeError(error: unknown): Promise<string> {
  const network = 'No hay conexión para analizar la imagen.'
  const server = 'Error del servidor al analizar la imagen.'
  const quota = 'Límite diario de escaneos alcanzado'
  const light = 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.'
  if (!error || typeof error !== 'object') return network
  const named = error as { name?: string; context?: unknown }
  if (named.name === 'FunctionsFetchError') return network
  const context = named.context
  if (!(context instanceof Response)) return network
  let bodyError = ''
  try {
    const body = (await context.clone().json()) as { error?: unknown }
    if (typeof body.error === 'string') bodyError = body.error.trim()
  } catch {
    bodyError = ''
  }
  const genericLight = bodyError.includes('más luz') || bodyError.includes('mas luz')
  if (context.status === 429) return genericLight ? quota : bodyError || quota
  if (context.status >= 500) return genericLight ? server : bodyError || server
  if (bodyError) return bodyError
  if (context.status >= 400) return server
  return light
}
