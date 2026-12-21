import { useEffect, useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import { getSetLogoCandidates, type CatalogSet } from '../../services/sets'

const logoMemory = new Map<string, string>()

function logoKey(setId: string, lang: CardLanguage): string {
  return `${setId}:${lang}`
}

export function SetLogo({
  set,
  lang,
  name,
  size = 'grid',
}: {
  set: CatalogSet
  lang: CardLanguage
  name: string
  size?: 'grid' | 'hero'
}) {
  const chain = getSetLogoCandidates(set, lang)
  const remembered = logoMemory.get(logoKey(set.id, lang))
  const ordered = remembered && chain.includes(remembered) ? [remembered, ...chain.filter((url) => url !== remembered)] : chain
  const [step, setStep] = useState(0)
  const current = ordered[step]

  useEffect(() => {
    setStep(0)
  }, [set.id, lang, ordered.join('|')])

  if (!current) return <SetNameBadge name={name} code={set.id} />

  return (
    <img
      key={`${set.id}-${lang}-${current}`}
      src={current}
      alt=""
      className={
        size === 'hero'
          ? 'h-14 w-auto max-w-[260px] object-contain sm:h-16 md:h-20'
          : 'max-h-24 w-[85%] object-contain'
      }
      onError={() => setStep((value) => value + 1)}
      onLoad={(event) => {
        const image = event.currentTarget
        if (image.naturalWidth < 8 || image.naturalHeight < 8 || image.naturalHeight > image.naturalWidth) {
          setStep((value) => value + 1)
          return
        }
        logoMemory.set(logoKey(set.id, lang), current)
      }}
    />
  )
}

function SetNameBadge({ name, code }: { name: string; code: string }) {
  return (
    <span className="flex max-w-[90%] flex-col items-center gap-1 px-1 text-center">
      <span className="line-clamp-3 font-display text-lg leading-none tracking-wide text-paper uppercase">{name}</span>
      <span className="font-mono text-[10px] tracking-wider text-muted uppercase">{code}</span>
    </span>
  )
}
