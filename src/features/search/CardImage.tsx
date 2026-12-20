import { ImageOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export function CardImage({
  src,
  fallbackSrc,
  sources,
  name,
  number,
  className,
  onExhausted,
}: {
  src: string | null
  fallbackSrc: string | null
  sources?: string[]
  name: string
  number: string
  className: string
  onExhausted?: () => void
}) {
  const candidates = sources && sources.length > 0 ? sources : imageCandidates(src, fallbackSrc)
  const [step, setStep] = useState(0)
  const sourceKey = sources?.join('|') ?? ''
  const exhaustedFor = useRef('')

  useEffect(() => {
    setStep(0)
    exhaustedFor.current = ''
  }, [src, fallbackSrc, sourceKey])

  const current = candidates[step]
  useEffect(() => {
    if (current || exhaustedFor.current === sourceKey) return
    exhaustedFor.current = sourceKey
    onExhausted?.()
  }, [current, onExhausted, sourceKey])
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
      src={current}
      alt={name}
      className={`bg-subtle ${className}`}
      decoding="async"
      onError={() => setStep((value) => value + 1)}
    />
  )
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
