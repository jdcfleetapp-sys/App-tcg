import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const MODELS = ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite']
const MAX_IMAGE_CHARS = 1_500_000
const DAILY_LIMIT = 40

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

const PROMPT = [
  'Identifica la carta de la foto. Responde solo JSON con estas llaves:',
  'game: "pokemon" si es una carta de Pokémon TCG. Si es otro juego, "other".',
  'name: nombre impreso, sin el número.',
  'localId: número de coleccionista (el de la izquierda en 25/198), como texto y sin ceros a la izquierda si es numérico.',
  'setTotal: total del set (el de la derecha) o null.',
  'language: "es" si el texto está en español, "en" si está en inglés, "other" en otro caso.',
  'Si no es Pokémon TCG, game debe ser "other".',
].join('\n')

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    game: { type: 'STRING' },
    name: { type: 'STRING' },
    localId: { type: 'STRING' },
    setTotal: { type: 'INTEGER', nullable: true },
    language: { type: 'STRING' },
  },
  required: ['game', 'name', 'localId', 'language'],
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  const key = Deno.env.get('GEMINI_API_KEY')?.trim()
  if (!key) {
    return json(
      {
        error: 'El lector de cartas todavía no está disponible. Falta configurar el servicio de visión.',
      },
      503,
    )
  }

  let image = ''
  try {
    const body = await req.json()
    image = typeof body?.image === 'string' ? body.image : ''
  } catch {
    return json({ error: 'No recibí la foto de la carta.' }, 400)
  }

  image = image.replace(/^data:image\/jpeg;base64,/i, '').replace(/\s/g, '')
  if (!image || image.length > MAX_IMAGE_CHARS) {
    return json({ error: 'La foto no es válida. Acerca la carta al marco e inténtalo otra vez.' }, 400)
  }

  const quota = await reserveScan(req)
  if (quota === 'limited') {
    return json(
      {
        error: `Hoy ya usaste las ${DAILY_LIMIT} lecturas del escáner. Mañana puedes volver a intentarlo.`,
      },
      429,
    )
  }
  if (quota === 'unavailable') {
    return json({ error: 'No pude comprobar el límite de lecturas. Intenta más tarde.' }, 503)
  }

  try {
    const payload = await askGemini(key, image)
    const text = extractText(payload)
    const parsed = parseScan(text)
    if (!parsed) return json({ error: 'No pude reconocer la carta. Intenta otra vez.' }, 422)
    return json(parsed)
  } catch (error) {
    console.error('scan-card', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.' }, 502)
  }
})

async function reserveScan(req: Request): Promise<'ok' | 'limited' | 'unavailable'> {
  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey) return 'unavailable'

  const subject = await scanSubject(req)
  try {
    const response = await fetch(`${url}/rest/v1/rpc/consume_scan_quota`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_subject: subject }),
    })
    if (!response.ok) {
      console.error('scan-card quota', response.status)
      return 'unavailable'
    }
    const count = await response.json()
    return typeof count === 'number' ? 'ok' : 'limited'
  } catch (error) {
    console.error('scan-card quota', error instanceof Error ? error.message : 'unknown')
    return 'unavailable'
  }
}

async function scanSubject(req: Request): Promise<string> {
  const userId = userIdFromAuthorization(req.headers.get('Authorization'))
  if (userId) return `user:${userId}`
  const ip = clientIp(req)
  const hash = await sha256(ip)
  return `ip:${hash.slice(0, 32)}`
}

function userIdFromAuthorization(header: string | null): string | null {
  if (!header?.toLowerCase().startsWith('bearer ')) return null
  const payload = header.slice(7).trim().split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const json = JSON.parse(atob(padded)) as { role?: unknown; sub?: unknown }
    if (json.role !== 'authenticated' || typeof json.sub !== 'string') return null
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(json.sub) ? json.sub : null
  } catch {
    return null
  }
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || req.headers.get('cf-connecting-ip')?.trim() || req.headers.get('x-real-ip')?.trim() || 'unknown'
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function askGemini(key: string, image: string): Promise<unknown> {
  let lastStatus = 0
  for (const model of MODELS) {
    const first = await callGemini(key, model, image, true)
    if (first.ok) return first.json()
    lastStatus = first.status
    if (first.status === 404) continue
    if (first.status !== 400) break
    const second = await callGemini(key, model, image, false)
    if (second.ok) return second.json()
    lastStatus = second.status
    break
  }
  console.error('scan-card status', lastStatus)
  throw new Error('vision request failed')
}

function callGemini(key: string, model: string, image: string, withSchema: boolean): Promise<Response> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0,
    maxOutputTokens: 120,
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingBudget: 0 },
  }
  if (withSchema) generationConfig.responseSchema = RESPONSE_SCHEMA
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: PROMPT }, { inlineData: { mimeType: 'image/jpeg', data: image } }],
        },
      ],
      generationConfig,
    }),
  })
}

function extractText(payload: unknown): string {
  const candidates = (payload as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates
  const parts = candidates?.[0]?.content?.parts ?? []
  return parts.map((part) => part.text ?? '').join('').trim()
}

function parseScan(text: string): {
  game: 'pokemon' | 'other'
  name: string
  localId: string
  setTotal: number | null
  language: string
} | null {
  const value = parseJsonObject(text)
  if (!value) return null
  const game = normalizeGame(typeof value.game === 'string' ? value.game : '')
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  let localId = cleanLocalId(value.localId)
  let setTotal = cleanTotal(value.setTotal)
  if (!setTotal && typeof value.localId === 'string' && value.localId.includes('/')) {
    setTotal = cleanTotal(value.localId.split('/')[1])
  }
  const language = normalizeLanguage(typeof value.language === 'string' ? value.language : '')
  if (game === 'pokemon' && !name) return null
  return { game, name, localId, setTotal, language }
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const stripped = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim()
  const direct = readObject(stripped)
  if (direct) return direct
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start >= 0 && end > start) return readObject(stripped.slice(start, end + 1))
  return null
}

function readObject(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text) as unknown
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  } catch {
    return null
  }
  return null
}

function normalizeGame(value: string): 'pokemon' | 'other' {
  const text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  if (text.includes('pokemon') && !text.includes('pocket')) return 'pokemon'
  return 'other'
}

function normalizeLanguage(value: string): string {
  const text = value.toLowerCase()
  if (text.startsWith('es') || text.includes('spanish') || text.includes('español') || text.includes('espanol')) {
    return 'es'
  }
  if (text.startsWith('en') || text.includes('english') || text.includes('ingl')) return 'en'
  return 'other'
}

function cleanLocalId(value: unknown): string {
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value : ''
  const head = raw.trim().replace(/^#/, '').split('/')[0]?.trim() ?? ''
  if (/^\d+$/.test(head)) return String(Number(head))
  return head
}

function cleanTotal(value: unknown): number | null {
  const numeric = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN
  if (!Number.isInteger(numeric) || numeric <= 0) return null
  return numeric
}
