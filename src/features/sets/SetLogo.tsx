import { useEffect, useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import { tcgplayerOriginalImage } from '../../lib/cardImages'
import { getSetLogoCandidates, requestJapaneseCover, type CatalogSet } from '../../services/sets'

const logoMemory = new Map<string, string>()

function logoKey(setId: string, lang: CardLanguage): string {
  return `${setId}:${lang}`
}

function isMarketCover(url: string): boolean {
  return /tcgplayer-cdn\.tcgplayer\.com/i.test(url)
}

export function SetLogo({
  set,
  lang,
  name,
  size = 'grid',
  priority = size === 'hero',
}: {
  set: CatalogSet
  lang: CardLanguage
  name: string
  size?: 'grid' | 'hero'
  /** Primeras portadas a la vista: se piden antes que el resto. */
  priority?: boolean
}) {
  const chain = getSetLogoCandidates(set, lang)
  const remembered = logoMemory.get(logoKey(set.id, lang))
  const ordered = remembered && chain.includes(remembered) ? [remembered, ...chain.filter((url) => url !== remembered)] : chain
  const [step, setStep] = useState(0)
  const [coverSrc, setCoverSrc] = useState<string | null>(null)
  const current = ordered[step]

  useEffect(() => {
    setStep(0)
  }, [set.id, lang, ordered.join('|')])

  useEffect(() => {
    if (lang !== 'JP') return
    let active = true
    void requestJapaneseCover(set.id, name).then((url) => {
      if (!active) return
      setCoverSrc(url)
    })
    return () => {
      active = false
    }
  }, [lang, name, set.id])

  const imageClass =
    size === 'hero'
      ? 'h-14 w-auto max-w-[260px] object-contain sm:h-16 md:h-20'
      : 'max-h-full max-w-[85%] object-contain drop-shadow-sm'

  const loadProps = {
    loading: priority ? 'eager' : 'lazy',
    decoding: 'async',
    fetchPriority: priority ? 'high' : undefined,
  } as const

  if (current) {
    return (
      <img
        key={`${set.id}-${lang}-${current}`}
        {...loadProps}
        src={current}
        alt=""
        className={imageClass}
        onError={() => setStep((value) => value + 1)}
        onLoad={(event) => {
          const image = event.currentTarget
          const tiny = image.naturalWidth < 8 || image.naturalHeight < 8
          const portraitLogo = !isMarketCover(current) && image.naturalHeight > image.naturalWidth
          if (tiny || portraitLogo) {
            setStep((value) => value + 1)
            return
          }
          logoMemory.set(logoKey(set.id, lang), current)
        }}
      />
    )
  }

  if (coverSrc) {
    return (
      <img
        {...loadProps}
        src={coverSrc}
        alt=""
        className={imageClass}
        onLoad={(event) => {
          const image = event.currentTarget
          if (image.naturalWidth < 8 || image.naturalHeight < 8 || image.naturalHeight > image.naturalWidth) {
            setCoverSrc(null)
          }
        }}
        onError={() => {
          const fallback = tcgplayerOriginalImage(coverSrc)
          setCoverSrc(fallback && fallback !== coverSrc ? fallback : null)
        }}
      />
    )
  }

  return <SetCodeBadge name={name} code={set.id} symbol={set.symbolUrl} />
}

function SetCodeBadge({ name, code, symbol }: { name: string; code: string; symbol?: string | null }) {
  return (
    <span className="flex h-20 w-24 flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2 text-center" title={name}>
      {symbol ? (
        <img
          loading="lazy"
          decoding="async"
          src={symbol}
          alt=""
          className="h-7 w-7 object-contain"
          onError={(event) => {
            event.currentTarget.remove()
          }}
        />
      ) : null}
      <span className="font-mono text-xs font-semibold tracking-wider text-paper uppercase">{code}</span>
    </span>
  )
}
