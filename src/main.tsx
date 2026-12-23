import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { ErrorBoundary, ErrorScreen } from './components/ErrorBoundary'
import { purgeObsoleteCaches } from './lib/appCache'
import { restoreReturnPath } from './lib/authReturn'
import { checkForNewVersion, listenForDeployReloads } from './lib/deployReload'
import { listenForErrors, reportError } from './lib/errorReport'
import './index.css'

listenForErrors()
restoreReturnPath()
purgeObsoleteCaches()
listenForDeployReloads()
registerSW({
  immediate: true,
  // Sin esto el plugin recarga por su cuenta y puede borrar un formulario a medias.
  onNeedReload: () => void checkForNewVersion(),
})

const root = document.getElementById('root')
if (!root) {
  throw new Error('No existe el nodo #root.')
}

const app = createRoot(root)

void import('./App')
  .then(({ default: App }) => {
    app.render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    )
  })
  .catch((error: unknown) => {
    reportError(error)
    app.render(<ErrorScreen />)
  })
