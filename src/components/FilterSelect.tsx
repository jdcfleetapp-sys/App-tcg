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
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className="h-10 max-w-full min-w-0 rounded-full border border-line bg-surface px-3 text-sm text-paper transition-colors hover:border-muted"
    >
      {options.map(([id, caption]) => (
        <option key={id} value={id}>
          {caption}
        </option>
      ))}
    </select>
  )
}
