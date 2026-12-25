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
  onOpenCard,
}: {
  /** Ya ordenadas por valor total. */
  lines: PricedBinderLine[]
  heading?: 'h2' | 'h3'
  onOpenCard?: (preview: CardPreview) => void
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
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
                  <TopRow line={line} position={index + 1} />
                </button>
              ) : (
                <TopRow line={line} position={index + 1} />
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function TopRow({ line, position }: { line: PricedBinderLine; position: number }) {
  const money = useFormatMoney()
  const price = line.intercambio ?? 0
  return (
    <span className="flex items-center gap-3 py-3 sm:gap-4">
      <span className="w-3 shrink-0 text-center text-xs text-muted tabular-nums">{position}</span>
      <CardImage
        src={line.imageUrl}
        fallbackSrc={null}
        name={line.name}
        number={line.numberLabel}
        compact
        className="h-16 w-[46px] shrink-0 rounded-md object-cover"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-paper transition-colors group-hover:text-accent-text sm:text-base">
          {line.name}
        </span>
        <span className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1 sm:flex-nowrap sm:gap-1.5">
          <Chip>{variantLabel(line.variant)}</Chip>
          <Chip>{gradeBadge(line.gradingCompany, line.grade) ?? line.condition}</Chip>
          {line.quantity > 1 ? <Chip>×{line.quantity}</Chip> : null}
          {line.setName ? <span className="hidden min-w-0 truncate pl-0.5 text-xs text-muted sm:block">{line.setName}</span> : null}
        </span>
      </span>
      <span className="shrink-0 text-right whitespace-nowrap tabular-nums">
        <span className="block text-base font-bold text-paper sm:text-lg">{money(price * line.quantity)}</span>
        {line.quantity > 1 ? <span className="block text-xs text-muted">{money(price)} c/u</span> : null}
        {line.gradedAsRaw ? <span className="block text-xs text-muted">valuada como raw</span> : null}
      </span>
    </span>
  )
}
