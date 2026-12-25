import { ImageOff, RectangleVertical } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { confirmBroken, isBroken } from '../../lib/brokenImages'
import type { CardLanguage } from '../../engine/priceEngine'
import { collectorLabel } from '../../lib/collectorNumber'
import {
  availableArt,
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
  placeholder = false,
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
  /** Mientras carga: en grande, la miniatura que ya está en pantalla; si no, la silueta de una carta. */
  placeholder?: boolean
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
  const [loaded, setLoaded] = useState<string | null>(null)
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

  const small = placeholder && size === 'high' ? expandImageCandidates(withMarket, 'grid').find((url) => url !== current && !failed.has(url) && !isBroken(url)) : null
  return (
    <img
      key={current}
      loading={priority || size === 'high' ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      src={current}
      alt={name}
      className={`bg-subtle ${className}`}
      style={
        placeholder && loaded !== current
          ? {
              backgroundImage: [...(small ? [`url("${small}")`] : []), CARD_OUTLINE].join(', '),
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              backgroundSize: small ? 'cover, 34%' : '34%',
            }
          : undefined
      }
      onLoad={() => {
        setLoaded(current)
        confirmBroken(failed)
      }}
      onError={() => setFailed((value) => new Set(value).add(current))}
    />
  )
}

const CARD_OUTLINE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 28" fill="none" stroke="#8a938c" stroke-width="1.6"><rect x="1" y="1" width="18" height="26" rx="2.5"/><circle cx="10" cy="14" r="4"/><path d="M1 14h5m8 0h5"/></svg>')}")`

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

function addImage(urls: string[], source: string | null) {
  const url = source ? availableArt(source) : null
  if (!url || urls.includes(url)) return
  urls.push(url)
  const english = url.replace(/:\/\/assets\.tcgdex\.net\/(?:es-mx|es)\//, '://assets.tcgdex.net/en/')
  if (english !== url && !urls.includes(english)) urls.push(english)
}
