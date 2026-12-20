import type { Session } from '@supabase/supabase-js'
import {
  ArrowLeftRight,
  FolderOpen,
  Moon,
  ScanLine,
  Search,
  Store,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AuthDialogProvider, useAuthDialog } from './context/authDialog'
import { PreferencesProvider, usePreferences } from './context/PreferencesContext'
import { isExpansionPath } from './features/sets/expansionRoute'
import type { CardLanguage, DisplayCurrency } from './engine/priceEngine'
import { BindersPanel, PublicBinder } from './features/binders'
import { MarketIntentProvider, MarketPanel } from './features/market'
import { ScannerPanel } from './features/scanner'
import { CardSheet, SearchPanel } from './features/search'
import { readCardPreview, rememberCardPreview, type CardPreview } from './features/search/cardPreview'
import { SetExplorer } from './features/sets'
import { TradePanel, TradeProvider, useTrade } from './features/trade'
import { KardexiaLogo } from './components/KardexiaLogo'
import { clearCatalogCaches } from './lib/appCache'
import { supabase } from './lib/supabase'

type TabId = 'buscar' | 'expansiones' | 'carpetas' | 'escanear' | 'cambios' | 'mercado'

const tabs: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'buscar', label: 'Explorar', icon: Search },
  { id: 'carpetas', label: 'Carpetas', icon: FolderOpen },
  { id: 'escanear', label: 'Escanear', icon: ScanLine },
  { id: 'cambios', label: 'Cambios', icon: ArrowLeftRight },
  { id: 'mercado', label: 'Mercado', icon: Store },
]

const desktopTabs: { id: TabId; label: string }[] = [
  { id: 'buscar', label: 'Explorar' },
  { id: 'expansiones', label: 'Expansiones' },
  { id: 'carpetas', label: 'Carpetas' },
  { id: 'cambios', label: 'Cambios' },
  { id: 'mercado', label: 'Mercado' },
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
        <AuthDialogProvider>
          <AppShell />
        </AuthDialogProvider>
      </TradeProvider>
    </PreferencesProvider>
  )
}

function AppShell() {
  const [tab, setTab] = useState<TabId>(() => (isExpansionPath() ? 'expansiones' : 'buscar'))
  const tabBeforeScan = useRef<TabId>('buscar')
  const [session, setSession] = useState<Session | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const { openAuth } = useAuthDialog()
  const [cardId, setCardId] = useState<string | null>(null)
  const [cardPreview, setCardPreview] = useState<CardPreview | null>(null)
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

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  }, [])

  useEffect(() => {
    function syncRoute() {
      if (history.state?.kardexia !== 'card') {
        setCardId(null)
        setCardPreview(null)
      }
      if (isExpansionPath()) {
        setTab('expansiones')
        setCardId(null)
        setCardPreview(null)
        return
      }
      if (window.location.pathname === '/') {
        setTab((current) => (current === 'expansiones' ? 'buscar' : current))
        setCardId(null)
        setCardPreview(null)
      }
    }
    window.addEventListener('popstate', syncRoute)
    return () => window.removeEventListener('popstate', syncRoute)
  }, [])

  async function signOut() {
    setAuthError(null)
    const { error } = await supabase.auth.signOut()
    if (error) setAuthError(error.message)
  }

  function openCard(id: string, language: CardLanguage | null, preview?: CardPreview | null) {
    const next = preview ?? readCardPreview(id)
    if (preview) rememberCardPreview(preview)
    setCardPreview(next)
    setCardLanguage(language)
    setCardId(id)
    setOpenToken((value) => value + 1)
    if (history.state?.kardexia !== 'card') {
      history.pushState({ kardexia: 'card' }, '', window.location.href)
    }
  }

  function closeCard() {
    if (history.state?.kardexia === 'card') {
      history.back()
      return
    }
    setCardId(null)
    setCardPreview(null)
  }

  function leaveCard() {
    if (history.state?.kardexia === 'card') {
      history.replaceState({ kardexia: 'home' }, '', window.location.href)
    }
    setCardId(null)
    setCardPreview(null)
  }

  function openPreview(preview: CardPreview) {
    openCard(preview.id, null, preview)
  }

  function goExplore() {
    leaveCard()
    setTab('buscar')
    if (window.location.pathname !== '/') {
      history.pushState({ kardexia: 'home' }, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
  }

  function goExpansions() {
    leaveCard()
    setTab('expansiones')
    if (window.location.pathname !== '/expansiones') {
      history.pushState({ kardexia: 'sets' }, '', '/expansiones')
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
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
      onSignIn={openAuth}
        onBrowse={() => {
        leaveCard()
        setTab('mercado')
      }}
    >
    <div className="min-h-dvh bg-ink text-paper">
      <header className="sticky top-0 z-50 border-b border-line bg-ink">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6 lg:px-8">
        <KardexiaLogo variant="full" className="min-w-0" />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Secciones">
          {desktopTabs.map((item) => {
            const active = item.id === tab
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'buscar') {
                    goExplore()
                    return
                  }
                  if (item.id === 'expansiones') {
                    goExpansions()
                    return
                  }
                  leaveCard()
                  setTab(item.id)
                }}
                className={`rounded-full px-3 py-1 text-sm ${active ? 'font-semibold text-accent-text' : 'text-muted hover:text-paper'}`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center justify-end gap-2">
          <button
            type="button"
            title="Escanear"
            onClick={() => {
              if (tab !== 'escanear') tabBeforeScan.current = tab
              leaveCard()
              setTab('escanear')
            }}
            className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-sm md:inline-flex ${
              tab === 'escanear' ? 'border-accent-text text-accent-text' : 'border-line text-muted hover:text-paper'
            }`}
          >
            <ScanLine size={16} aria-hidden="true" />
            Escanear
          </button>
          <PillToggle
            label="Idioma"
            value={cardLang}
            options={['ES-LATAM', 'EN']}
            onChange={setCardLang}
          />
          <CurrencySelect value={currency} onChange={setCurrency} />
          <ThemeToggle />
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
              onClick={openAuth}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-lime px-3 py-1 font-display text-[13px] font-bold tracking-tight whitespace-nowrap text-accent-fg"
            >
              Iniciar sesión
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

      <main className="mx-auto w-full max-w-[1440px] px-4 pb-28 sm:px-6 md:pb-10 lg:px-8">
        {shareSlug ? (
          <PublicBinder slug={shareSlug} />
        ) : (
          <>
            {cardId && tab !== 'escanear' ? (
              <CardSheet
                key={`${cardId}:${openToken}`}
                cardId={cardId}
                preview={cardPreview}
                initialLanguage={cardLanguage}
                session={session}
                onSignIn={openAuth}
                onClose={closeCard}
              />
            ) : null}
            {tab === 'escanear' ? null : (
              <div hidden={Boolean(cardId)}>
                {tab === 'buscar' || tab === 'expansiones' ? (
                  <div className="mt-3 flex md:hidden">
                    <div className="inline-flex rounded-full border border-line bg-subtle p-0.5" role="tablist" aria-label="Explorar o expansiones">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'buscar'}
                        onClick={goExplore}
                        className={`rounded-full px-3 py-1 text-sm ${tab === 'buscar' ? 'bg-lime font-semibold text-accent-fg' : 'text-paper'}`}
                      >
                        Explorar
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'expansiones'}
                        onClick={goExpansions}
                        className={`rounded-full px-3 py-1 text-sm ${tab === 'expansiones' ? 'bg-lime font-semibold text-accent-fg' : 'text-paper'}`}
                      >
                        Expansiones
                      </button>
                    </div>
                  </div>
                ) : (
                <div className="border-b border-line py-3">
                  <h1 className="font-display text-3xl leading-none tracking-wide uppercase">{current.label}</h1>
                </div>
                )}
                {tab === 'buscar' ? (
                  <SearchPanel
                    key={catalogQuery || 'buscar'}
                    hint={tradeHint}
                    initialQuery={catalogQuery}
                    visible={!cardId}
                    onOpenCard={openPreview}
                  />
                ) : null}
                {tab === 'expansiones' ? <SetExplorer onOpenCard={openPreview} /> : null}
                {tab === 'carpetas' ? (
                  <BindersPanel session={session} onSignIn={openAuth} onOpenCard={openPreview} />
                ) : null}
                {tab === 'cambios' ? <TradePanel session={session} onSignIn={openAuth} /> : null}
                {tab === 'mercado' ? <MarketPanel session={session} onSignIn={openAuth} /> : null}
              </div>
            )}
          </>
        )}
      </main>

      {shareSlug ? null : (
        <p className="mx-auto w-full max-w-[1440px] px-4 pb-24 text-center sm:px-6 md:pb-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              clearCatalogCaches()
              window.location.reload()
            }}
            className="text-xs text-muted hover:text-paper"
          >
            Actualizar datos
          </button>
        </p>
      )}

      {!shareSlug && tab === 'escanear' ? (
        <ScannerPanel
          onClose={() => setTab(tabBeforeScan.current)}
          onOpenCard={(id, language, preview) => openCard(id, language, preview)}
            onSearchCatalog={(query) => {
            setCatalogQuery(query)
            setCardId(null)
            setCardPreview(null)
            setTab('buscar')
          }}
        />
      ) : null}
      {!shareSlug && tab === 'escanear' && cardId ? (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-ink pb-36">
          <CardSheet
            key={`${cardId}:${openToken}`}
            cardId={cardId}
            preview={cardPreview}
            initialLanguage={cardLanguage}
            session={session}
            onSignIn={openAuth}
            onClose={closeCard}
          />
        </div>
      ) : null}

      {shareSlug ? null : (
        <nav
          aria-label="Secciones"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink md:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <ul className="mx-auto grid max-w-md grid-cols-5 items-end">
            {tabs.map((item) => {
              const Icon = item.icon
              const active = item.id === tab || (item.id === 'buscar' && tab === 'expansiones')
              const center = item.id === 'escanear'
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (item.id === 'escanear' && tab !== 'escanear') tabBeforeScan.current = tab
                      if (item.id === 'buscar') {
                        goExplore()
                        return
                      }
                      leaveCard()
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
                          ? `relative grid h-14 w-14 -mt-7 place-items-center border border-accent-fg bg-lime text-accent-fg ${
                              active ? 'ring-2 ring-accent-text' : ''
                            }`
                          : `relative ${active ? 'text-lime' : 'text-muted'}`
                      }
                    >
                      <Icon size={center ? 26 : 22} strokeWidth={2.25} aria-hidden="true" />
                      {item.id === 'cambios' && cardCount > 0 ? (
                        <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-lime px-1 text-center font-mono text-[10px] leading-4 font-bold text-accent-fg">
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
        className="flex items-center gap-1 rounded-lg border border-line bg-subtle px-2.5 py-1 font-display text-[12px] tracking-wide text-paper uppercase hover:bg-subtle-hover"
      >
        {value}
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label="Moneda"
          className="absolute right-0 z-50 mt-1 min-w-[5.5rem] rounded-lg border border-line bg-subtle py-1 shadow-lg"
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

function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  )

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('app-tcg.theme', next)
    } catch {
      // El navegador puede bloquear localStorage.
    }
    setTheme(next)
  }

  const light = theme === 'light'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={light ? 'Usar modo oscuro' : 'Usar modo claro'}
      className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-subtle text-paper hover:bg-subtle-hover"
    >
      {light ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
    </button>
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
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-lg border border-line">
      {options.map((option) => {
        const active = option === value
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`px-2.5 py-1 font-display text-[12px] tracking-wide uppercase ${
              active ? 'bg-lime font-bold text-accent-fg' : 'bg-subtle font-medium text-paper hover:bg-subtle-hover'
            }`}
          >
            {option}
          </button>
        )
      })}
    </div>
  )
}
