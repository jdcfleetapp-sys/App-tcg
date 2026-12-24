import { FilterSelect } from '../../components/FilterSelect'
import { cityOptions, DELIVERY_LABELS, stateOptions, type ListingPlace, type PlaceFilter } from './listingFilters'

const DELIVERY_OPTIONS = [['all', 'Todas las entregas'], ...DELIVERY_LABELS] as const

/** Estado, ciudad y tipo de entrega. La ciudad aparece cuando el estado elegido tiene más de una. */
export function PlaceFilters({
  places,
  value,
  onChange,
  hideSingleState = false,
}: {
  places: ListingPlace[]
  /** Ya revisado con `activePlaceFilter`. */
  value: PlaceFilter
  onChange: (value: PlaceFilter) => void
  /** En la página de una tienda, un solo estado no filtra nada. */
  hideSingleState?: boolean
}) {
  const states = stateOptions(places)
  const cities = cityOptions(places, value.state)
  return (
    <>
      {hideSingleState && states.length <= 2 ? null : (
        <FilterSelect label="Estado" value={value.state} options={states} onChange={(state) => onChange({ ...value, state, city: 'all' })} />
      )}
      {cities.length > 2 ? (
        <FilterSelect label="Ciudad" value={value.city} options={cities} onChange={(city) => onChange({ ...value, city })} />
      ) : null}
      <FilterSelect
        label="Tipo de entrega"
        value={value.delivery}
        options={DELIVERY_OPTIONS}
        onChange={(delivery) => onChange({ ...value, delivery })}
      />
    </>
  )
}
