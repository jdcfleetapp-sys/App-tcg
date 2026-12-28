import { formatMxn } from '../../lib/currency'
import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { FREE_BINDER_LIMIT } from '../../services/binders'
import {
  FREE_DAILY_GRADED,
  FREE_DAILY_SCANS,
  PRO_DAILY_GRADED,
  PRO_DAILY_SCANS,
  PRO_LISTING_LIMIT,
  PRO_PAGE_CARDS,
  PRO_PRICE_MXN,
} from '../../services/subscription'
import { Reveal } from './Reveal'

function B({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-paper">{children}</strong>
}

const QUESTIONS: readonly { question: string; answer: ReactNode }[] = [
  {
    question: '¿Por qué usar Kardexia y no Collectr?',
    answer: (
      <>
        Collectr está pensado para el mercado de Estados Unidos y cotiza en inglés. Kardexia está construido para México y
        Latinoamérica: separa precios reales para cartas en <B>ES-LATAM, EN y Japonés</B>, convierte a 6 monedas LATAM,
        incluye calculadora de cambios con porcentajes independientes y efectivo, radar de producto cerrado en Amazon MX y
        directorio de tiendas verificadas. Además, si ya usas Collectr, puedes importar tu colección en CSV en un clic.
      </>
    ),
  },
  {
    question: '¿De dónde salen los precios de las cartas?',
    answer: (
      <>
        Para cartas sueltas combinamos datos diarios de <B>TCGplayer (vía TCGCSV)</B> y <B>Cardmarket</B>, ajustados con
        referencias reales de venta en México y Latinoamérica para reflejar lo que de verdad se paga en la región. Cada carta
        muestra tres niveles claros: <B>Mercado (100%)</B>, <B>Trato / Efectivo (85%)</B> y <B>Tienda (115%)</B>. Para cartas
        gradeadas (PSA, BGS, CGC, TAG, ACE) consultamos medianas reales de ventas en eBay.
      </>
    ),
  },
  {
    question: '¿Puedo importar mi colección si ya la tengo en otra app?',
    answer: (
      <>
        Sí, y es gratis. Desde Carpetas puedes importar archivos CSV exportados de <B>Collectr, TCGplayer, PriceCharting</B>{' '}
        o pegar una lista de cartas línea por línea. El sistema identifica variantes, idioma y te deja revisar cualquier
        coincidencia antes de guardar.
      </>
    ),
  },
  {
    question: '¿Qué es gratis y qué incluye Kardexia PRO?',
    answer: (
      <>
        La cuenta gratuita incluye cotización en los 3 idiomas y 6 monedas, hasta <B>{FREE_BINDER_LIMIT} carpetas</B> sin
        límite de cartas, <B>{FREE_DAILY_SCANS} escaneos IA al día</B>, calculadora de cambios, watchlist y{' '}
        {FREE_DAILY_GRADED} consultas diarias de gradeadas. <B>Kardexia PRO ({formatMxn(PRO_PRICE_MXN)} al mes)</B> desbloquea
        carpetas ilimitadas, <B>{PRO_DAILY_SCANS} escaneos al día con modo Página de carpeta</B> (hasta {PRO_PAGE_CARDS}{' '}
        cartas en una foto), {PRO_DAILY_GRADED} consultas de gradeadas, {PRO_LISTING_LIMIT} publicaciones para tiendas
        verificadas y exportación de inventario a CSV.
      </>
    ),
  },
  {
    question: '¿Funciona en celular o hay app móvil?',
    answer: (
      <>
        Hoy puedes usar Kardexia desde el navegador de tu celular e instalarla como app (PWA) con acceso directo a la cámara
        para escanear. La app nativa para Android e iOS está en desarrollo y compartirá exactamente tu misma cuenta y
        carpetas.
      </>
    ),
  },
  {
    question: '¿En qué países funciona Kardexia?',
    answer: (
      <>
        El buscador, precios, escáner, carpetas y calculadora de cambios funcionan en toda Latinoamérica con soporte para{' '}
        <B>MXN, USD, ARS, CLP, COP y PEN</B>. La sección de <B>Mercado</B> (radar de ofertas en Amazon MX y tiendas
        verificadas) está disponible actualmente solo en México.
      </>
    ),
  },
]

export function LandingFaq() {
  const baseId = useId()
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  return (
    <section id="faq" aria-labelledby="landing-faq" className="scroll-mt-28 px-4 pb-20 sm:px-6 lg:pb-28">
      <Reveal className="mx-auto max-w-4xl">
        <p className="text-xs font-medium tracking-[0.08em] text-muted">PREGUNTAS FRECUENTES</p>
        <h2 id="landing-faq" className="mt-4 font-display text-3xl leading-[1.12] font-bold tracking-[-0.025em] text-balance text-paper sm:text-4xl">
          Todo lo que necesitas saber.
        </h2>
        <div className="mt-8 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {QUESTIONS.map(({ question, answer }, index) => {
            const open = index === openIndex
            const buttonId = `${baseId}-q${index}`
            const panelId = `${baseId}-a${index}`
            return (
              <div key={question}>
                <h3>
                  <button
                    type="button"
                    id={buttonId}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setOpenIndex(open ? null : index)}
                    className="flex w-full touch-manipulation items-center justify-between gap-4 px-5 py-5 text-left font-display text-base leading-snug font-semibold tracking-[-0.01em] text-paper outline-offset-[-2px] sm:px-6 sm:text-lg"
                  >
                    {question}
                    <ChevronDown
                      size={20}
                      aria-hidden="true"
                      className={`shrink-0 text-muted transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  inert={!open}
                  className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="px-5 pb-6 text-[15px] leading-relaxed text-muted tabular-nums sm:px-6 sm:pr-16">{answer}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </Reveal>
    </section>
  )
}
