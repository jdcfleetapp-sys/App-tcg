import { useEffect, useRef, useState } from 'react'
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

function nextHoloSrc(current: string, fallbackSrc?: string | null): string | null {
  if (/\/high\.webp(?:\?|$)/i.test(current)) return current.replace(/\/high\.webp/i, '/high.png')
  if (/tcgplayer-cdn\.tcgplayer\.com/i.test(current) && /_in_1000x1000\.jpg/i.test(current)) {
    return current.replace(/_in_1000x1000\.jpg/i, '_200w.jpg')
  }
  if (/tcgplayer-cdn\.tcgplayer\.com/i.test(current) && /_400w\.jpg/i.test(current)) {
    return current.replace(/_400w\.jpg/i, '_200w.jpg')
  }
  if (fallbackSrc && current !== fallbackSrc) return fallbackSrc
  return null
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
  src,
  lowSrc,
  fallbackSrc,
  alt,
  variant,
  rarity,
  className,
}: {
  src: string
  lowSrc?: string | null
  fallbackSrc?: string | null
  alt: string
  variant?: string
  rarity?: string
  className?: string
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const frame = useRef(0)
  const point = useRef({ x: 0, y: 0 })
  const effect = resolveEffectType(variant, rarity)
  const instantSrc = lowSrc || src
  const highSrc = src && instantSrc && src !== instantSrc ? src : ''
  const [highReady, setHighReady] = useState(false)
  const [highFailed, setHighFailed] = useState(false)

  useEffect(() => {
    setHighReady(false)
    setHighFailed(false)
  }, [highSrc, instantSrc])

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
        {instantSrc ? (
          <img
            src={instantSrc}
            alt={alt}
            draggable={false}
            decoding="async"
            onError={(event) => {
              const next = nextHoloSrc(event.currentTarget.src, fallbackSrc)
              if (!next || event.currentTarget.src === next) return
              event.currentTarget.src = next
            }}
          />
        ) : (
          <div className="holo-fallback">
            <p className="font-display text-sm tracking-wide uppercase">{alt}</p>
          </div>
        )}
        {highSrc && !highFailed ? (
          <img
            className={`holo-high${highReady ? ' is-ready' : ''}`}
            src={highSrc}
            alt=""
            draggable={false}
            decoding="async"
            onLoad={() => setHighReady(true)}
            onError={(event) => {
              const next = nextHoloSrc(event.currentTarget.src, fallbackSrc)
              if (next && event.currentTarget.src !== next) {
                event.currentTarget.src = next
                return
              }
              setHighFailed(true)
            }}
          />
        ) : null}
        <div className={`holo-layer holo-${effect}`} />
        <div className="holo-layer holo-glare" />
      </div>
    </div>
  )
}
