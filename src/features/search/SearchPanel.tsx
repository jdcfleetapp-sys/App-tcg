import { useState, useEffect } from 'react'
import {
  addDefaultCopy,
  changeCardQuantity,
  signInWithGoogle,
  stackForCard,
  useActiveBinder,
} from '../../context/activeBinder'
import { getFxRates, type FxRates } from '../../services/fx'
import { getBilingualSets, searchCards, type BilingualSet, type CardHit } from '../../services/tcgdex'
import { ActiveBinderBar } from '../binders/ActiveBinderBar'
import { QuantityStepper } from '../binders/BinderBody'
import { SetExplorer } from '../sets'
import { CardImage } from './CardImage'

const PAGE_SIZE = 30
let searchMode: 'cartas' | 'expansiones' = 'cartas'

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function setOptionLabel(set: BilingualSet): string {
  const es = set.nameEs.trim()
  const en = set.nameEn.trim()
  if (!es) return en || set.id
  if (!en || fold(es) === fold(en)) return es
  return `${es} · ${en}`
}

export function SearchPanel({
  onOpenCard,
  hint,
  initialQuery = '',
}: {
  onOpenCard: (cardId: string) => void
  hint: string | null
  initialQuery?: string
}) {
  const [mode, setMode] = useState<'cartas' | 'expansiones'>(searchMode)
  const [query, setQuery] = useState(initialQuery)
  const [setId, setSetId] = useState<string | null>(null)
  const [sets, setSets] = useState<BilingualSet[]>([])
  const [hits, setHits] = useState<CardHit[]>([])
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [fx, setFx] = useState<FxRates>({ usdToMxn: 20, eurToMxn: 21.5, source: 'fallback' })

  useEffect(() => {
    let active = true
    void getFxRates().then((rates) => {
      if (active) setFx(rates)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    void getBilingualSets()
      .then((rows) => {
        if (active) setSets(rows)
      })
      .catch(() => {
        if (active) setSets([])
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    setVisible(PAGE_SIZE)
  }, [query, setId])

  useEffect(() => {
    let active = true
    const handle = window.setTimeout(() => {
      const next = query.trim()
      if (!active) return
      if (next.length < 2 && !setId) {
        setHits([])
        setStatus('idle')
        setError(null)
        return
      }

      setStatus('loading')
      setError(null)
      void searchCards(next, setId)
        .then((rows) => {
          if (!active) return
          setHits(rows)
          setStatus('ready')
        })
        .catch((reason: unknown) => {
          if (!active) return
          setHits([])
          setStatus('error')
          setError(reason instanceof Error ? reason.message : 'No pude buscar cartas.')
        })
    }, 350)

    return () => {
      active = false
      window.clearTimeout(handle)
    }
  }, [query, setId])

  const fxLabel =
    fx.source === 'fallback'
      ? `USD ${fx.usdToMxn.toFixed(2)} · EUR ${fx.eurToMxn.toFixed(2)} ref.`
      : `USD ${fx.usdToMxn.toFixed(2)} · EUR ${fx.eurToMxn.toFixed(2)}`

  const shown = hits.slice(0, visible)
  const binder = useActiveBinder()

  return (
    <section aria-label="Buscar cartas">
      <ActiveBinderBar />
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1" role="tablist" aria-label="Buscar o explorar expansiones">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'cartas'}
          onClick={() => {
            searchMode = 'cartas'
            setMode('cartas')
          }}
          className={`rounded-md py-2 font-display text-lg tracking-wide uppercase ${mode === 'cartas' ? 'bg-lime-400 font-semibold text-zinc-950' : 'text-zinc-300'}`}
        >
          Cartas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'expansiones'}
          onClick={() => {
            searchMode = 'expansiones'
            setMode('expansiones')
          }}
          className={`rounded-md py-2 font-display text-lg tracking-wide uppercase ${mode === 'expansiones' ? 'bg-lime-400 font-semibold text-zinc-950' : 'text-zinc-300'}`}
        >
          Expansiones
        </button>
      </div>
      {mode === 'expansiones' ? <SetExplorer onOpenCard={onOpenCard} /> : null}
      {mode === 'cartas' ? (
      <>
      <div className="grid gap-3 border-b border-line py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="card-query">
            Nombre o nombre y número
          </label>
          <input
            id="card-query"
            type="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Charizard 4"
            className="mt-2 w-full border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
          />
        </div>
        <SetCombobox sets={sets} selectedId={setId} onSelect={setSetId} onClear={() => setSetId(null)} />
      </div>
      <p className="border-b border-line py-2 font-mono text-[11px] text-muted">{fxLabel}</p>
      {hint ? <p className="border-b border-line py-2 font-mono text-[11px] text-lime">{hint}</p> : null}

      {status === 'loading' ? <p className="py-3 font-mono text-xs text-muted">Buscando…</p> : null}
      {status === 'error' ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && hits.length === 0 ? (
        <p className="py-3 text-sm text-muted">Sin resultados en español ni en inglés.</p>
      ) : null}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {shown.map((hit) => (
          <li key={hit.id} className="relative border border-line bg-ink">
            <button type="button" onClick={() => onOpenCard(hit.id)} className="block w-full text-left">
              <CardImage
                src={hit.imageUrl}
                fallbackSrc={hit.imageFallbackUrl}
                name={hit.name}
                number={hit.numberLabel}
                className="aspect-[2.5/3.5] w-full object-contain"
              />
              <div className="px-2 py-2 pr-3">
                <p className="truncate font-display text-lg leading-none tracking-wide uppercase">{hit.name}</p>
                <p className="mt-1 font-mono text-[12px] text-lime">{hit.numberLabel || '—'}</p>
                <p className="truncate text-[12px] text-muted">{hit.setName}</p>
              </div>
            </button>
            <QuickCopy
              cardId={hit.id}
              signedIn={Boolean(binder.session)}
              stack={stackForCard(binder.cards, hit.id)}
            />
          </li>
        ))}
      </ul>

      {status === 'ready' && visible < hits.length ? (
        <button
          type="button"
          onClick={() => setVisible((count) => count + PAGE_SIZE)}
          className="mt-3 w-full border border-line py-3 font-display text-lg tracking-wide text-paper uppercase"
        >
          Cargar más
        </button>
      ) : null}
      </>
      ) : null}
    </section>
  )
}

function QuickCopy({
  cardId,
  signedIn,
  stack,
}: {
  cardId: string
  signedIn: boolean
  stack: { id: string; quantity: number } | null
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(task: () => Promise<unknown>) {
    setPending(true)
    setError(null)
    try {
      await task()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude actualizar la carpeta.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="absolute top-1 right-1 z-10">
      {signedIn && stack ? (
        <QuantityStepper
          className="inline-flex items-center border border-line bg-ink"
          quantity={stack.quantity}
          pending={pending}
          onChange={(quantity) => void run(() => changeCardQuantity(stack.id, quantity))}
        />
      ) : (
        <button
          type="button"
          disabled={pending}
          aria-label={signedIn ? 'Agregar a la carpeta activa' : 'Inicia sesión con Google'}
          onClick={() => void run(() => (signedIn ? addDefaultCopy(cardId) : signInWithGoogle()))}
          className="grid h-9 w-9 place-items-center bg-lime font-display text-xl leading-none text-ink"
        >
          +
        </button>
      )}
      {error ? <p className="mt-1 max-w-32 bg-ink px-1 font-mono text-[10px] text-alert">{error}</p> : null}
    </div>
  )
}

function SetCombobox({
  sets,
  selectedId,
  onSelect,
  onClear,
}: {
  sets: BilingualSet[]
  selectedId: string | null
  onSelect: (id: string) => void
  onClear: () => void
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const selected = sets.find((set) => set.id === selectedId) ?? null
  const folded = fold(text.trim())
  const options =
    folded.length === 0
      ? []
      : sets
          .filter(
            (set) =>
              fold(set.nameEs).includes(folded) ||
              fold(set.nameEn).includes(folded) ||
              set.id.toLowerCase().includes(folded),
          )
          .slice(0, 8)

  return (
    <div className="relative">
      <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="set-query">
        Expansión (Set)
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="set-query"
          type="search"
          autoCapitalize="none"
          autoCorrect="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 150)
          }}
          placeholder={selected ? setOptionLabel(selected) : 'Evolutions o Evoluciones'}
          className="w-full border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
        />
        {selectedId ? (
          <button
            type="button"
            onClick={() => {
              onClear()
              setText('')
              setOpen(false)
            }}
            className="shrink-0 border border-line px-3 font-display text-sm tracking-wide text-muted uppercase"
          >
            Quitar
          </button>
        ) : null}
      </div>
      {selected ? <p className="mt-1 truncate font-mono text-[11px] text-lime">{setOptionLabel(selected)}</p> : null}
      {open && options.length > 0 ? (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto border border-line bg-ink">
          {options.map((set) => (
            <li key={set.id}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(set.id)
                  setText('')
                  setOpen(false)
                }}
                className="block w-full px-3 py-2 text-left text-sm text-paper hover:bg-lime hover:text-ink"
              >
                {setOptionLabel(set)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
