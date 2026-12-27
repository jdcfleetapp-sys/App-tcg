import { useRef, useState } from 'react'
import { confirmBroken, isBroken } from '../lib/brokenImages'
import '../styles/holo-card.css'

export type HoloEffect = 'reverse' | 'normal' | 'prism' | 'holo'

const PRISM_RARITIES = [
  'special illustration rare',
  'illustration rare',
  'full art',
  'ultra rare',
  'double rare',
  'hyper rare',
  'secret rare',
  'rara ilustracion',
  'rara hiper',
  'rara secreta',
]

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function isPrismRarity(rarity: string): boolean {
  return PRISM_RARITIES.some((name) => rarity.includes(name))
}

function isHoloSignal(variant: string, rarity: string): boolean {
  const variantHolo =
    variant.includes('1st-edition') ||
    variant.includes('1stedition') ||
    variant.includes('1st edition') ||
    variant.includes('shadowless') ||
    variant.includes('holofoil') ||
    variant.includes('holo')
  const rarityHolo =
    rarity.includes('rare holo') ||
    rarity.includes('holo rare') ||
    rarity === 'holo' ||
    rarity.includes('classic collection') ||
    rarity.includes('promo')
  return variantHolo || rarityHolo
}

export function resolveEffectType(variant?: string, rarity?: string): HoloEffect {
  const variantText = fold(variant ?? '')
  const rarityText = fold(rarity ?? '')
  if (variantText.includes('reverse')) return 'reverse'
  const prism = isPrismRarity(rarityText)
  const plain = variantText === '' || variantText === 'normal'
  if (plain && !prism) return 'normal'
  if (prism) return 'prism'
  if (isHoloSignal(variantText, rarityText)) return 'holo'
  return 'normal'
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function paint(element: HTMLDivElement, clientX: number, clientY: number, active: boolean) {
  const rect = element.getBoundingClientRect()
  const width = rect.width || 1
  const height = rect.height || 1
  const px = Math.min(1, Math.max(0, (clientX - rect.left) / width))
  const py = Math.min(1, Math.max(0, (clientY - rect.top) / height))
  const tilt = reducedMotion() ? 0 : 14
  element.style.setProperty('--pointer-x', `${(px * 100).toFixed(2)}%`)
  element.style.setProperty('--pointer-y', `${(py * 100).toFixed(2)}%`)
  element.style.setProperty('--background-x', `${(px * 100).toFixed(2)}%`)
  element.style.setProperty('--background-y', `${(py * 100).toFixed(2)}%`)
  element.style.setProperty('--rotate-y', `${((px - 0.5) * tilt).toFixed(2)}deg`)
  element.style.setProperty('--rotate-x', `${((0.5 - py) * tilt).toFixed(2)}deg`)
  element.style.setProperty('--card-opacity', active ? '1' : '0')
}

function reset(element: HTMLDivElement) {
  element.classList.add('is-idle')
  element.style.setProperty('--pointer-x', '50%')
  element.style.setProperty('--pointer-y', '50%')
  element.style.setProperty('--background-x', '50%')
  element.style.setProperty('--background-y', '50%')
  element.style.setProperty('--rotate-x', '0deg')
  element.style.setProperty('--rotate-y', '0deg')
  element.style.setProperty('--card-opacity', '0')
}

export function HoloCard({
  sources,
  lowSources,
  alt,
  variant,
  rarity,
  className,
}: {
  /** Versión grande, de la mejor a la de respaldo. */
  sources: string[]
  /** Miniatura que se ve mientras carga la grande. */
  lowSources: string[]
  alt: string
  variant?: string
  rarity?: string
  className?: string
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const frame = useRef(0)
  const point = useRef({ x: 0, y: 0 })
  const effect = resolveEffectType(variant, rarity)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const [readyHigh, setReadyHigh] = useState<string | null>(null)
  const usable = (url: string) => !failed.has(url) && !isBroken(url)
  const high = sources.find(usable)
  const low = lowSources.find(usable) ?? high
  const fail = (url: string) => setFailed((value) => new Set(value).add(url))

  function track(clientX: number, clientY: number) {
    point.current = { x: clientX, y: clientY }
    if (frame.current) return
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0
      const node = cardRef.current
      if (!node) return
      paint(node, point.current.x, point.current.y, true)
    })
  }

  function leave() {
    if (frame.current) {
      window.cancelAnimationFrame(frame.current)
      frame.current = 0
    }
    const node = cardRef.current
    if (node) reset(node)
  }

  return (
    <div className={className ? `holo-stage ${className}` : 'holo-stage'}>
      <div
        ref={cardRef}
        className="holo-card is-idle"
        data-effect={effect}
        onPointerDown={(event) => {
          event.currentTarget.classList.remove('is-idle')
          event.currentTarget.setPointerCapture(event.pointerId)
          track(event.clientX, event.clientY)
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'touch' && event.currentTarget.hasPointerCapture(event.pointerId) === false) {
            return
          }
          event.currentTarget.classList.remove('is-idle')
          track(event.clientX, event.clientY)
        }}
        onPointerUp={leave}
        onPointerCancel={leave}
        onPointerLeave={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) return
          leave()
        }}
      >
        {low ? (
          <img
            key={low}
            src={low}
            alt={alt}
            draggable={false}
            decoding="async"
            onLoad={() => confirmBroken(failed)}
            onError={() => fail(low)}
          />
        ) : (
          <div className="holo-fallback">
            <p className="font-display text-sm tracking-wide uppercase">{alt}</p>
          </div>
        )}
        {high && high !== low ? (
          <img
            key={high}
            className={`holo-high${readyHigh === high ? ' is-ready' : ''}`}
            src={high}
            alt=""
            draggable={false}
            decoding="async"
            onLoad={() => {
              setReadyHigh(high)
              confirmBroken(failed)
            }}
            onError={() => fail(high)}
          />
        ) : null}
        <div className={`holo-layer holo-${effect}`} />
        <div className="holo-layer holo-glare" />
      </div>
    </div>
  )
}
