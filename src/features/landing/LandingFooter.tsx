import { KardexiaLogo } from '../../components/KardexiaLogo'
import { LEGAL_DISCLAIMER } from '../legal/disclaimer'
import { Reveal } from './Reveal'
import { AppLink, PRIMARY_PILL, type LandingActions } from './links'

const LINK = 'inline-flex min-h-10 items-center transition-colors hover:text-paper'

export function LandingFooter({ onExplore, onExpansions }: Pick<LandingActions, 'onExplore' | 'onExpansions'>) {
  return (
    <>
      <section className="border-t border-line bg-subtle px-4 py-20 text-center sm:px-6 lg:py-28">
        <Reveal>
          <h2 className="mx-auto max-w-2xl font-display text-3xl leading-[1.12] font-bold tracking-[-0.025em] text-balance text-paper sm:text-4xl">
            Gratis para empezar. Hecho para coleccionistas en LATAM.
          </h2>
          <AppLink href="/explorar" onOpen={onExplore} className={`mt-8 ${PRIMARY_PILL}`}>
            Abrir Kardexia
          </AppLink>
        </Reveal>
      </section>
      <footer className="border-t border-line" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <KardexiaLogo />
            <nav aria-label="Pie de página" className="flex flex-wrap items-center gap-x-5 text-sm text-muted">
              <AppLink href="/explorar" onOpen={onExplore} className={LINK}>
                Explorar
              </AppLink>
              <AppLink href="/expansiones" onOpen={onExpansions} className={LINK}>
                Expansiones
              </AppLink>
              <a href="/terminos" className={LINK}>
                Términos
              </a>
              <a href="/privacidad" className={LINK}>
                Privacidad
              </a>
              <a href="https://www.instagram.com/kardexiatcg" className={LINK} rel="noreferrer" target="_blank">
                @kardexiatcg
              </a>
              <a href="mailto:soporte@kardexia.app" className={LINK}>
                soporte@kardexia.app
              </a>
            </nav>
          </div>
          <p className="mt-6 max-w-3xl text-xs leading-normal text-muted">{LEGAL_DISCLAIMER}</p>
        </div>
      </footer>
    </>
  )
}
