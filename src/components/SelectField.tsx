import { ChevronDown } from 'lucide-react'
import { CONTROL } from '../lib/formStyles'

/** Lista desplegable con el aspecto de los demás campos. `select-clean` da el mismo estilo a las opciones donde el navegador lo permite. */
export function SelectField({
  id,
  value,
  options,
  onChange,
}: {
  id: string
  value: string
  options: readonly (readonly [string, string])[]
  onChange: (value: string) => void
}) {
  return (
    <span className="relative block">
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={`select-clean h-11 cursor-pointer appearance-none pr-10 ${CONTROL}`}>
        {options.map(([option, label]) => (
          <option key={option} value={option}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted" />
    </span>
  )
}
