export type AppTabId = 'buscar' | 'expansiones' | 'carpetas' | 'escanear' | 'cambios' | 'mercado'

export function expansionSetId(path = window.location.pathname): string | null {
  const match = /^\/expansiones\/([^/]+)\/?$/.exec(path)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function isExpansionPath(path = window.location.pathname): boolean {
  return path === '/expansiones' || path.startsWith('/expansiones/')
}

export function pathForTab(tab: AppTabId): string {
  if (tab === 'buscar') return '/explorar'
  if (tab === 'expansiones') return '/expansiones'
  return `/${tab}`
}

export function tabFromPath(path = window.location.pathname): AppTabId | null {
  const clean = path.replace(/\/+$/, '') || '/'
  if (clean === '/' || clean === '/explorar') return 'buscar'
  if (isExpansionPath(clean)) return 'expansiones'
  if (clean === '/carpetas') return 'carpetas'
  if (clean === '/escanear') return 'escanear'
  if (clean === '/cambios') return 'cambios'
  if (clean === '/mercado') return 'mercado'
  return null
}

export function writeTabPath(tab: AppTabId, mode: 'push' | 'replace' = 'push') {
  const path = pathForTab(tab)
  if (window.location.pathname === path) return
  const state = { kardexia: tab }
  if (mode === 'replace') history.replaceState(state, '', path)
  else history.pushState(state, '', path)
}
