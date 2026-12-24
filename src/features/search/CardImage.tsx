import { ImageOff, RectangleVertical } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { confirmBroken, isBroken } from '../../lib/brokenImages'
import type { CardLanguage } from '../../engine/priceEngine'
import { collectorLabel } from '../../lib/collectorNumber'
import {
  cardAssetUrl,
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
  priority = false,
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
  /** Primeras imágenes a la vista: se piden antes que el resto. */
  priority?: boolean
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
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const sourceKey = candidates.join('|')
  const exhaustedFor = useRef<string | null>(null)

  const current = candidates.find((url) => !failed.has(url) && !isBroken(url))
  useEffect(() => {
    if (current || !onExhausted || exhaustedFor.current === sourceKey) return
    exhaustedFor.current = sourceKey
    onExhausted()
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
          {collectorLabel(number) ? (
            <p className="mt-1 font-sans text-[10px] text-accent-text tabular-nums">{collectorLabel(number)}</p>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <img
      key={current}
      loading={priority || size === 'high' ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      src={current}
      alt={name}
      className={`bg-subtle ${className}`}
      onLoad={() => confirmBroken(failed)}
      onError={() => setFailed((value) => new Set(value).add(current))}
    />
  )
}

export function expandImageCandidates(urls: string[], size: 'grid' | 'high'): string[] {
  const next: string[] = []
  for (const url of urls) {
    // En grande se pide primero la versión alta; si no existe, la baja que ya usan las miniaturas.
    if (size === 'high') addImage(next, cardAssetUrl(url, 'high'))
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
