import { resolveVariantId, variantLabel, type CardVariantPrice } from '../services/cardVariants'

/** Chips con las variantes que existen para la carta. Con una sola, solo dice cuál es. */
export function VariantPicker({
  variants,
  value,
  onChange,
  detail,
}: {
  variants: CardVariantPrice[]
  value: string
  onChange: (id: string) => void
  /** Texto corto junto al nombre, por ejemplo el precio. */
  detail?: (variant: CardVariantPrice) => string
}) {
  const active = resolveVariantId(value, variants)
  // Un registro guardado con una variante que la fuente no lista sigue visible.
  const options = variants.some((variant) => variant.id === active)
    ? variants
    : [{ id: active, tcgUsd: null, cmEur: null }, ...variants]
  if (options.length < 2) return <p className="mt-1 text-sm text-paper">{variantLabel(active)}</p>
  return (
    <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Variante">
      {options.map((variant) => (
        <button
          key={variant.id}
          type="button"
          aria-pressed={active === variant.id}
          onClick={() => onChange(variant.id)}
          className={`rounded-full border px-3 py-1.5 text-xs ${
            active === variant.id
              ? 'border-lime bg-lime font-semibold text-accent-fg'
              : 'border-line bg-subtle text-paper hover:bg-subtle-hover'
          }`}
        >
          {variantLabel(variant.id)}
          {detail ? <span className="ml-1.5 tabular-nums opacity-70">{detail(variant)}</span> : null}
        </button>
      ))}
    </div>
  )
}
