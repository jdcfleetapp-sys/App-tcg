import { Reveal } from './Reveal'

const METRICS = [
  { value: '208+', label: 'Expansiones occidentales y catálogo Japonés (JP)' },
  { value: '3 idiomas', label: 'Cotización separada para ES-LATAM, EN y JP' },
  { value: '6 monedas', label: 'MXN, USD, ARS, CLP, COP y PEN' },
  { value: '100% gratis', label: 'Para coleccionar, cotizar e intercambiar' },
] as const

export function LandingMetrics() {
  return (
    <section aria-label="Kardexia en cifras" className="border-y border-line bg-subtle">
      <dl className="mx-auto grid w-full max-w-7xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-10 sm:px-6 lg:px-8 lg:grid-cols-4">
        {METRICS.map((metric, index) => (
          <Reveal key={metric.value} delay={index * 60} className="flex flex-col-reverse justify-end gap-1.5">
            <dt className="text-sm leading-normal text-muted">{metric.label}</dt>
            <dd className="font-display text-xl font-bold tracking-[-0.025em] text-paper tabular-nums sm:text-3xl">
              {metric.value}
            </dd>
          </Reveal>
        ))}
      </dl>
    </section>
  )
}
