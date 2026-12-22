const PRELOAD_RELOAD_KEY = 'kardexia.preload-reload'
const SW_RELOAD_KEY = 'kardexia.sw-reload'
const UPDATE_CHECK_MS = 60_000

let watchingUpdates = false
let activeRegistration: ServiceWorkerRegistration | null = null

function readFlag(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string) {
  try {
    sessionStorage.setItem(key, '1')
  } catch {
    // Si no hay sessionStorage, igual recargamos una vez en esta carga.
  }
}

function clearFlag(key: string) {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // El siguiente deploy puede volver a marcar la recarga.
  }
}

export function reloadOnce(key: string) {
  if (readFlag(key)) return
  writeFlag(key)
  window.location.reload()
}

function currentRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (activeRegistration) return Promise.resolve(activeRegistration)
  return navigator.serviceWorker.getRegistration()
}

function pingServiceWorkerUpdate() {
  if (!('serviceWorker' in navigator)) return
  if (document.visibilityState === 'hidden') return
  void currentRegistration()
    .then((registration) => registration?.update())
    .catch(() => undefined)
}

function watchServiceWorkerUpdates(registration?: ServiceWorkerRegistration | null) {
  if (!('serviceWorker' in navigator)) return
  if (registration) activeRegistration = registration
  if (watchingUpdates) {
    pingServiceWorkerUpdate()
    return
  }
  watchingUpdates = true

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pingServiceWorkerUpdate()
  })
  window.addEventListener('focus', pingServiceWorkerUpdate)
  window.addEventListener('online', pingServiceWorkerUpdate)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) pingServiceWorkerUpdate()
  })

  window.setInterval(pingServiceWorkerUpdate, UPDATE_CHECK_MS)
  pingServiceWorkerUpdate()
}

export function listenForDeployReloads() {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    reloadOnce(PRELOAD_RELOAD_KEY)
  })

  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller)
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return
      reloadOnce(SW_RELOAD_KEY)
    })
    watchServiceWorkerUpdates()
  }

  window.setTimeout(() => {
    clearFlag(PRELOAD_RELOAD_KEY)
    clearFlag(SW_RELOAD_KEY)
  }, 8000)
}

export function listenForRegisteredServiceWorker(registration: ServiceWorkerRegistration | undefined) {
  watchServiceWorkerUpdates(registration)
}

export function reloadForServiceWorkerUpdate() {
  reloadOnce(SW_RELOAD_KEY)
}
