import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { purgeObsoleteCaches } from './lib/appCache'
import { listenForDeployReloads, listenForRegisteredServiceWorker, reloadForServiceWorkerUpdate } from './lib/deployReload'
import './index.css'

purgeObsoleteCaches()
listenForDeployReloads()
registerSW({
  immediate: true,
  onNeedReload: reloadForServiceWorkerUpdate,
  onRegisteredSW(_url, registration) {
    listenForRegisteredServiceWorker(registration)
  },
})

const root = document.getElementById('root')
if (!root) {
  throw new Error('No existe el nodo #root.')
}

void import('./App')
  .then(({ default: App }) => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'No se pudo iniciar la app.'
    root.replaceChildren(document.createTextNode(message))
  })
