import { useEffect, useId, useRef, type ReactNode } from 'react'
import { CONDITION_MULTIPLIER, LATAM_CEILING } from '../engine/priceEngine'
import { CONDITIONS } from '../lib/conditions'
import { percentText, PRICE_LEVEL_LABEL } from '../lib/priceLevels'

/** Cómo sale cada número de `Referencia de precios`. Debe decir lo mismo que `priceEngine`. */
export function PriceGuideModal({ onClose }: { onClose: () => void }) {
  const titleId = useId()
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const opener = document.activeElement
    close.current?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-4" role="presentation">
      <button type="button" tabIndex={-1} aria-label="Cerrar explicación" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl border border-line bg-surface text-paper shadow-lg"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <h2 id={titleId} className="font-display text-lg leading-tight font-bold tracking-tight">
            Cómo calculamos los precios
          </h2>
          <button ref={close} type="button" onClick={onClose} className="min-h-8 shrink-0 text-sm text-muted hover:text-paper">
            Cerrar
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-4 py-4">
          <Block title="Inglés (EN) y japonés (JP)">
            Precio de mercado de TCGplayer, convertido a pesos con el tipo de cambio del día.
          </Block>
          <Block title="Español (ES-LATAM)">
            Combina {percentText(0.6)} Cardmarket (Europa) y {percentText(0.4)} TCGplayer (EE. UU.), con un máximo del{' '}
            {percentText(LATAM_CEILING)} del precio en inglés. Si solo hay datos de EE. UU., estimamos el {percentText(0.85)} del
            precio en inglés, o el {percentText(0.8)} en comunes e infrecuentes.
          </Block>
          <Block title="Condición">
            <span className="mt-1.5 grid grid-cols-5 gap-1.5">
              {CONDITIONS.map((condition) => (
                <span key={condition} className="rounded-xl border border-line bg-subtle py-1.5 text-center">
                  <span className="block text-[11px] text-muted">{condition}</span>
                  <span className="block text-xs font-semibold whitespace-nowrap text-paper tabular-nums">
                    {percentText(CONDITION_MULTIPLIER[condition])}
                  </span>
                </span>
              ))}
            </span>
          </Block>
          <Block title="Niveles">
            <Level name={PRICE_LEVEL_LABEL.mercado}>Referencia base y cambio parejo, 1 a 1.</Level>
            <Level name={PRICE_LEVEL_LABEL.trato}>Lo habitual al negociar directo o pagar en efectivo.</Level>
            <Level name={PRICE_LEVEL_LABEL.tienda}>Referencia de precio de vitrina.</Level>
          </Block>
          <Block title="Gradeadas">
            Mostramos la mediana de ventas recientes en eBay solo como referencia. En tus carpetas puedes registrar tu propio valor
            estimado.
          </Block>
          <p className="border-t border-line pt-3 text-sm text-paper">
            Son precios de referencia para negociar con piso parejo, no un precio único obligatorio.
          </p>
        </div>
      </div>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-paper">{title}</h3>
      <div className="mt-0.5 text-sm leading-snug text-muted">{children}</div>
    </section>
  )
}

function Level({ name, children }: { name: string; children: ReactNode }) {
  return (
    <p className="mt-1.5">
      <span className="font-semibold text-paper">{name}:</span> {children}
    </p>
  )
}
