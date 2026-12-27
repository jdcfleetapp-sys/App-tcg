import type { MouseEvent } from 'react'
import { KardexiaLogo } from '../../components/KardexiaLogo'
import { ThemeToggle } from '../../components/ThemeToggle'
import { AppLink, type LandingActions } from './links'

const ANCHORS = [
  { id: 'funciones', label: 'Funciones' },
  { id: 'mercado', label: 'Mercado' },
  { id: 'pro', label: 'PRO' },
  { id: 'faq', label: 'FAQ' },
] as const

function scrollToAnchor(event: MouseEvent, id: string) {
  const target = document.getElementById(id)
  if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: still ? 'auto' : 'smooth' })
  history.replaceState(history.state, '', `#${id}`)
}

export function LandingNav({ onExplore, onSignIn }: Pick<LandingActions, 'onExplore' | 'onSignIn'>) {
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-raised" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 md:grid md:grid-cols-[1fr_auto_1fr]">
        <a href="/" aria-label="Kardexia, inicio" className="min-w-0 justify-self-start">
          <KardexiaLogo variant="full" className="max-w-full" />
        </a>
        <nav aria-label="Secciones de la página" className="hidden items-center gap-1 md:flex">
          {ANCHORS.map((anchor) => (
            <a
              key={anchor.id}
              href={`#${anchor.id}`}
              onClick={(event) => scrollToAnchor(event, anchor.id)}
              className="inline-flex min-h-10 items-center rounded-full px-3 text-sm text-muted transition-colors hover:text-paper"
            >
              {anchor.label}
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 justify-self-end sm:gap-2">
          <ThemeToggle className="grid" />
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-10 touch-manipulation px-1.5 text-sm whitespace-nowrap text-muted transition-colors hover:text-paper sm:px-2"
          >
            <span className="sm:hidden">Entrar</span>
            <span className="hidden sm:inline">Iniciar sesión</span>
          </button>
          <AppLink
            href="/explorar"
            onOpen={onExplore}
            className="inline-flex min-h-10 touch-manipulation items-center rounded-full bg-lime px-3 text-sm font-semibold whitespace-nowrap text-accent-fg transition-colors hover:bg-lime/85 sm:px-4"
          >
            Abrir app<span className="hidden sm:inline">&nbsp;gratis</span>
          </AppLink>
        </div>
      </div>
    </header>
  )
}
