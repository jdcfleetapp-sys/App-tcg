import type { ReactNode } from 'react'
import { KardexiaLogo } from '../../components/KardexiaLogo'

export const LEGAL_UPDATED = '25 de diciembre de 2026'

export function LegalLayout({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="min-h-dvh bg-ink text-paper">
      <header className="border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/explorar" className="shrink-0" aria-label="Ir a Kardexia">
            <KardexiaLogo variant="full" />
          </a>
          <a href="/explorar" className="text-sm text-accent-text hover:underline">
            ← Volver a Kardexia
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="text-xs tracking-wide text-muted uppercase">Última actualización: {LEGAL_UPDATED}</p>
        <h1 className="mt-2 font-display text-3xl leading-none font-bold tracking-tight sm:text-4xl">{title}</h1>
        <div className="mt-8 space-y-8 text-[15px] leading-7 text-paper">{children}</div>
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-6 text-xs text-muted sm:px-6">
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <a href="/terminos" className="hover:text-paper">
              Términos
            </a>
            <a href="/privacidad" className="hover:text-paper">
              Privacidad
            </a>
            <a href="https://www.instagram.com/kardexiatcg" className="hover:text-paper" rel="noreferrer" target="_blank">
              @kardexiatcg
            </a>
          </p>
          <p>
            Kardexia es una plataforma independiente y no está afiliada, patrocinada ni aprobada por The Pokémon Company,
            Nintendo, Creatures Inc. ni GAME FREAK Inc.
          </p>
        </div>
      </footer>
    </div>
  )
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-2 space-y-3 text-muted">{children}</div>
    </section>
  )
}
