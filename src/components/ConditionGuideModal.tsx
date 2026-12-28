import { useEffect, useState } from 'react'
import { CONDITION_GUIDE, CONDITION_TONE } from '../lib/conditions'

const USAGE_STEPS: { title: string; text: string }[] = [
  {
    title: 'Agrega las cartas',
    text: 'Elige “Yo doy” o “Yo recibo”, busca la carta y súmala a ese lado. Puedes cambiar la cantidad o pasarla al otro lado.',
  },
  {
    title: 'Ajusta la condición',
    text: 'La condición (NM, LP, MP…) describe el estado físico de la carta. Es distinta del nivel de trato.',
  },
  {
    title: 'Elige el nivel de trato',
    text: 'El porcentaje aplica a todo el lado: Precio en tienda (115 %), Mercado (100 %), Trato / Efectivo (85 %), Venta a tienda (80 %) y Liquidación / Lote (70 %). Ejemplo: una carta de Mercado MX$ 100 vale MX$ 115 en tienda, MX$ 85 en trato, MX$ 80 si se la vendes a una tienda y MX$ 70 en liquidación.',
  },
  {
    title: 'Balancea la diferencia',
    text: 'Escribe el monto en “+ Efectivo (MXN)” del lado que lo pone, o usa “Igualar con efectivo”. “Trato justo” indica que ambos lados valen casi lo mismo.',
  },
  {
    title: 'Guarda o cierra el trato',
    text: '“Guardar borrador” lo deja para después. “Guardar / Cerrar intercambio” lo manda al Historial, donde puedes compartir el resumen.',
  },
  {
    title: 'Empieza otro',
    text: '“Limpiar” vacía las cartas, el efectivo, el buscador y deja el porcentaje en Mercado (100 %).',
  },
]

/** Con `usage` abre primero la explicación de la calculadora de Cambios. */
export function ConditionGuideModal({
  open,
  onClose,
  usage = false,
}: {
  open: boolean
  onClose: () => void
  usage?: boolean
}) {
  const [tab, setTab] = useState<'usage' | 'condition'>('usage')
  const showUsage = usage && tab === 'usage'

  useEffect(() => {
    if (open) setTab('usage')
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar guía" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="condition-guide-title"
        className="relative z-10 max-h-[85dvh] w-full max-w-md overflow-y-auto border border-line bg-raised px-4 py-4 shadow-lg sm:mx-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="condition-guide-title" className="font-display text-2xl tracking-wide uppercase">
              {usage ? 'Guía de cambios' : 'Guía de condición'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {showUsage
                ? 'Compara lo que das con lo que recibes antes de cerrar el trato.'
                : 'Mira esquinas, bordes, superficie y holo. Así el trato no se cae al recibir la carta.'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="font-display text-sm tracking-wide text-muted uppercase">
            Cerrar
          </button>
        </div>
        {usage ? (
          <div className="mt-4 inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Secciones de la guía">
            {(
              [
                ['usage', 'Cómo funciona'],
                ['condition', 'Condición de cartas'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`min-h-9 rounded-full px-3 py-1.5 text-sm ${
                  tab === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {showUsage ? (
          <ol className="mt-4 space-y-3">
            {USAGE_STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3 border border-line px-3 py-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-lime font-mono text-[12px] font-semibold text-accent-fg">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-paper">{step.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
        <ul className="mt-4 space-y-3">
          {CONDITION_GUIDE.map((item) => (
            <li key={item.id} className="border border-line px-3 py-3">
              <p className="flex items-center gap-2 font-mono text-[12px]">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: CONDITION_TONE[item.id] }}
                />
                <span style={{ color: CONDITION_TONE[item.id] }}>{item.id}</span>
                <span className="text-paper">{item.name}</span>
              </p>
              <p className="mt-1 text-sm text-muted">{item.summary}</p>
            </li>
          ))}
        </ul>
        )}
      </div>
    </div>
  )
}

export function ConditionGuideButton({ onClick, label = 'Guía de condiciones' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="tap relative grid h-6 w-6 place-items-center rounded-full border border-line font-mono text-[12px] text-muted"
    >
      ?
    </button>
  )
}
