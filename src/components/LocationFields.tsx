import { useEffect, useState } from 'react'
import { MEXICO_STATES } from '../data/mexicoStates'
import { CONTROL } from '../lib/formStyles'

const OTHER_CITY = '__other__'

/** Estado y municipio de listas fijas. `Otra` abre un campo libre para lo que no esté en el catálogo. */
export function LocationFields({
  state,
  city,
  onState,
  onCity,
}: {
  state: string
  city: string
  onState: (value: string) => void
  onCity: (value: string) => void
}) {
  const [catalog, setCatalog] = useState<Record<string, string> | null>(null)
  const [failed, setFailed] = useState(false)
  const [other, setOther] = useState(false)

  useEffect(() => {
    let live = true
    import('../data/mexicoMunicipalities')
      .then((module) => {
        if (live) setCatalog(module.MUNICIPALITIES)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [])

  const cities = catalog?.[state]?.split('|') ?? []
  const custom = other || failed || (catalog != null && city !== '' && !cities.includes(city))
  const place = state === 'Ciudad de México' ? 'Alcaldía' : 'Ciudad o municipio'

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-muted">
          Estado
          <select
            value={state}
            autoComplete="address-level1"
            onChange={(event) => {
              onState(event.target.value)
              onCity('')
              setOther(false)
            }}
            className={`${CONTROL} h-11`}
          >
            <option value="" disabled>
              Elige tu estado
            </option>
            {MEXICO_STATES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        {failed ? null : (
          <label className="block text-xs text-muted">
            {place}
            <select
              value={custom ? OTHER_CITY : city}
              disabled={!state || !catalog}
              onChange={(event) => {
                const next = event.target.value
                setOther(next === OTHER_CITY)
                onCity(next === OTHER_CITY ? '' : next)
              }}
              className={`${CONTROL} h-11`}
            >
              <option value="" disabled>
                {!state ? 'Primero elige tu estado' : catalog ? 'Elige una opción' : 'Cargando…'}
              </option>
              {cities.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value={OTHER_CITY}>Otra</option>
            </select>
          </label>
        )}
      </div>
      {custom ? (
        <label className="block text-xs text-muted">
          Escribe tu ciudad o municipio
          <input value={city} maxLength={80} onChange={(event) => onCity(event.target.value)} className={`${CONTROL} h-11`} />
        </label>
      ) : null}
    </>
  )
}
