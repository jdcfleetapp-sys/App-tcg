/**
 * Vista previa de `/tienda/:slug` para WhatsApp, Facebook, Telegram, X y similares.
 * `vercel.json` manda aquí solo a esos bots; los navegadores reciben la app directamente.
 * Devuelve el mismo `index.html` publicado con otros meta tags, así que también abre la app si llega una persona.
 */
type OgRequest = { query: Record<string, string | string[] | undefined> }

type OgResponse = {
  setHeader: (name: string, value: string) => void
  status: (code: number) => OgResponse
  send: (body: string) => void
}

export type StorePreview = { slug: string; name: string; about: string; city: string; state: string; image: StoreImage | null }

type StoreImage = { url: string; type: string; width: number; height: number }

/**
 * Sale de la configuración y no de las cabeceras de la petición, que cualquiera puede inventar.
 * Vercel define `VERCEL_PROJECT_PRODUCTION_URL` con el dominio de producción del proyecto.
 */
const SITE = (process.env.VITE_PUBLIC_APP_URL?.trim() || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`).replace(/\/+$/, '')
const IMAGE = `${SITE}/brand/kardexia-og.png`
const ABOUT_MAX = 140
const ABOUT_FALLBACK = 'Catálogo disponible de cartas y producto sellado Pokémon TCG en Kardexia.'
/** Los bots esperan pocos segundos: es mejor la vista genérica que ninguna. */
const TIMEOUT_MS = 3000

export default async function handler(req: OgRequest, res: OgResponse) {
  const raw = req.query.slug
  const slug = (Array.isArray(raw) ? raw[0] : raw)?.toLowerCase() ?? ''
  const [index, store] = await Promise.all([loadIndex(), loadStore(slug)])
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // Solo se guarda un minuto la tarjeta completa; una respuesta de respaldo no debe quedarse en el Edge.
  const complete = store !== null && index !== null
  res.setHeader('Cache-Control', complete ? 'public, max-age=0, s-maxage=60, must-revalidate' : 'no-store')
  const html = index ?? FALLBACK_HTML
  res.status(200).send(store ? withStoreTags(html, store) : html)
}

export function withStoreTags(html: string, store: StorePreview): string {
  const title = escapeHtml(`${store.name} — Tienda verificada en Kardexia`)
  const place = [store.city, store.state].filter(Boolean).join(', ')
  const description = escapeHtml([place, shorten(store.about) || ABOUT_FALLBACK].filter(Boolean).join(' · '))
  const url = `${SITE}/tienda/${encodeURIComponent(store.slug)}`
  const image = store.image ?? { url: IMAGE, type: 'image/png', width: 1200, height: 630 }
  const imageUrl = escapeHtml(image.url)
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:site_name" content="Kardexia" />`,
    `<meta property="og:locale" content="es_MX" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${imageUrl}" />`,
    `<meta property="og:image:type" content="${image.type}" />`,
    `<meta property="og:image:width" content="${image.width}" />`,
    `<meta property="og:image:height" content="${image.height}" />`,
    `<meta property="og:image:alt" content="${store.image ? escapeHtml(store.name) : 'Kardexia'}" />`,
    // Un logo cuadrado se ve recortado en la tarjeta grande.
    `<meta name="twitter:card" content="${image.width === image.height ? 'summary' : 'summary_large_image'}" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${imageUrl}" />`,
  ].join('\n    ')
  const clean = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+(?:name|property)="(?:description|og:[^"]*|twitter:[^"]*)"[^>]*>\s*/gi, '')
  // Con función y no con texto: un `$` en el nombre de la tienda no debe interpretarse.
  return clean.replace(/<head[^>]*>/i, (head) => `${head}\n    ${tags}`)
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Una sola línea de hasta 140 caracteres, cortada en palabra completa. */
export function shorten(value: string): string {
  const text = value.replace(/\s+/g, ' ').trim()
  const letters = [...text]
  if (letters.length <= ABOUT_MAX) return text
  const cut = letters.slice(0, ABOUT_MAX - 1).join('')
  const space = cut.lastIndexOf(' ')
  return `${(space > ABOUT_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:·-]+$/, '')}…`
}

/** Banner o, si falta, logo. Solo del bucket propio, con las medidas que genera la app. */
export function storeImage(banner: unknown, logo: unknown, base: string): StoreImage | null {
  const prefix = `${base}/storage/v1/object/public/store-branding/`
  const pick = (value: unknown, width: number, height: number): StoreImage | null => {
    const url = text(value)
    if (!url.startsWith(prefix)) return null
    const file = /^[0-9a-f-]{36}\/[a-zA-Z0-9-]+\.(webp|jpe?g|png)$/.exec(url.slice(prefix.length))
    if (!file) return null
    return { url, type: `image/${file[1] === 'jpg' ? 'jpeg' : file[1]}`, width, height }
  }
  return pick(banner, 1200, 400) ?? pick(logo, 400, 400)
}

/** Solo datos públicos: `get_store` no devuelve nada si la tienda no existe o perdió la verificación. */
async function loadStore(slug: string): Promise<StorePreview | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null
  const base = process.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
  const key = process.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!base || !key) {
    console.error('og-store: faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY')
    return null
  }
  try {
    const response = await fetch(`${base}/rest/v1/rpc/get_store`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`Supabase respondió ${response.status}`)
    const rows = (await response.json()) as Record<string, unknown>[]
    const row = rows[0]
    const name = text(row?.store_name)
    if (!row || !name) return null
    return { slug: text(row.store_slug) || slug, name, about: text(row.about), city: text(row.city), state: text(row.state), image: storeImage(row.store_banner_url, row.store_logo_url, base) }
  } catch (reason) {
    console.error('og-store:', reason instanceof Error ? reason.message : reason)
    return null
  }
}

async function loadIndex(): Promise<string | null> {
  try {
    const response = await fetch(`${SITE}/index.html`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const html = await response.text()
    if (response.ok && /<head[^>]*>/i.test(html)) return html
  } catch (reason) {
    console.error('og-store:', reason instanceof Error ? reason.message : reason)
  }
  return null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

const FALLBACK_HTML = `<!doctype html>
<html lang="es-MX">
  <head>
    <meta charset="UTF-8" />
    <title>Kardexia — Cotiza, escanea e intercambia tus cartas TCG</title>
    <meta name="description" content="Cotiza, escanea e intercambia tus cartas TCG. Precios EN y ES-LATAM en MXN y USD." />
    <meta property="og:title" content="Kardexia — Cotiza, escanea e intercambia tus cartas TCG" />
    <meta property="og:description" content="Cotiza, escanea e intercambia tus cartas TCG. Precios EN y ES-LATAM en MXN y USD." />
    <meta property="og:image" content="${IMAGE}" />
  </head>
  <body><a href="${SITE}">Abrir Kardexia</a></body>
</html>
`
