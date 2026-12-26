import { ChevronDown } from 'lucide-react'

/** Filtro compacto en forma de pill. La primera opción dice qué filtra: `Todos los tipos`. */
export function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
}) {
  return (
    // Sin la apariencia nativa: cada navegador le pone su propio relleno y descentra el texto.
    <span className="relative inline-flex max-w-full min-w-0">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="h-10 w-full max-w-full min-w-0 cursor-pointer appearance-none truncate rounded-full border border-line bg-surface py-0 pr-9 pl-4 text-sm leading-5 text-paper transition-colors hover:border-muted"
      >
        {options.map(([id, caption]) => (
          <option key={id} value={id}>
            {caption}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted" />
    </span>
  )
}
