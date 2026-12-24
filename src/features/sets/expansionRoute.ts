export type AppTabId = 'buscar' | 'expansiones' | 'carpetas' | 'escanear' | 'cambios' | 'mercado' | 'perfil' | 'novedades'

export type ExpansionCatalog = 'western' | 'jp'

export function expansionCatalog(path = window.location.pathname): ExpansionCatalog {
  return /^\/expansiones\/jp(?:\/|$)/.test(path) ? 'jp' : 'western'
}

export function expansionSetId(path = window.location.pathname): string | null {
  const jp = /^\/expansiones\/jp\/([^/]+)\/?$/.exec(path)
  const western = /^\/expansiones\/([^/]+)\/?$/.exec(path)
  const match = jp ?? (western && western[1] !== 'jp' ? western : null)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function expansionSetPath(setId: string, catalog: ExpansionCatalog = 'western'): string {
  const encoded = encodeURIComponent(setId)
  return catalog === 'jp' ? `/expansiones/jp/${encoded}` : `/expansiones/${encoded}`
}

export function expansionListPath(catalog: ExpansionCatalog = 'western'): string {
  return catalog === 'jp' ? '/expansiones/jp' : '/expansiones'
}

export function isExpansionPath(path = window.location.pathname): boolean {
  return path === '/expansiones' || path.startsWith('/expansiones/')
}

export function pathForTab(tab: AppTabId): string {
  if (tab === 'buscar') return '/explorar'
  if (tab === 'expansiones') return '/expansiones'
  return `/${tab}`
}

export type LegalPageId = 'terminos' | 'privacidad'

export function legalFromPath(path = window.location.pathname): LegalPageId | null {
  const clean = path.replace(/\/+$/, '') || '/'
  if (clean === '/terminos') return 'terminos'
  if (clean === '/privacidad') return 'privacidad'
  return null
}

export function tabFromPath(path = window.location.pathname): AppTabId | null {
  const clean = path.replace(/\/+$/, '') || '/'
  if (clean === '/' || clean === '/explorar') return 'buscar'
  if (isExpansionPath(clean)) return 'expansiones'
  if (clean === '/carpetas') return 'carpetas'
  if (clean === '/escanear') return 'escanear'
  if (clean === '/cambios') return 'cambios'
  if (clean === '/mercado') return 'mercado'
  if (clean === '/perfil') return 'perfil'
  if (clean === '/novedades') return 'novedades'
  return null
}

export function writeTabPath(tab: AppTabId, mode: 'push' | 'replace' = 'push') {
  const path = pathForTab(tab)
  if (window.location.pathname === path) return
  const state = { kardexia: tab }
  if (mode === 'replace') history.replaceState(state, '', path)
  else history.pushState(state, '', path)
}
