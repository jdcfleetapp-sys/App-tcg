import { ImageOff, RectangleVertical } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import {
  resolveCardImageCandidates,
  tcgplayerOriginalImage,
  upgradeTcgplayerImage,
} from '../../lib/cardImages'

export function CardImage({
  src,
  fallbackSrc,
  sources,
  name,
  number,
  className,
  lang,
  imageMarket,
  size = 'grid',
  compact = false,
  onExhausted,
}: {
  src: string | null
  fallbackSrc: string | null
  sources?: string[]
  name: string
  number: string
  className: string
  lang?: CardLanguage
  imageMarket?: string | null
  size?: 'grid' | 'high'
  /** Miniaturas donde no cabe el nombre: sin imagen, solo un ícono de carta. */
  compact?: boolean
  onExhausted?: () => void
}) {
  const base =
    sources && sources.length > 0
      ? sources
      : lang
        ? resolveCardImageCandidates({ imageUrl: src, imageFallbackUrl: fallbackSrc, imageMarket }, lang)
        : imageCandidates(src, fallbackSrc)
  const withMarket = imageMarket && !base.includes(imageMarket) ? [...base, imageMarket] : base
  const candidates = expandImageCandidates(withMarket, size)
  const [step, setStep] = useState(0)
  const sourceKey = `${lang ?? ''}|${size}|${candidates.join('|')}`
  const exhaustedFor = useRef('')

  useEffect(() => {
    setStep(0)
    exhaustedFor.current = ''
  }, [src, fallbackSrc, sourceKey, lang])

  const current = candidates[step]
  useEffect(() => {
    if (current || exhaustedFor.current === sourceKey) return
    exhaustedFor.current = sourceKey
    onExhausted?.()
  }, [current, onExhausted, sourceKey])
  if (!current && compact) {
    return (
      <div role="img" aria-label={name} className={`grid place-items-center overflow-hidden border border-line bg-surface ${className}`}>
        <RectangleVertical className="h-4 w-4 text-muted" aria-hidden />
      </div>
    )
  }
  if (!current) {
    return (
      <div className={`grid place-items-center overflow-hidden bg-subtle px-2 text-center ${className}`}>
        <div className="min-w-0">
          <ImageOff className="mx-auto h-4 w-4 text-muted" aria-hidden />
          <p className="mt-1.5 line-clamp-2 font-display text-[11px] leading-tight tracking-wide uppercase">{name}</p>
          <p className="mt-1 font-mono text-[10px] text-accent-text tabular-nums">{number || '—'}</p>
        </div>
      </div>
    )
  }

  return (
    <img
      key={sourceKey}
      loading={size === 'high' ? 'eager' : 'lazy'}
      decoding="async"
      src={current}
      alt={name}
      className={`bg-subtle ${className}`}
      onError={() => setStep((value) => value + 1)}
    />
  )
}

function expandImageCandidates(urls: string[], size: 'grid' | 'high'): string[] {
  const next: string[] = []
  for (const url of urls) {
    const upgraded = upgradeTcgplayerImage(url, size)
    addImage(next, upgraded)
    const original = tcgplayerOriginalImage(upgraded)
    if (original) addImage(next, original)
    if (url !== upgraded) addImage(next, url)
  }
  return next
}

function imageCandidates(src: string | null, fallbackSrc: string | null): string[] {
  const urls: string[] = []
  for (const url of [src, fallbackSrc]) addImage(urls, url)
  return urls
}

function addImage(urls: string[], url: string | null) {
  if (!url || urls.includes(url)) return
  urls.push(url)
  const english = url.replace(/:\/\/assets\.tcgdex\.net\/(?:es-mx|es)\//, '://assets.tcgdex.net/en/')
  if (english !== url && !urls.includes(english)) urls.push(english)
}
