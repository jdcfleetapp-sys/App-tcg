/** Filtro de sí o no, con la misma altura que los selectores. */
export function FilterToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-sm text-paper transition-colors hover:border-muted">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-accent-text"
      />
      {label}
    </label>
  )
}
