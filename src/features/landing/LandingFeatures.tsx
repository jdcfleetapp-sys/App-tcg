import type { ReactNode } from 'react'
import { Reveal } from './Reveal'

const LEVELS = [
  { label: 'Mercado', percent: '100%' },
  { label: 'Trato / Efectivo', percent: '85%' },
  { label: 'Tienda', percent: '115%' },
] as const

function Feature({ id, title, text, delay, className, children }: {
  id?: string
  title: string
  text: string
  delay: number
  className?: string
  children?: ReactNode
}) {
  return (
    <Reveal as="li" id={id} delay={delay} className={`scroll-mt-24 ${className ?? ''}`}>
      <div className="flex h-full flex-col rounded-2xl border border-line bg-surface p-6 transition-[translate,border-color] duration-200 hover:-translate-y-0.5 hover:border-muted/50 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <h3 className="font-display text-lg leading-tight font-semibold tracking-[-0.02em] text-paper">{title}</h3>
        <p className="mt-2 text-[15px] leading-normal text-muted">{text}</p>
        {children}
      </div>
    </Reveal>
  )
}

export function LandingFeatures() {
  return (
    <section id="funciones" aria-labelledby="landing-features" className="mx-auto w-full max-w-7xl scroll-mt-16 px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      <h2 id="landing-features" className="font-display text-3xl leading-[1.12] font-bold tracking-[-0.025em] text-paper sm:text-4xl">
        Todo lo que hace Kardexia
      </h2>
      <ul className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Feature
          delay={0}
          title="Precios LATAM reales"
          text="Referencia híbrida de TCGplayer y Cardmarket, con variantes y cartas gradeadas (PSA, BGS, CGC, TAG y ACE)."
          className="md:col-span-2"
        >
          <dl className="mt-auto grid grid-cols-3 gap-4 pt-6">
            {LEVELS.map((level) => (
              <div key={level.label} className="flex flex-col-reverse justify-end gap-1 border-t border-line pt-3">
                <dt className="text-[13px] leading-snug text-muted">{level.label}</dt>
                <dd className="font-display text-xl font-bold tracking-[-0.025em] text-paper tabular-nums sm:text-2xl">{level.percent}</dd>
              </div>
            ))}
          </dl>
        </Feature>
        <Feature
          delay={60}
          title="Escáner con IA"
          text="Escanea 1 carta o una página completa de carpeta: hasta 12 cartas en una foto con PRO. Detecta idioma y sellos de aniversario."
        />
        <Feature
          delay={120}
          title="Carpetas y Portafolio"
          text="Crea desde Base Set o Master Set, registra cuánto pagaste, importa CSV de Collectr o TCGplayer y comparte tu carpeta en /c/..."
        />
        <Feature
          delay={180}
          title="Calculadora de Cambios"
          text="Compara Yo doy ⇄ Yo recibo con porcentajes independientes, usa Igualar con efectivo y exporta el resumen en PNG."
        />
        <Feature
          delay={240}
          id="mercado"
          title="Mercado México"
          text="Radar de producto cerrado en Amazon MX, con costo por sobre, y tiendas verificadas con contacto directo por WhatsApp."
        />
      </ul>
    </section>
  )
}
