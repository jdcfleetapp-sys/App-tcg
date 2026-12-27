import type { Session } from '@supabase/supabase-js'
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/react'
import {
  ArrowLeftRight,
  FolderOpen,
  ScanLine,
  Search,
  Store,
  type LucideIcon,
} from 'lucide-react'
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AuthDialogProvider, useAuthDialog } from './context/authDialog'
import { PreferencesProvider, usePreferences } from './context/PreferencesContext'
import { COUNTRY_OPTIONS } from './lib/geo'
import { legalFromPath, pathForTab, tabFromPath, writeTabPath, type AppTabId, type LegalPageId } from './features/sets/expansionRoute'
import { AppFooter } from './features/legal/AppFooter'
import type { CardLanguage, DisplayCurrency } from './engine/priceEngine'
import { BindersGate } from './features/binders'
import { MarketGate, MarketIntentProvider, useMarketIntent } from './features/market'
import { NewsGate, NotificationBell } from './features/notifications'
import { profileSectionFrom, searchForProfile, type ProfileSection } from './features/profile/profileSection'
import { ScannerGate } from './features/scanner'
import { CardSheet, SearchPanel } from './features/search'
import { readCardPreview, rememberCardPreview, type CardPreview } from './features/search/cardPreview'
import { cardIdFromPath, cardPath, cardQueryFromSearch } from './features/search/cardRoute'
import { TradeGate, TradeProvider, useTrade } from './features/trade'
import { KardexiaLogo } from './components/KardexiaLogo'
import { NotFoundPage } from './components/NotFoundPage'
import { CardIcon } from './components/CardIcon'
import { PageTitle } from './components/PageTitle'
import { ThemeToggle } from './components/ThemeToggle'
import { UpdateNotice } from './components/UpdateNotice'
import { PaidPrompt } from './features/binders/PaidPrompt'
import { lazyPanel, PanelLoading } from './lib/lazyPanel'
import { claimPersonalData, erasePersonalData, onSignedOutElsewhere } from './lib/personalData'
import { mayHaveSession } from './lib/pendingSession'
import { startPasswordRecovery } from './lib/passwordRecovery'
import { plural } from './lib/plural'
import { recoveryLink } from './lib/recoveryLink'
import { storeSlugFromPath } from './lib/storePath'
import { supabase } from './lib/supabase'
import { toggleTheme, useTheme } from './lib/theme'
import { useDismiss } from './lib/useDismiss'
import { accountName } from './lib/accountName'
import { friendlyAuthError } from './lib/authErrors'
import { trustedAvatarUrl } from './lib/trustedAvatar'
import { analyticsUrl } from './lib/webAnalytics'
import { forgetAccountDeleted, wasAccountDeleted } from './services/account'
import { countPendingApplications, getMyProfile, type MyProfile } from './services/profile'

// Explorar y la ficha de carta abren al instante; lo demás se descarga al entrar.
const BindersPanel = lazyPanel(() => import('./features/binders/BindersPanel'), 'BindersPanel')
const PublicBinder = lazyPanel(() => import('./features/binders/PublicBinder'), 'PublicBinder')
const LandingPage = lazyPanel(() => import('./features/landing/LandingPage'), 'LandingPage')
const MarketPanel = lazyPanel(() => import('./features/market/MarketPanel'), 'MarketPanel')
const NewsPanel = lazyPanel(() => import('./features/notifications/NewsPanel'), 'NewsPanel')
const ProfilePanel = lazyPanel(() => import('./features/profile/ProfilePanel'), 'ProfilePanel')
const ScannerPanel = lazyPanel(() => import('./features/scanner/ScannerPanel'), 'ScannerPanel')
const SetExplorer = lazyPanel(() => import('./features/sets/SetExplorer'), 'SetExplorer')
const StorePage = lazyPanel(() => import('./features/store/StorePage'), 'StorePage')
const TradePanel = lazyPanel(() => import('./features/trade/TradePanel'), 'TradePanel')
const PrivacyPage = lazyPanel(() => import('./features/legal/PrivacyPage'), 'PrivacyPage')
const TermsPage = lazyPanel(() => import('./features/legal/TermsPage'), 'TermsPage')

type TabId = AppTabId

startPasswordRecovery()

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

/** Ninguna sección, tienda, carpeta compartida ni página legal tiene esta dirección. */
function isUnknownPath(): boolean {
  const path = window.location.pathname
  return !(
    tabFromPath(path) ||
    cardIdFromPath(path) ||
    storeSlugFromPath(path) ||
    legalFromPath(path) ||
    readShareSlug(path) ||
    recoveryLink(window.location).onPath
  )
}

function previewFromLocation(): CardPreview | null {
  const id = cardIdFromPath()
  if (!id) return null
  const query = cardQueryFromSearch()
  const cached = readCardPreview(id)
  if (cached) {
    return { ...cached, variantId: query.variant ?? cached.variantId, language: query.lang ?? cached.language }
  }
  return {
    id,
    name: '',
    imageUrl: null,
    imageFallbackUrl: null,
    setName: '',
    numberLabel: '',
    rarity: null,
    priceMxn: null,
    variantId: query.variant,
    language: query.lang,
  }
}

function cleanVisit(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = analyticsUrl(event.url)
  return url ? { ...event, url } : null
}

export default function App() {
  return (
    <PreferencesProvider>
      <TradeProvider>
        <AuthDialogProvider>
          <AppShell />
          <PaidPrompt />
          <UpdateNotice />
          {/* En desarrollo cargaría un script de otro dominio; solo cuenta visitas del sitio publicado. */}
          {import.meta.env.PROD ? <Analytics beforeSend={cleanVisit} /> : null}
        </AuthDialogProvider>
      </TradeProvider>
    </PreferencesProvider>
  )
}

function AppShell() {
  const [tab, setTab] = useState<TabId>(() => tabFromPath() ?? 'buscar')
  const [storeSlug, setStoreSlug] = useState<string | null>(() => storeSlugFromPath())
  const [legalPage, setLegalPage] = useState<LegalPageId | null>(() => legalFromPath())
  const [notFound, setNotFound] = useState(isUnknownPath)
  const [keptTabs, setKeptTabs] = useState<ReadonlySet<TabId>>(() => new Set(window.location.pathname === '/' ? [] : [tabFromPath() ?? 'buscar']))
  const tabBeforeScan = useRef<TabId>('buscar')
  const [session, setSession] = useState<Session | null>(null)
  /** Falso hasta leer la sesión guardada: evita mostrar la pantalla de acceso a quien ya entró. */
  const [sessionReady, setSessionReady] = useState(false)
  const [atRoot, setAtRoot] = useState(() => window.location.pathname === '/')
  const [expectSession] = useState(mayHaveSession)
  const [accountDeleted, setAccountDeleted] = useState(wasAccountDeleted)
  const [authError, setAuthError] = useState<string | null>(null)
  const { openAuth } = useAuthDialog()
  const [cardId, setCardId] = useState<string | null>(() => cardIdFromPath())
  const [cardPreview, setCardPreview] = useState<CardPreview | null>(() => previewFromLocation())
  const [cardLanguage, setCardLanguage] = useState<CardLanguage | null>(() => cardQueryFromSearch().lang)
  const returnScroll = useRef<{ path: string; top: number } | null>(null)
  const [cardVariant, setCardVariant] = useState<string | null>(() => cardQueryFromSearch().variant)
  const [openToken, setOpenToken] = useState(0)
  const [ownProfile, setOwnProfile] = useState<MyProfile | null>(null)
  const [profileSection, setProfileSection] = useState<ProfileSection>(() => profileSectionFrom(window.location))
  /** Aumenta cada vez que se pide abrir Watchlist desde otra sección. */
  const [watchlistRequest, setWatchlistRequest] = useState(0)
  const [binderOpen, setBinderOpen] = useState(false)
  const [pendingSellers, setPendingSellers] = useState<number | null>(null)
  /** Cambia al limpiar los datos de la persona: vuelve a montar las secciones para que no los guarden en memoria. */
  const [personalEpoch, setPersonalEpoch] = useState(0)
  const { picking, pendingSide, cardCount, clear: clearTrade } = useTrade()
  const { cardLang, currency, country, marketEnabled, setCardLang, setCurrency, setCountry } = usePreferences()
  const visibleDesktopTabs = desktopTabs.filter((item) => item.id !== 'mercado' || marketEnabled)
  const visibleMobileTabs = tabs.filter((item) => item.id !== 'mercado' || marketEnabled)
  const shareSlug = readShareSlug(window.location.pathname)
  /** `/` sin sesión es la portada. Con una sesión por confirmar se muestra la app, como en `/explorar`. */
  const landing = atRoot && !session && (sessionReady || !expectSession)

  useEffect(() => {
    let active = true

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session)
      })
      .finally(() => {
        if (active) setSessionReady(true)
      })

    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (!next && event !== 'SIGNED_OUT') return
      setSession(next)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => forgetAccountDeleted(), [])

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  }, [])

  useEffect(() => {
    if (!session?.user.id) return
    void supabase.from('profiles').update({ country_code: country }).eq('id', session.user.id)
  }, [session?.user.id, country])

  const userId = session?.user.id ?? null
  const forgetPerson = useCallback(() => {
    clearTrade()
    setPersonalEpoch((value) => value + 1)
  }, [clearTrade])

  useEffect(() => onSignedOutElsewhere(forgetPerson), [forgetPerson])

  useEffect(() => {
    if (userId && claimPersonalData(userId)) forgetPerson()
  }, [userId, forgetPerson])

  const refreshPending = useCallback(() => {
    if (!userId) {
      setPendingSellers(null)
      return
    }
    void countPendingApplications().then(setPendingSellers)
  }, [userId])

  useEffect(() => {
    refreshPending()
  }, [refreshPending])

  useEffect(() => {
    setOwnProfile(null)
    setProfileSection(profileSectionFrom(window.location))
    if (!userId) return
    let active = true
    void getMyProfile(userId)
      .then((profile) => {
        if (active) setOwnProfile(profile)
      })
      .catch(() => {
        // Se quedan la foto y el nombre de la cuenta.
      })
    return () => {
      active = false
    }
  }, [userId])

  useEffect(() => {
    if (tab === 'escanear' || landing) return
    setKeptTabs((current) => {
      if (current.has(tab)) return current
      const next = new Set(current)
      next.add(tab)
      return next
    })
  }, [tab, landing])

  // Con sesión, `/` es Explorar. Reemplaza el paso del historial para que Atrás no regrese a la portada.
  useEffect(() => {
    if (!atRoot || !session) return
    writeTabPath('buscar', 'replace')
    setAtRoot(false)
    window.scrollTo(0, 0)
  }, [atRoot, session])

  useEffect(() => {
    function syncRoute() {
      const unknown = isUnknownPath()
      setAtRoot(window.location.pathname === '/')
      setNotFound(unknown)
      // El escáner ocupa toda la pantalla y taparía el aviso.
      if (unknown) setTab('buscar')
      setLegalPage(legalFromPath())
      setStoreSlug(storeSlugFromPath())
      const fromCard = cardIdFromPath()
      if (fromCard) {
        const query = cardQueryFromSearch()
        setCardId(fromCard)
        setCardPreview(previewFromLocation())
        setCardLanguage(query.lang)
        setCardVariant(query.variant)
        if (!tabFromPath()) setTab('buscar')
        return
      }
      setCardId(null)
      setCardPreview(null)
      setCardLanguage(null)
      setCardVariant(null)
      const next = tabFromPath()
      if (!next) return
      setTab(next)
      if (next === 'perfil') setProfileSection(profileSectionFrom(window.location))
    }
    window.addEventListener('popstate', syncRoute)
    return () => window.removeEventListener('popstate', syncRoute)
  }, [])

  // La ficha abre desde arriba; al cerrarla, la lista vuelve a donde estaba.
  useLayoutEffect(() => {
    if (cardId) return
    const saved = returnScroll.current
    returnScroll.current = null
    if (saved && saved.path === window.location.pathname + window.location.search) {
      window.scrollTo({ top: saved.top, behavior: 'instant' })
    }
  }, [cardId])

  // La sección abierta queda en la dirección, sin sumar pasos al historial: se conserva al recargar y al volver con Atrás.
  useEffect(() => {
    const { pathname, search, hash } = window.location
    if (tab !== 'perfil' || tabFromPath(pathname) !== 'perfil') return
    const next = searchForProfile(search, profileSection)
    if (next !== search) history.replaceState(history.state, '', `${pathname}${next}${hash}`)
  }, [tab, profileSection])

  async function signOut() {
    setAuthError(null)
    const { error } = await supabase.auth.signOut()
    if (error) {
      setAuthError(friendlyAuthError(error))
      return
    }
    erasePersonalData()
    forgetPerson()
  }

  function openCard(id: string, language: CardLanguage | null, preview?: CardPreview | null) {
    if (!cardIdFromPath()) returnScroll.current = { path: window.location.pathname + window.location.search, top: window.scrollY }
    const next = preview ?? readCardPreview(id)
    if (preview) rememberCardPreview(preview)
    const lang = language ?? next?.language ?? cardLang
    const variant = next?.variantId ?? null
    setCardPreview(next)
    setCardLanguage(lang)
    setCardVariant(variant)
    setCardId(id)
    setOpenToken((value) => value + 1)
    const path = cardPath(id, { lang, variant })
    if (history.state?.kardexia === 'card') {
      history.replaceState({ kardexia: 'card', from: history.state.from }, '', path)
    } else {
      history.pushState(
        { kardexia: 'card', from: `${window.location.pathname}${window.location.search}` },
        '',
        path,
      )
    }
  }

  function closeCard() {
    if (history.state?.kardexia === 'card') {
      history.back()
      return
    }
    const fallback = typeof history.state?.from === 'string' ? history.state.from : '/explorar'
    history.replaceState({ kardexia: 'buscar' }, '', fallback.startsWith('/carta/') ? '/explorar' : fallback)
    setCardId(null)
    setCardPreview(null)
    setCardLanguage(null)
    setCardVariant(null)
    const next = tabFromPath()
    if (next) setTab(next)
  }

  function leaveCard() {
    returnScroll.current = null
    if (cardIdFromPath() || history.state?.kardexia === 'card') {
      const from = typeof history.state?.from === 'string' ? history.state.from : pathForTab(tab)
      history.replaceState({ kardexia: tab }, '', from.startsWith('/carta/') ? pathForTab(tab) : from)
    }
    setCardId(null)
    setCardPreview(null)
    setCardLanguage(null)
    setCardVariant(null)
  }

  function openPreview(preview: CardPreview) {
    openCard(preview.id, preview.language ?? cardLang, preview)
  }

  /** `section` solo cuenta para Mi perfil; sin ella se abre la última que se vio. */
  function navigateTab(next: TabId, scroll = true, section = profileSection) {
    leaveCard()
    setTab(next)
    writeTabPath(next)
    if (next === 'perfil') {
      history.replaceState(history.state, '', `${window.location.pathname}${searchForProfile(window.location.search, section)}`)
    }
    window.dispatchEvent(new PopStateEvent('popstate'))
    if (scroll) window.scrollTo(0, 0)
  }

  function openStorePanel() {
    navigateTab('perfil', true, 'vendedor')
  }

  function openScanner() {
    if (tab !== 'escanear') tabBeforeScan.current = tab
    navigateTab('escanear', false)
  }

  /** Abre la ruta de un aviso sin recargar si es una sección, una tienda o una página legal. */
  function openNotice(path: string, kind: string) {
    const { pathname } = new URL(path, window.location.origin)
    if (!tabFromPath(pathname) && !cardIdFromPath(pathname) && !storeSlugFromPath(pathname) && !legalFromPath(pathname)) {
      window.location.assign(path)
      return
    }
    leaveCard()
    history.pushState({}, '', kind === 'seller_review' && pathname === '/perfil' ? `${pathname}${searchForProfile('', 'vendedor')}` : path)
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.scrollTo(0, 0)
  }

  function goExplore() {
    navigateTab('buscar')
  }

  function goExpansions() {
    navigateTab('expansiones')
  }

  const pageLabel = tab === 'perfil' ? 'Perfil' : tab === 'novedades' ? 'Novedades' : (tabs.find((item) => item.id === tab) ?? tabs[0]).label
  const metadata = session?.user.user_metadata as
    | { avatar_url?: string; picture?: string; full_name?: string; name?: string }
    | undefined
  const avatar = ownProfile?.avatarUrl ?? trustedAvatarUrl(metadata?.avatar_url ?? metadata?.picture) ?? undefined
  const displayName = accountName([ownProfile?.displayName, metadata?.full_name, metadata?.name], session?.user.email)
  const isSeller = session != null && ownProfile?.isVerifiedSeller === true
  const inStorePanel = !storeSlug && tab === 'perfil' && profileSection === 'vendedor'
  const initial = (displayName || session?.user.email || '?').slice(0, 1).toUpperCase()
  const tradeHint = picking
    ? pendingSide === 'give'
      ? 'Elige una carta para Yo doy.'
      : 'Elige una carta para Yo recibo.'
    : null

  if (legalPage) {
    return <Suspense fallback={<div className="min-h-dvh bg-ink" />}>{legalPage === 'terminos' ? <TermsPage /> : <PrivacyPage />}</Suspense>
  }

  if (landing) {
    return (
      <Suspense fallback={<div className="min-h-dvh bg-ink" />}>
        <LandingPage
          onExplore={goExplore}
          onExpansions={goExpansions}
          onSignIn={openAuth}
          onPro={() => {
            navigateTab('perfil', true, 'suscripcion')
            openAuth()
          }}
        />
      </Suspense>
    )
  }

  return (
    <MarketIntentProvider
      session={session}
      onBrowse={() => {
        navigateTab('mercado')
      }}
    >
    <div className="min-h-dvh overflow-x-clip bg-ink text-paper">
      <header
        className={`sticky top-0 z-50 border-b border-line bg-raised ${tab === 'escanear' ? 'hidden' : ''}`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="mx-auto flex w-full max-w-[1440px] flex-nowrap items-center gap-1.5 px-2 py-2 sm:gap-3 sm:px-6 xl:px-8">
        <button type="button" onClick={goExplore} className="shrink-0 text-left" aria-label="Ir a Explorar">
          <KardexiaLogo variant="full" />
        </button>
        <nav className="hidden items-center gap-1 md:flex lg:max-xl:gap-0" aria-label="Secciones">
          {visibleDesktopTabs.map((item) => {
            const active = !storeSlug && !notFound && item.id === tab
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateTab(item.id)}
                className={`min-h-10 touch-manipulation rounded-full px-3 py-1 text-sm lg:max-xl:px-2 ${active ? 'font-semibold text-accent-text' : 'text-muted hover:text-paper'}`}
              >
                {item.label}
              </button>
            )
          })}
          {/* Por debajo de 1280 px no cabe: ahí queda en el menú de la cuenta. */}
          {isSeller ? (
            <button
              type="button"
              aria-current={inStorePanel ? 'page' : undefined}
              onClick={openStorePanel}
              className={`hidden min-h-10 touch-manipulation rounded-full px-3 py-1 text-sm whitespace-nowrap xl:block ${inStorePanel ? 'font-semibold text-accent-text' : 'text-muted hover:text-paper'}`}
            >
              Mi tienda
            </button>
          ) : null}
        </nav>
        <div className="ml-auto flex shrink-0 items-center justify-end gap-1 sm:gap-2">
          <CardLanguageToggle value={cardLang} onChange={setCardLang} />
          <HeaderSelect
            label={CARD_LANGUAGE_LABEL}
            heading
            icon={<CardIcon size={15} className="text-accent-text" />}
            value={cardLang}
            options={CARD_LANGUAGES}
            short={cardLang === 'ES-LATAM' ? 'ES' : 'EN'}
            onChange={setCardLang}
            className="lg:hidden"
          />
          <HeaderSelect label="Moneda" value={currency} options={CURRENCIES} onChange={setCurrency} />
          <ThemeToggle className={session ? 'hidden lg:grid' : 'grid'} />
          {shareSlug ? (
            <a href="/" className="hidden min-h-10 items-center border border-line px-2 py-1 font-display text-sm tracking-wide uppercase sm:inline-flex">
              Inicio
            </a>
          ) : null}
          {session ? (
            <NotificationBell
              key={session.user.id}
              userId={session.user.id}
              accountCreatedAt={session.user.created_at}
              onOpenPath={openNotice}
            />
          ) : null}
          {session ? (
            <UserMenu
              avatar={avatar}
              initial={initial}
              name={displayName}
              email={session.user.email ?? ''}
              pending={pendingSellers ?? 0}
              onProfile={() => {
                // Con acceso propio a la tienda, «Mi perfil» siempre lleva al perfil.
                navigateTab('perfil', true, isSeller && profileSection === 'vendedor' ? 'resumen' : profileSection)
              }}
              onStore={isSeller ? openStorePanel : null}
              onSignOut={() => void signOut()}
            />
          ) : (
              <button
                type="button"
                onClick={openAuth}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-lime px-2.5 py-1 font-display text-[12px] font-bold tracking-tight whitespace-nowrap text-accent-fg touch-manipulation sm:px-3 sm:text-[13px]"
              >
                <span className="sm:hidden lg:max-xl:inline">Entrar</span>
                <span className="hidden sm:inline lg:max-xl:hidden">Iniciar sesión</span>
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

      {accountDeleted ? (
        <div className="border-b border-line bg-subtle">
          <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
            <p role="status" className="text-sm text-paper">
              Tu cuenta y sus datos se eliminaron.
            </p>
            <button type="button" onClick={() => setAccountDeleted(false)} className="min-h-9 text-sm text-accent-text hover:underline">
              Entendido
            </button>
          </div>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-[1440px] px-4 pb-[calc(10.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-10 lg:px-8">
        {shareSlug ? (
          <Suspense fallback={<PanelLoading label="Cargando carpeta…" />}>
            <PublicBinder slug={shareSlug} />
          </Suspense>
        ) : storeSlug ? (
          <Suspense fallback={<PanelLoading label="Cargando tienda…" />}>
            <StorePage slug={storeSlug} />
          </Suspense>
        ) : notFound ? (
          <NotFoundPage onExplore={goExplore} />
        ) : (
          <>
            {cardId && tab !== 'escanear' ? (
              <CardSheet
                key={`${cardId}:${openToken}`}
                cardId={cardId}
                preview={cardPreview}
                initialLanguage={cardLanguage}
                initialVariant={cardVariant}
                session={session}
                onSignIn={openAuth}
                onClose={closeCard}
              />
            ) : null}
            {tab === 'escanear' ? null : (
              <div key={personalEpoch} hidden={Boolean(cardId)}>
                {tab === 'buscar' || tab === 'expansiones' ? (
                  <div className="mt-3 flex md:hidden">
                    <div className="inline-flex rounded-full border border-line bg-surface p-0.5 dark:bg-subtle" role="tablist" aria-label="Explorar o expansiones">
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
                ) : tab === 'carpetas' && session && binderOpen ? null : (
                <div className="border-b border-line py-4">
                  <PageTitle>{pageLabel}</PageTitle>
                </div>
                )}
                {keptTabs.has('buscar') ? (
                  <div hidden={tab !== 'buscar'}>
                    <SearchPanel
                      hint={tradeHint}
                      visible={!cardId && tab === 'buscar'}
                      onOpenCard={openPreview}
                    />
                  </div>
                ) : null}
                {keptTabs.has('expansiones') ? (
                  <div hidden={tab !== 'expansiones'}>
                    <Suspense fallback={<PanelLoading label="Cargando expansiones…" />}>
                      <SetExplorer onOpenCard={openPreview} />
                    </Suspense>
                  </div>
                ) : null}
                {tab === 'carpetas' && !session ? (
                  sessionReady ? (
                    <BindersGate onSignIn={openAuth} onExplore={goExplore} />
                  ) : (
                    <p className="py-4 text-sm text-muted">Cargando carpetas…</p>
                  )
                ) : session && keptTabs.has('carpetas') ? (
                  <div hidden={tab !== 'carpetas'}>
                    <Suspense fallback={<PanelLoading label="Cargando carpetas…" />}>
                      <BindersPanel onOpenCard={openPreview} watchlistRequest={watchlistRequest} onBinderOpen={setBinderOpen} />
                    </Suspense>
                  </div>
                ) : null}
                {tab === 'cambios' && !session ? (
                  sessionReady ? (
                    <TradeGate onSignIn={openAuth} onExplore={goExplore} />
                  ) : (
                    <p className="py-4 text-sm text-muted">Cargando cambios…</p>
                  )
                ) : session && keptTabs.has('cambios') ? (
                  <div hidden={tab !== 'cambios'}>
                    <Suspense fallback={<PanelLoading label="Cargando cambios…" />}>
                      <TradePanel session={session} />
                    </Suspense>
                  </div>
                ) : null}
                {tab === 'mercado' && !marketEnabled ? (
                  <MarketUnavailable country={country} onCountry={setCountry} />
                ) : tab === 'mercado' && !session ? (
                  sessionReady ? (
                    <MarketGate onSignIn={openAuth} onExplore={goExplore} />
                  ) : (
                    <p className="py-4 text-sm text-muted">Cargando mercado…</p>
                  )
                ) : session && keptTabs.has('mercado') ? (
                  <div hidden={tab !== 'mercado'}>
                    <Suspense fallback={<PanelLoading label="Cargando mercado…" />}>
                      <MarketPanel session={session} onSeller={openStorePanel} />
                    </Suspense>
                  </div>
                ) : null}
                {tab !== 'novedades' ? null : session ? (
                  <Suspense fallback={<PanelLoading label="Cargando novedades…" />}>
                    <NewsPanel userId={session.user.id} accountCreatedAt={session.user.created_at} onOpenPath={openNotice} />
                  </Suspense>
                ) : sessionReady ? (
                  <NewsGate onSignIn={openAuth} onExplore={goExplore} />
                ) : (
                  <p className="py-4 text-sm text-muted">Cargando novedades…</p>
                )}
                {keptTabs.has('perfil') ? (
                  <div hidden={tab !== 'perfil'}>
                    <ProfileTab
                      session={session}
                      visible={tab === 'perfil' && !cardId}
                      section={profileSection}
                      onSection={setProfileSection}
                      pending={pendingSellers}
                      onPending={refreshPending}
                      onProfile={setOwnProfile}
                      onSignIn={openAuth}
                      onSignOut={() => void signOut()}
                      onGo={(next) => navigateTab(next)}
                      onScan={openScanner}
                      onWatchlist={() => {
                        setWatchlistRequest((value) => value + 1)
                        navigateTab('carpetas')
                      }}
                      onOpenCard={openPreview}
                    />
                  </div>
                ) : null}
              </div>
            )}
          </>
        )}
      </main>

      {shareSlug || tab === 'escanear' ? null : <AppFooter />}

      {!shareSlug && tab === 'escanear' && !session && sessionReady ? (
        <ScannerGate onSignIn={openAuth} onClose={() => navigateTab(tabBeforeScan.current, false)} />
      ) : null}
      {!shareSlug && tab === 'escanear' && session ? (
        <Suspense fallback={<div className="fixed inset-0 z-[70] grid place-items-center bg-ink"><PanelLoading label="Abriendo escáner…" /></div>}>
          <ScannerPanel
            onClose={() => navigateTab(tabBeforeScan.current, false)}
            onOpenCard={(id, language, preview) => openCard(id, language, preview)}
          />
        </Suspense>
      ) : null}
      {!shareSlug && tab === 'escanear' && cardId ? (
        <div className="fixed inset-0 z-[80] overflow-y-auto bg-ink pb-[calc(10.5rem+env(safe-area-inset-bottom))]">
          <CardSheet
            key={`${cardId}:${openToken}`}
            cardId={cardId}
            preview={cardPreview}
            initialLanguage={cardLanguage}
            initialVariant={cardVariant}
            session={session}
            onSignIn={openAuth}
            onClose={closeCard}
          />
        </div>
      ) : null}

      {shareSlug ? null : (
        <nav
          aria-label="Secciones"
          className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-raised md:hidden ${tab === 'escanear' ? 'hidden' : ''}`}
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <ul className={`mx-auto grid max-w-md items-end ${visibleMobileTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-5'}`}>
            {visibleMobileTabs.map((item) => {
              const Icon = item.icon
              const active = !storeSlug && !notFound && (item.id === tab || (item.id === 'buscar' && tab === 'expansiones'))
              const center = item.id === 'escanear'
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (item.id === 'escanear') openScanner()
                      else navigateTab(item.id)
                    }}
                    className={
                      center
                        ? 'flex min-h-11 w-full touch-manipulation flex-col items-center gap-1 px-1 pb-2'
                        : 'flex min-h-11 w-full touch-manipulation flex-col items-center gap-1 px-1 py-2'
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
                      {item.id === 'cambios' && session && cardCount > 0 ? (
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

/** Vive aparte para poder usar el contexto de Mercado, que AppShell provee. */
function ProfileTab({
  onPending,
  ...props
}: {
  session: Session | null
  visible: boolean
  section: ProfileSection
  onSection: (section: ProfileSection) => void
  pending: number | null
  onPending: () => void
  onProfile: (profile: MyProfile) => void
  onSignIn: () => void
  onSignOut: () => void
  onGo: (tab: 'carpetas' | 'cambios' | 'mercado') => void
  onScan: () => void
  onWatchlist: () => void
  onOpenCard: (preview: CardPreview) => void
}) {
  const { refreshSeller } = useMarketIntent()
  const { visible } = props

  useEffect(() => {
    if (!visible) return
    onPending()
    refreshSeller()
  }, [visible, onPending, refreshSeller])

  return (
    <Suspense fallback={<PanelLoading label="Cargando perfil…" />}>
      <ProfilePanel
        {...props}
        onSellerChange={() => {
          onPending()
          refreshSeller()
        }}
      />
    </Suspense>
  )
}

const CURRENCIES = ['MXN', 'USD', 'ARS', 'CLP', 'COP', 'PEN'] as const satisfies readonly DisplayCurrency[]

const CARD_LANGUAGES = ['ES-LATAM', 'EN'] as const satisfies readonly CardLanguage[]
const CARD_LANGUAGE_LABEL = 'Idioma de la carta'

/** Lista compacta de la barra superior. `heading` escribe la etiqueta sobre las opciones. */
function HeaderSelect<T extends string>({
  label,
  heading = false,
  icon,
  value,
  options,
  short = value,
  onChange,
  className = '',
}: {
  label: string
  heading?: boolean
  icon?: ReactNode
  value: T
  options: readonly T[]
  short?: string
  onChange: (value: T) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useDismiss<HTMLDivElement>(open, () => setOpen(false))

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${value}`}
        title={label}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-10 shrink-0 touch-manipulation items-center gap-1 rounded-lg border border-line bg-subtle px-2 py-1 font-display text-[12px] tracking-wide text-paper uppercase hover:bg-subtle-hover sm:px-2.5"
      >
        {icon}
        {short}
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-1 min-w-[6.5rem] rounded-lg border border-line bg-surface py-1 shadow-lg">
          {heading ? <p className="px-3 pt-1.5 pb-1 text-xs whitespace-nowrap text-muted">{label}</p> : null}
          <ul role="listbox" aria-label={label}>
            {options.map((option) => {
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
                    className={`flex min-h-10 w-full items-center px-3 text-left font-display text-[12px] tracking-wide uppercase lg:min-h-8 ${
                      active ? 'font-bold text-accent-text' : 'text-paper hover:text-accent-text'
                    }`}
                  >
                    {option}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Cápsula de escritorio: ícono, etiqueta y las dos opciones. Por debajo de 1024 px la reemplaza `HeaderSelect`. */
function CardLanguageToggle({ value, onChange }: { value: CardLanguage; onChange: (value: (typeof CARD_LANGUAGES)[number]) => void }) {
  return (
    <div
      role="group"
      aria-label={CARD_LANGUAGE_LABEL}
      title={CARD_LANGUAGE_LABEL}
      className="hidden h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-subtle pr-[3px] pl-3 lg:flex dark:bg-surface"
    >
      <CardIcon size={16} className="shrink-0 text-accent-text" />
      <span aria-hidden="true" className="text-xs whitespace-nowrap text-muted lg:max-xl:text-[11px]">
        Idioma carta
      </span>
      <span className="ml-0.5 flex rounded-full border border-line bg-raised p-px">
        {CARD_LANGUAGES.map((option) => {
          const active = option === value
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={`h-7 touch-manipulation rounded-full px-2.5 lg:max-xl:px-2 font-display text-[12px] tracking-wide whitespace-nowrap ${
                active ? 'bg-lime font-bold text-accent-fg' : 'font-medium text-muted hover:text-paper'
              }`}
            >
              {option}
            </button>
          )
        })}
      </span>
    </div>
  )
}

function MarketUnavailable({ country, onCountry }: { country: string; onCountry: (country: string) => void }) {
  return (
    <section className="mx-auto max-w-lg py-16 text-center">
      <p className="font-display text-2xl font-bold tracking-tight text-paper">
        Mercado Kardexia está disponible actualmente en México. Próximamente en tu país.
      </p>
      <label className="mt-6 inline-flex flex-col items-center gap-2 text-sm text-muted">
        País
        <select
          aria-label="País"
          value={COUNTRY_OPTIONS.some((item) => item.code === country) ? country : 'MX'}
          onChange={(event) => onCountry(event.target.value)}
          className="h-10 rounded-lg border border-line bg-subtle px-3 text-sm text-paper"
        >
          {COUNTRY_OPTIONS.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}

function UserMenu({
  avatar,
  initial,
  name,
  email,
  pending,
  onProfile,
  onStore,
  onSignOut,
}: {
  avatar?: string
  initial: string
  name: string
  email: string
  pending: number
  onProfile: () => void
  /** Solo para vendedores verificados. */
  onStore: (() => void) | null
  onSignOut: () => void
}) {
  const [open, setOpen] = useState(false)
  const light = useTheme() === 'light'
  const rootRef = useDismiss<HTMLDivElement>(open, () => setOpen(false))

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={pending > 0 ? `Cuenta, ${plural(pending, 'solicitud', 'solicitudes')} por revisar` : 'Cuenta'}
        onClick={() => setOpen((current) => !current)}
        className="grid h-10 w-10 touch-manipulation place-items-center overflow-hidden rounded-full border border-line bg-subtle"
      >
        {avatar ? (
          <img src={avatar} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="font-mono text-xs text-accent-text">{initial}</span>
        )}
      </button>
      {pending > 0 ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 -right-1 min-w-4 rounded-full bg-lime px-1 text-center font-mono text-[10px] leading-4 font-bold text-accent-fg"
        >
          {pending > 9 ? '9+' : pending}
        </span>
      ) : null}
      {open ? (
        <div
          role="menu"
          aria-label="Cuenta"
          className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-line bg-surface p-2 shadow-lg"
        >
          <div className="border-b border-line px-2 py-2">
            <p className="truncate text-sm font-semibold text-paper" title={name}>{name}</p>
            {email ? <p className="truncate text-xs text-muted" title={email}>{email}</p> : null}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onProfile()
            }}
            className="mt-1 flex min-h-10 w-full touch-manipulation items-center justify-between rounded-lg px-2 text-left text-sm font-semibold text-paper hover:bg-subtle"
          >
            Mi perfil
            {pending > 0 ? (
              <span className="text-xs font-normal text-accent-text">
                {pending} {pending === 1 ? 'solicitud' : 'solicitudes'}
              </span>
            ) : null}
          </button>
          {onStore ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onStore()
              }}
              className="flex min-h-10 w-full touch-manipulation items-center rounded-lg px-2 text-left text-sm text-paper hover:bg-subtle"
            >
              Mi tienda
            </button>
          ) : null}
          {/* En pantallas chicas la campana ocupa el lugar del botón de tema. */}
          <button
            type="button"
            role="menuitem"
            onClick={toggleTheme}
            className="flex min-h-10 w-full touch-manipulation items-center rounded-lg px-2 text-left text-sm text-paper hover:bg-subtle lg:hidden"
          >
            {light ? 'Usar modo oscuro' : 'Usar modo claro'}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onSignOut()
            }}
            className="flex min-h-10 w-full touch-manipulation items-center rounded-lg px-2 text-left text-sm text-paper hover:bg-subtle"
          >
            Cerrar sesión
          </button>
        </div>
      ) : null}
    </div>
  )
}
