import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { CONDITIONS, CONDITION_TONE } from '../../lib/conditions'
import { listMarketListings, type ListingType, type MarketListing } from '../../services/market'
import { variantLabel } from '../../services/cardVariants'
import { ListingDetailModal } from './ListingDetailModal'
import { useMarketIntent } from './marketIntent'

const TYPE_LABEL = { sale: 'Venta', trade: 'Cambio', both: 'Ambos' } as const
const STATUS_LABEL = { active: 'Activa', sold: 'Vendida', expired: 'Vencida', paused: 'Pausada' } as const

export function MarketPanel({ session, onSignIn }: { session: Session | null; onSignIn: () => void }) {
  const { filter, clearFilter, revision } = useMarketIntent()
  const { country } = usePreferences()
  const [mine, setMine] = useState(false)
  const [draft, setDraft] = useState('')
  const [text, setText] = useState('')
  const [listingType, setListingType] = useState<'all' | ListingType>('all')
  const [condition, setCondition] = useState<CardCondition | 'all'>('all')
  const [language, setLanguage] = useState<CardLanguage | 'all'>('all')
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<MarketListing | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    if (mine && !session) {
      setRows([])
      setError(null)
      return
    }
    setError(null)
    void listMarketListings({
      mineUserId: mine ? session?.user.id ?? null : null,
      cardId: filter?.cardId ?? null,
      text,
      listingType,
      condition,
      language,
      countryCode: country,
    })
      .then((next) => {
        if (live) setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar el mercado.')
      })
    return () => {
      live = false
    }
  }, [mine, session, filter, text, listingType, condition, language, revision, reload, country])

  return (
    <section aria-label="Mercado" className="py-3">
      <p className="text-sm text-muted">
        Anuncios de coleccionistas. El precio oficial de Kardexia no se mezcla con estos precios.
      </p>
      <div className="mt-3 inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="Vista del mercado">
        <button
          type="button"
          role="tab"
          aria-selected={!mine}
          onClick={() => setMine(false)}
          className={`min-h-10 touch-manipulation rounded-full px-4 py-1.5 text-sm ${
            !mine ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
          }`}
        >
          Explorar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mine}
          onClick={() => setMine(true)}
          className={`min-h-10 touch-manipulation rounded-full px-4 py-1.5 text-sm ${
            mine ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
          }`}
        >
          Mis publicaciones
        </button>
      </div>

      {filter ? (
        <button
          type="button"
          onClick={clearFilter}
          className="mt-3 rounded-full border border-lime px-3 py-1 font-mono text-[11px] text-lime"
        >
          Filtrando por: {filter.name} ×
        </button>
      ) : null}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          setText(draft.trim())
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Buscar carta"
          aria-label="Buscar en el mercado"
          className="min-w-0 flex-1 border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
        />
        <button type="submit" className="border border-lime px-3 font-display text-sm text-lime uppercase">
          Buscar
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        <FilterSelect
          label="Tipo"
          value={listingType}
          onChange={(value) => setListingType(value as 'all' | ListingType)}
          options={[
            ['all', 'Todos'],
            ['sale', 'Venta'],
            ['trade', 'Cambio'],
            ['both', 'Ambos'],
          ]}
        />
        <FilterSelect
          label="Condición"
          value={condition}
          onChange={(value) => setCondition(value as CardCondition | 'all')}
          options={[['all', 'Todas'], ...CONDITIONS.map((item) => [item, item] as [string, string])]}
        />
        <FilterSelect
          label="Idioma"
          value={language}
          onChange={(value) => setLanguage(value as CardLanguage | 'all')}
          options={[
            ['all', 'Todos'],
            ['ES-LATAM', 'ES-LATAM'],
            ['EN', 'EN'],
            ['JP', 'JP'],
          ]}
        />
      </div>

      {mine && !session ? (
        <div className="py-6">
          <p className="text-sm text-muted">Inicia sesión para ver tus publicaciones.</p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-3 rounded-lg bg-lime! px-3 py-2 font-display text-sm font-bold tracking-wide text-accent-fg uppercase"
          >
            Iniciar sesión con Google
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
      {rows == null ? <p className="py-4 font-mono text-xs text-muted">Cargando mercado…</p> : null}
      {rows && rows.length === 0 && !error && !(mine && !session) ? (
        <p className="py-4 text-sm text-muted">No hay publicaciones con esos filtros.</p>
      ) : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {(rows ?? []).map((listing) => (
          <li key={listing.id}>
            <ListingCard listing={listing} mine={mine} onOpen={() => setSelected(listing)} />
          </li>
        ))}
      </ul>
      {selected ? (
        <ListingDetailModal
          listing={selected}
          mine={mine && selected.userId === session?.user.id}
          onClose={() => setSelected(null)}
          onChanged={() => {
            setSelected(null)
            setRows(null)
            setReload((current) => current + 1)
          }}
        />
      ) : null}
    </section>
  )
}

function ListingCard({
  listing,
  mine,
  onOpen,
}: {
  listing: MarketListing
  mine: boolean
  onOpen: () => void
}) {
  const money = useFormatMoney()
  const thumb = listing.photos[0]?.thumbUrl || listing.officialImageUrl
  const place = [listing.city, listing.state].filter(Boolean).join(', ')
  return (
    <button type="button" onClick={onOpen} className="flex w-full gap-3 border border-line p-2 text-left">
      {thumb ? (
        <img src={thumb} alt="" className="h-24 w-[4.3rem] shrink-0 object-contain" />
      ) : (
        <span className="grid h-24 w-[4.3rem] shrink-0 place-items-center border border-line text-[11px] text-muted">
          Sin foto
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate font-display text-xl leading-none tracking-wide uppercase">{listing.cardName}</span>
        <span className="mt-1 flex items-center gap-2 font-mono text-[11px]">
          <span style={{ color: CONDITION_TONE[listing.condition] }}>{listing.condition}</span>
          <span className="text-muted">{listing.language}</span>
        </span>
        <span className="mt-1 block text-sm">{listing.priceMxn == null ? 'Solo cambio' : money(listing.priceMxn)}</span>
        <span className="mt-1 block truncate text-[12px] text-muted">
          {TYPE_LABEL[listing.listingType]}
          {place ? ` · ${place}` : ''}
          {variantLabel(listing.variant) ? ` · ${variantLabel(listing.variant)}` : ''}
        </span>
        {mine ? (
          <span className="mt-1 block font-mono text-[10px] tracking-wider text-lime uppercase">
            {STATUS_LABEL[listing.status]}
          </span>
        ) : null}
      </span>
    </button>
  )
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly (readonly [string, string])[]
  onChange: (value: string) => void
}) {
  return (
    <label className="text-[11px] tracking-wider text-zinc-400 uppercase">
      {label}
      <select
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 block border border-line bg-ink px-2 py-1 text-sm text-paper"
      >
        {options.map(([id, caption]) => (
          <option key={id} value={id}>
            {caption}
          </option>
        ))}
      </select>
    </label>
  )
}

