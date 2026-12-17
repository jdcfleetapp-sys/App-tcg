import { useEffect, useState } from 'react'

export function CardImage({
  src,
  fallbackSrc,
  name,
  number,
  className,
}: {
  src: string | null
  fallbackSrc: string | null
  name: string
  number: string
  className: string
}) {
  const [step, setStep] = useState(0)
  const candidates = [src, fallbackSrc].filter((url): url is string => Boolean(url))
  const unique = [...new Set(candidates)]

  useEffect(() => {
    setStep(0)
  }, [src, fallbackSrc])

  const current = unique[step]
  if (!current) {
    return (
      <div className={`grid place-items-center bg-[#0c100e] px-2 text-center ${className}`}>
        <div>
          <p className="font-display text-sm leading-tight tracking-wide uppercase">{name}</p>
          <p className="mt-1 font-mono text-[11px] text-lime">{number || '—'}</p>
        </div>
      </div>
    )
  }

  return (
    <img
      src={current}
      alt={name}
      className={`bg-[#0c100e] ${className}`}
      onError={() => setStep((value) => value + 1)}
    />
  )
}
