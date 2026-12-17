import { ImageOff } from 'lucide-react'
import { useEffect, useState } from 'react'

export function CardImage({
  src,
  fallbackSrc,
  sources,
  name,
  number,
  className,
}: {
  src: string | null
  fallbackSrc: string | null
  sources?: string[]
  name: string
  number: string
  className: string
}) {
  const candidates = sources && sources.length > 0 ? sources : imageCandidates(src, fallbackSrc)
  const [step, setStep] = useState(0)
  const sourceKey = sources?.join('|') ?? ''

  useEffect(() => {
    setStep(0)
  }, [src, fallbackSrc, sourceKey])

  const current = candidates[step]
  if (!current) {
    return (
      <div className={`grid place-items-center overflow-hidden bg-gradient-to-b from-zinc-800 to-zinc-950 px-3 text-center ${className}`}>
        <div>
          <ImageOff className="mx-auto h-5 w-5 text-zinc-500" aria-hidden />
          <p className="mt-2 font-display text-sm leading-tight tracking-wide uppercase">{name}</p>
          <p className="mt-1 font-mono text-[11px] text-lime">{number || '—'}</p>
        </div>
      </div>
    )
  }

  return (
    <img
      src={current}
      alt={name}
      className={`bg-zinc-950 ${className}`}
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
