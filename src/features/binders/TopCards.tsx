import type { ReactNode } from 'react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { gradeBadge } from '../../lib/grading'
import { variantLabel } from '../../services/cardVariants'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import type { PricedBinderLine } from './binderPricing'

export function previewFromLine(line: PricedBinderLine): CardPreview {
  return {
    id: line.cardId,
    name: line.name,
    imageUrl: line.imageUrl,
    imageFallbackUrl: null,
    setName: line.setName,
    numberLabel: line.numberLabel,
    rarity: null,
    priceMxn: line.intercambio,
    variantId: line.variant,
    language: line.language,
  }
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 rounded-full border border-line bg-subtle px-2 py-0.5 text-[11px] leading-4 text-muted tabular-nums">
      {children}
    </span>
  )
}

/** Tarjeta «Más valiosas», igual en Perfil y en cada carpeta. */
export function TopCards({
  lines,
  heading: Heading = 'h3',
  compact = false,
  className = '',
  onOpenCard,
}: {
  /** Ya ordenadas por valor total. */
  lines: PricedBinderLine[]
  heading?: 'h2' | 'h3'
  /** Para una columna angosta: renglones más bajos. */
  compact?: boolean
  className?: string
  onOpenCard?: (preview: CardPreview) => void
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-surface p-4 ${compact ? '' : 'sm:p-5'} ${className}`}>
      <Heading className="font-display text-lg font-semibold tracking-tight text-paper">Más valiosas</Heading>
      {lines.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Todavía no hay valores para ordenar.</p>
      ) : (
        <ol className="mt-1 divide-y divide-line">
          {lines.map((line, index) => (
            <li key={line.id}>
              {onOpenCard ? (
                <button
                  type="button"
                  onClick={() => onOpenCard(previewFromLine(line))}
                  className="group w-full touch-manipulation text-left"
                >
                  <TopRow line={line} position={index + 1} compact={compact} />
                </button>
              ) : (
                <TopRow line={line} position={index + 1} compact={compact} />
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** En `compact`, lo que no cabe junto al precio se oculta en vez de encimarse. */
function TopRow({ line, position, compact }: { line: PricedBinderLine; position: number; compact: boolean }) {
  const money = useFormatMoney()
  const price = line.intercambio ?? 0
  return (
    <span className={`flex items-center gap-3 ${compact ? 'py-2' : 'py-3 sm:gap-4'}`}>
      <span className="w-3 shrink-0 text-center text-xs text-muted tabular-nums">{position}</span>
      <CardImage
        src={line.imageUrl}
        fallbackSrc={null}
        name={line.name}
        number={line.numberLabel}
        compact
        className={`${compact ? 'h-14 w-10' : 'h-16 w-[46px]'} shrink-0 rounded-md object-cover`}
      />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-semibold text-paper transition-colors group-hover:text-accent-text ${compact ? '' : 'sm:text-base'}`}>
          {line.name}
        </span>
        <span className={`flex min-w-0 flex-wrap items-center gap-1 ${compact ? 'mt-1 h-[22px] overflow-hidden' : 'mt-1.5 sm:flex-nowrap sm:gap-1.5'}`}>
          <Chip>{variantLabel(line.variant)}</Chip>
          <Chip>{gradeBadge(line.gradingCompany, line.grade) ?? line.condition}</Chip>
          {line.quantity > 1 ? <Chip>×{line.quantity}</Chip> : null}
          {line.setName ? <span className="min-w-0 truncate pl-0.5 text-xs text-muted">{line.setName}</span> : null}
          {line.numberLabel ? <span className="shrink-0 text-xs text-muted tabular-nums">{line.numberLabel}</span> : null}
        </span>
      </span>
      <span className="shrink-0 text-right whitespace-nowrap tabular-nums">
        <span className={`block text-base font-bold text-paper ${compact ? '' : 'sm:text-lg'}`}>{money(price * line.quantity)}</span>
        {line.quantity > 1 ? <span className="block text-xs text-muted">{money(price)} c/u</span> : null}
        {line.gradedAsRaw ? <span className="block text-xs text-muted">{compact ? 'como raw' : 'valuada como raw'}</span> : null}
      </span>
    </span>
  )
}
