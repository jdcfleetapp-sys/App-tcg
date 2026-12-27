import { LandingShot } from './LandingShot'
import { Reveal } from './Reveal'
import { AppLink, PRIMARY_PILL, SECONDARY_PILL, type LandingActions } from './links'

export function LandingHero({ onExplore, onExpansions }: Pick<LandingActions, 'onExplore' | 'onExpansions'>) {
  return (
    <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:py-24">
      <Reveal onMount>
        <p className="text-xs font-medium tracking-[0.08em] text-muted">TRACKER TCG PARA MÉXICO Y LATAM</p>
        <h1 className="mt-4 font-display text-[2.5rem] leading-[1.08] font-bold tracking-[-0.03em] text-balance text-paper sm:text-5xl xl:text-[3.5rem]">
          Sabe exactamente cuánto vale tu colección.
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-normal text-muted">
          Precios reales en MXN y 5 monedas LATAM para cartas en <span className="whitespace-nowrap">ES-LATAM</span>, EN
          y Japonés. Escanea, organiza tus carpetas y cierra cambios justos.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <AppLink href="/explorar" onOpen={onExplore} className={PRIMARY_PILL}>
            Empezar gratis
          </AppLink>
          <AppLink href="/expansiones" onOpen={onExpansions} className={SECONDARY_PILL}>
            Explorar expansiones →
          </AppLink>
        </div>
        <p className="mt-6 text-[13px] leading-normal text-muted">
          Web PWA lista para móvil · App nativa Android e iOS próximamente
        </p>
      </Reveal>
      <Reveal onMount delay={100}>
        <LandingShot file="hero-binder.webp" alt="Una carpeta de Kardexia con el valor total de la colección" priority />
      </Reveal>
    </section>
  )
}
