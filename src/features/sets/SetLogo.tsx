import { useState } from 'react'

export function SetLogo({ urls, code }: { urls: string[]; code: string }) {
  const [step, setStep] = useState(0)
  const current = urls[step]
  if (!current) return <SetCodeBadge code={code} />
  return (
    <img
      src={current}
      alt=""
      className="max-h-14 max-w-[85%] object-contain"
      onError={() => setStep((value) => value + 1)}
    />
  )
}

function SetCodeBadge({ code }: { code: string }) {
  return (
    <span className="grid h-12 min-w-14 place-items-center rounded-lg bg-gradient-to-br from-zinc-600/70 to-zinc-900 px-2 ring-1 ring-white/10">
      <span className="font-display text-base tracking-wider text-zinc-100">{code}</span>
    </span>
  )
}
