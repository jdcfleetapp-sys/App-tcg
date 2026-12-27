import type { MouseEvent, ReactNode } from 'react'

export type LandingActions = {
  onExplore: () => void
  onExpansions: () => void
  onSignIn: () => void
  onPro: () => void
}

const PILL =
  'inline-flex min-h-11 touch-manipulation items-center justify-center rounded-full px-6 text-[15px] font-semibold whitespace-nowrap transition-colors'
export const PRIMARY_PILL = `${PILL} bg-lime text-accent-fg hover:bg-lime/85`
export const SECONDARY_PILL = `${PILL} border border-line text-paper hover:bg-subtle-hover`

/** Enlace real a una sección de la app: abre sin recargar y conserva «abrir en otra pestaña». */
export function AppLink({
  href,
  onOpen,
  className,
  children,
}: {
  href: string
  onOpen: () => void
  className?: string
  children: ReactNode
}) {
  function open(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onOpen()
  }

  return (
    <a href={href} onClick={open} className={className}>
      {children}
    </a>
  )
}
