import type { Session } from '@supabase/supabase-js'
import {
  ArrowLeftRight,
  FolderOpen,
  ScanLine,
  Search,
  Store,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PreferencesProvider, usePreferences } from './context/PreferencesContext'
import type { CardLanguage, DisplayCurrency } from './engine/priceEngine'
import { BindersPanel, PublicBinder } from './features/binders'
import { MarketIntentProvider, MarketPanel } from './features/market'
import { ScannerPanel } from './features/scanner'
import { CardSheet, SearchPanel } from './features/search'
import { TradePanel, TradeProvider, useTrade } from './features/trade'
import { supabase } from './lib/supabase'

type TabId = 'buscar' | 'carpetas' | 'escanear' | 'cambios' | 'mercado'

const tabs: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'buscar', label: 'Buscar', icon: Search },
  { id: 'carpetas', label: 'Carpetas', icon: FolderOpen },
  { id: 'escanear', label: 'Escanear', icon: ScanLine },
  { id: 'cambios', label: 'Cambios', icon: ArrowLeftRight },
  { id: 'mercado', label: 'Mercado', icon: Store },
]

function readShareSlug(path: string): string | null {
  const match = /^\/c\/([^/]+)\/?$/.exec(path)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export default function App() {
  return (
    <PreferencesProvider>
      <TradeProvider>
        <AppShell />
      </TradeProvider>
    </PreferencesProvider>
  )
}

function AppShell() {
  const [tab, setTab] = useState<TabId>('buscar')
  const tabBeforeScan = useRef<TabId>('buscar')
  const [session, setSession] = useState<Session | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [cardId, setCardId] = useState<string | null>(null)
  const [cardLanguage, setCardLanguage] = useState<CardLanguage | null>(null)
  const [openToken, setOpenToken] = useState(0)
  const [catalogQuery, setCatalogQuery] = useState('')
  const { picking, pendingSide, cardCount } = useTrade()
  const { cardLang, currency, setCardLang, setCurrency } = usePreferences()
  const shareSlug = readShareSlug(window.location.pathname)

  useEffect(() => {
    let active = true

    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session)
    })

    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  async function signIn() {
    setAuthError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) setAuthError(error.message)
  }

  async function signOut() {
    setAuthError(null)
    const { error } = await supabase.auth.signOut()
    if (error) setAuthError(error.message)
  }

  function openCard(id: string, language: CardLanguage | null) {
    setCardLanguage(language)
    setCardId(id)
    setOpenToken((value) => value + 1)
  }

  const current = tabs.find((item) => item.id === tab) ?? tabs[0]
  const metadata = session?.user.user_metadata as
    | { avatar_url?: string; picture?: string }
    | undefined
  const avatar = metadata?.avatar_url ?? metadata?.picture
  const initial = (session?.user.email ?? '?').slice(0, 1).toUpperCase()
  const tradeHint = picking
    ? pendingSide === 'give'
      ? 'Elige una carta para Yo doy.'
      : 'Elige una carta para Yo recibo.'
    : null

  return (
    <MarketIntentProvider
      session={session}
      onSignIn={() => void signIn()}
      onBrowse={() => {
        setCardId(null)
        setTab('mercado')
      }}
    >
    <div className="min-h-dvh bg-ink text-paper">
      <header className="sticky top-0 z-50 border-b border-line bg-ink">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2">
        <div className="min-w-0">
          <p className="truncate font-display text-[26px] leading-none tracking-wide uppercase">
            Tracker TCG
          </p>
          <p className="mt-1 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
            {cardLang} · {currency}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <PillToggle
            label="Idioma"
            value={cardLang}
            options={['ES-LATAM', 'EN']}
            onChange={setCardLang}
          />
          <CurrencySelect value={currency} onChange={setCurrency} />
          {shareSlug ? (
            <a href="/" className="border border-line px-2 py-1 font-display text-sm tracking-wide uppercase">
              Inicio
            </a>
          ) : null}
          {session ? (
            <>
              {avatar ? (
                <img src={avatar} alt="" className="h-8 w-8 border border-line object-cover" />
              ) : (
                <span className="grid h-8 w-8 place-items-center border border-lime font-mono text-xs text-lime">
                  {initial}
                </span>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="border border-line px-2 py-1 font-display text-sm tracking-wide uppercase"
              >
                Cerrar sesión
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void signIn()}
              className="max-w-[11.5rem] shrink-0 border border-lime bg-lime px-2 py-1.5 text-center font-display text-[15px] leading-[1.05] tracking-wide text-ink uppercase"
            >
              Iniciar sesión con Google
            </button>
          )}
        </div>
        </div>
      </header>

      {authError ? (
        <p className="border-b border-alert px-4 py-2 font-mono text-xs text-alert" role="alert">
          {authError}
        </p>
      ) : null}

      <main className="mx-auto max-w-5xl px-4 pb-36">
        {shareSlug ? (
          <PublicBinder slug={shareSlug} />
        ) : cardId && tab !== 'escanear' ? (
          <CardSheet
            key={`${cardId}:${openToken}`}
            cardId={cardId}
            initialLanguage={cardLanguage}
            session={session}
            onSignIn={() => void signIn()}
            onClose={() => setCardId(null)}
          />
        ) : tab === 'escanear' ? null : (
          <>
            <div className="border-b border-line py-3">
              <h1 className="font-display text-3xl leading-none tracking-wide uppercase">{current.label}</h1>
            </div>
            {tab === 'buscar' ? (
              <SearchPanel
                key={catalogQuery || 'buscar'}
                hint={tradeHint}
                initialQuery={catalogQuery}
                onOpenCard={(id) => openCard(id, null)}
              />
            ) : null}
            {tab === 'carpetas' ? <BindersPanel session={session} onSignIn={() => void signIn()} /> : null}
            {tab === 'cambios' ? <TradePanel session={session} onSignIn={() => void signIn()} /> : null}
            {tab === 'mercado' ? <MarketPanel session={session} onSignIn={() => void signIn()} /> : null}
          </>
        )}
      </main>

      {!shareSlug && tab === 'escanear' ? (
        <ScannerPanel
          onClose={() => setTab(tabBeforeScan.current)}
          onOpenCard={(id, language) => openCard(id, language)}
          onSearchCatalog={(query) => {
            setCatalogQuery(query)
            setCardId(null)
            setTab('buscar')
          }}
        />
      ) : null}
      {!shareSlug && tab === 'escanear' && cardId ? (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-ink pb-36">
          <CardSheet
            key={`${cardId}:${openToken}`}
            cardId={cardId}
            initialLanguage={cardLanguage}
            session={session}
            onSignIn={() => void signIn()}
            onClose={() => setCardId(null)}
          />
        </div>
      ) : null}

      {shareSlug ? null : (
        <nav
          aria-label="Secciones"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <ul className="mx-auto grid max-w-md grid-cols-5 items-end">
            {tabs.map((item) => {
              const Icon = item.icon
              const active = item.id === tab
              const center = item.id === 'escanear'
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (item.id === 'escanear' && tab !== 'escanear') tabBeforeScan.current = tab
                      setCardId(null)
                      setTab(item.id)
                    }}
                    className={
                      center
                        ? 'flex w-full flex-col items-center gap-1 px-1 pb-2'
                        : 'flex w-full flex-col items-center gap-1 px-1 py-2'
                    }
                  >
                    <span
                      className={
                        center
                          ? `relative grid h-14 w-14 -mt-7 place-items-center border border-ink ${
                              active ? 'bg-paper text-ink' : 'bg-lime text-ink'
                            }`
                          : `relative ${active ? 'text-lime' : 'text-muted'}`
                      }
                    >
                      <Icon size={center ? 26 : 22} strokeWidth={2.25} aria-hidden="true" />
                      {item.id === 'cambios' && cardCount > 0 ? (
                        <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-lime px-1 text-center font-mono text-[10px] leading-4 font-bold text-ink">
                          {cardCount > 99 ? '99+' : cardCount}
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={`font-display text-[12px] tracking-wider uppercase ${
                        active || center ? 'text-lime' : 'text-muted'
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}

    </div>
    </MarketIntentProvider>
  )
}

const CURRENCIES = ['MXN', 'USD'] as const satisfies readonly DisplayCurrency[]

function CurrencySelect({
  value,
  onChange,
}: {
  value: DisplayCurrency
  onChange: (value: DisplayCurrency) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Moneda ${value}`}
        onClick={() => setOpen((current) => !current)}
        className="flex items-center gap-1 rounded-lg border! border-zinc-700! bg-zinc-900! px-2.5 py-1 font-display text-[12px] tracking-wide text-paper uppercase"
      >
        {value}
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label="Moneda"
          className="absolute right-0 z-50 mt-1 min-w-[5.5rem] rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-lg"
        >
          {CURRENCIES.map((option) => {
            const active = option === value
            return (
              <li key={option}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option)
                    setOpen(false)
                  }}
                  className={`block w-full px-3 py-1.5 text-left font-display text-[12px] tracking-wide uppercase ${
                    active ? 'text-lime' : 'text-paper hover:text-lime'
                  }`}
                >
                  {option}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

function PillToggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly T[]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden border border-line">
      {options.map((option) => {
        const active = option === value
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className="px-2 py-1 font-display text-[12px] tracking-wide uppercase"
            style={
              active
                ? { backgroundColor: '#dff25a', color: '#101410', fontWeight: 700 }
                : { backgroundColor: '#101410', color: '#8b978c', fontWeight: 500 }
            }
          >
            {option}
          </button>
        )
      })}
    </div>
  )
}
