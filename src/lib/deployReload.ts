/**
 * Detecta despliegues nuevos comparando el `buildId` del bundle con `/version.json`.
 * Recarga sola únicamente si la persona aún no ha tocado nada; si no, `UpdateNotice` avisa
 * para no perder un formulario a medias. Como máximo hay una recarga automática por versión.
 */
const RELOADED_KEY = 'kardexia.reloaded-for'
const PRELOAD_KEY = 'kardexia.preload-reload'
const CHECK_MS = 5 * 60_000

let newVersion: string | null = null
let touched = false
let checking = false
const listeners = new Set<() => void>()

/** Falso si ya se recargó por esto o si no hay dónde anotarlo: sin registro podría repetirse sin fin. */
function claimReload(key: string, value: string): boolean {
  try {
    if (sessionStorage.getItem(key) === value) return false
    sessionStorage.setItem(key, value)
    return sessionStorage.getItem(key) === value
  } catch {
    return false
  }
}

async function readServerBuild(): Promise<string | null> {
  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!response.ok) return null
    const data = (await response.json()) as { buildId?: unknown } | null
    return typeof data?.buildId === 'string' && data.buildId ? data.buildId : null
  } catch {
    return null
  }
}

export async function checkForNewVersion() {
  if (!import.meta.env.PROD || checking || document.visibilityState === 'hidden') return
  checking = true
  const server = await readServerBuild()
  checking = false
  if (!server) return

  const next = server === __BUILD_ID__ ? null : server
  if (next && !touched && claimReload(RELOADED_KEY, next)) {
    window.location.reload()
    return
  }
  if (next === newVersion) return
  newVersion = next
  for (const listener of listeners) listener()
}

export function subscribeToNewVersion(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function hasNewVersion(): boolean {
  return newVersion !== null
}

export function listenForDeployReloads() {
  // Un archivo del bundle viejo que ya no existe en el servidor: se intenta una vez por versión.
  window.addEventListener('vite:preloadError', (event) => {
    if (!claimReload(PRELOAD_KEY, __BUILD_ID__)) return
    event.preventDefault()
    window.location.reload()
  })

  const markTouched = () => {
    touched = true
  }
  for (const type of ['pointerdown', 'keydown', 'input']) {
    window.addEventListener(type, markTouched, { capture: true, once: true, passive: true })
  }

  const check = () => void checkForNewVersion()
  document.addEventListener('visibilitychange', check)
  window.addEventListener('focus', check)
  window.addEventListener('online', check)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) check()
  })
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', check)
  window.setInterval(check, CHECK_MS)
  check()
}
