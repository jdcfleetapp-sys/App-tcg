import { useEffect, useId, useRef, type ReactNode } from 'react'
import { PRICE_GUIDE } from '@kardexia/shared/pricing/priceGuide'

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
            {PRICE_GUIDE.title}
          </h2>
          <button ref={close} type="button" onClick={onClose} className="tap relative min-h-8 shrink-0 text-sm text-muted hover:text-paper">
            Cerrar
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-4 py-4">
          {PRICE_GUIDE.sources.map((source) => (
            <Block key={source.title} title={source.title}>
              {source.text}
            </Block>
          ))}
          <Block title={PRICE_GUIDE.conditionTitle}>
            <span className="mt-1.5 grid grid-cols-5 gap-1.5">
              {PRICE_GUIDE.conditions.map(({ condition, share }) => (
                <span key={condition} className="rounded-xl border border-line bg-subtle py-1.5 text-center">
                  <span className="block text-[11px] text-muted">{condition}</span>
                  <span className="block text-xs font-semibold whitespace-nowrap text-paper tabular-nums">{share}</span>
                </span>
              ))}
            </span>
          </Block>
          <Block title={PRICE_GUIDE.levelsTitle}>
            {PRICE_GUIDE.levels.map((level) => (
              <Level key={level.name} name={level.name}>
                {level.text}
              </Level>
            ))}
          </Block>
          <Block title={PRICE_GUIDE.graded.title}>{PRICE_GUIDE.graded.text}</Block>
          <p className="border-t border-line pt-3 text-sm text-paper">{PRICE_GUIDE.footer}</p>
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
