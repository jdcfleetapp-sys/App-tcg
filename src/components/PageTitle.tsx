import type { ReactNode } from 'react'

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-display text-2xl leading-none font-bold tracking-tight text-paper sm:text-3xl">{children}</h1>
  )
}
