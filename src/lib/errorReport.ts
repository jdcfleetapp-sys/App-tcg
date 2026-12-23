/**
 * Reporte de errores a Sentry sin su SDK: una petición por error, solo si existe `VITE_SENTRY_DSN`.
 * No envía cuenta, correo ni datos de la página; de la dirección solo va la ruta.
 */
const MAX_PER_VISIT = 5
const seen = new Set<string>()

type Target = { endpoint: string }

function readTarget(): Target | null {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim()
  if (!dsn) return null
  try {
    const url = new URL(dsn)
    const project = url.pathname.replace(/^\/+/, '')
    if (!url.username || !project) return null
    return { endpoint: `${url.protocol}//${url.host}/api/${project}/envelope/?sentry_version=7&sentry_key=${url.username}` }
  } catch {
    return null
  }
}

const target = readTarget()

function clean(value: string): string {
  return value.replace(/[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi, '[correo]').replace(/([?#])\S*/g, '$1…').slice(0, 500)
}

/** Líneas de Chrome (`at fn (url:1:2)`) y de Safari o Firefox (`fn@url:1:2`). Sentry las pide de la más externa a la interna. */
function frames(stack: string) {
  return stack
    .split('\n')
    .map((line) => /^\s*(?:at )?(?:(.*?)(?: \(|@))?(https?:\/\/[^\s)]+?):(\d+):(\d+)\)?$/.exec(line))
    .filter((match) => match !== null)
    .slice(0, 30)
    .map((match) => ({ function: match[1] || '?', filename: match[2], lineno: Number(match[3]), colno: Number(match[4]), in_app: true }))
    .reverse()
}

export function reportError(reason: unknown): void {
  if (!target) return
  try {
    const error = reason instanceof Error ? reason : new Error(String(reason))
    const key = `${error.name}:${error.message}`
    if (seen.has(key) || seen.size >= MAX_PER_VISIT) return
    seen.add(key)
    const id = crypto.randomUUID().replace(/-/g, '')
    const event = {
      event_id: id,
      timestamp: Date.now() / 1000,
      platform: 'javascript',
      level: 'error',
      release: __BUILD_ID__,
      environment: import.meta.env.MODE,
      request: { url: `${window.location.origin}${window.location.pathname}`, headers: { 'User-Agent': navigator.userAgent } },
      exception: { values: [{ type: error.name, value: clean(error.message), stacktrace: { frames: frames(error.stack ?? '') } }] },
    }
    const body = [{ event_id: id, sent_at: new Date().toISOString() }, { type: 'event' }, event]
      .map((part) => JSON.stringify(part))
      .join('\n')
    void fetch(target.endpoint, { method: 'POST', body, keepalive: true, credentials: 'omit', referrerPolicy: 'origin' }).catch(() => undefined)
  } catch {
    // Reportar un error nunca debe causar otro.
  }
}

export function listenForErrors(): void {
  if (!target) return
  window.addEventListener('error', (event) => {
    if (event.error) reportError(event.error)
  })
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason))
}
