import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const MODELS = ['gemini-3.5-flash-lite']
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
  'La primera imagen es la carta completa, recortada al marco.',
  'Si llega una segunda imagen, es el 50% inferior izquierdo del marco, con un margen para no depender del borde. Ahí están el número (171/086) y el código de set, aunque la carta no llene todo el marco.',
  'Lee number, totalInSet y setCode en esa segunda imagen. No inventes dígitos a partir de la carta completa.',
  'Si el número está borroso, cortado o con poco contraste, number es null. No completes cifras.',
  'Cuando number sea null, completa igual hp, firstAttack y visualRarity: sirven de respaldo para identificar la carta.',
  'name: nombre impreso, sin el número. Si la carta está en inglés o español, copia ese nombre. Si no se lee, cadena vacía.',
  'number: parte izquierda de la barra. En 171/086 es "171". null si no es seguro.',
  'totalInSet: parte derecha de la barra, entero, o null.',
  'setCode: código corto impreso con claridad, o null.',
  'hp: puntos de vida impresos, entero, o null.',
  'firstAttack: nombre del primer ataque, o cadena vacía.',
  'visualRarity: rareza que se ve (Full Art, Special Illustration Rare, Hyper Rare, Illustration Rare, Ultra Rare, Rare, Common) o cadena vacía.',
  'stamp: mira la carta completa y también la segunda imagen. El sello puede estar abajo a la izquierda o abajo a la derecha del arte, y a veces solo se ve entero en la carta completa.',
  'stampDigits: copia solo los dígitos escritos DENTRO de la silueta de Pikachu, "30" o "25". Si no hay sello o no se leen los dígitos, null. No uses el copyright ni el número de la carta.',
  'Verifica los dígitos exactos dentro de la silueta. 30 = stamp "30th". 25 = stamp "25th". El primer dígito 3 es 30th; el primer dígito 2 es 25th. No intercambies 25 y 30.',
  'stamp "30th" si los dígitos son 30, o si el sello de aniversario se ve y el borde es el holográfico dorado de confeti y estrellas de 30th Celebration Classic Collection.',
  'stamp "25th" si los dígitos son 25, o si el sello de aniversario se ve y el borde es el de Celebrations.',
  'stampConfidence: "high" si leíste los dígitos con claridad. "low" si ves el sello de aniversario pero los dígitos no se distinguen y elegiste 30th o 25th por el borde. null si no hay sello.',
  'Si el dígito no se distingue con claridad y el borde tampoco, stamp es null y stampConfidence es "low". No adivines 25th.',
  'No respondas 25th solo porque la carta parece una reimpresión clásica o porque el código parece CEL.',
  'stamp "1st_edition" si ves el sello Edition 1 a la izquierda del arte.',
  'stamp null si no hay ningún sello especial.',
  'No te dejes engañar por el número original (por ejemplo 58/102) ni por el copyright 1995, 1996 o 1998. Si hay sello 30th o 25th, es una reimpresión moderna aunque el número y el copyright sean los de la carta clásica.',
  'stamp y stampDigits son obligatorios. Si no hay sello, ambos son null.',
  'game: "pokemon" si es Pokémon TCG. Si es otro juego, "other".',
  'language: determina el idioma leyendo el texto impreso en la carta. "JP" si ves texto japonés (たね, 1進化, 2進化, 弱点, 抵抗力, にげる, トレーナーズ, サポート, o el nombre en katakana/kanji). "ES-LATAM" si ves términos en español (PS, PI, Pokémon Básico, Fase 1, Fase 2, Debilidad, Resistencia, Coste de retirada, Costo de retirada, Entrenador, Partidario). "EN" si ves términos en inglés (HP, Basic, Stage 1, Stage 2, Weakness, Resistance, Retreat cost, Trainer, Supporter). null si no se distingue con claridad.',
  'name: si la carta es japonesa, traduce el nombre al inglés (ピカチュウ → Pikachu). Si no se lee, cadena vacía.',
  'nameJa: nombre exacto impreso en japonés, por ejemplo "ピカチュウ". null si la carta no es japonesa o no se lee.',
  'setCode: en cartas japonesas es el código de la esquina inferior izquierda, por ejemplo SV2a, SV8a o S12a. Conserva mayúsculas y minúsculas como están impresas.',
  'Responde solo JSON.',
].join('\n')

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    game: { type: 'STRING' },
    name: { type: 'STRING' },
    number: { type: 'STRING', nullable: true },
    totalInSet: { type: 'INTEGER', nullable: true },
    setCode: { type: 'STRING', nullable: true },
    hp: { type: 'INTEGER', nullable: true },
    firstAttack: { type: 'STRING' },
    visualRarity: { type: 'STRING' },
    stamp: { type: 'STRING', nullable: true },
    stampDigits: { type: 'STRING', nullable: true },
    stampConfidence: { type: 'STRING', nullable: true },
    language: { type: 'STRING', nullable: true },
    nameJa: { type: 'STRING', nullable: true },
  },
  required: ['game', 'name', 'language', 'stamp', 'stampDigits'],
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

  let cardImage = ''
  let cornerImage = ''
  try {
    const body = await req.json()
    const card = typeof body?.cardImageBase64 === 'string' ? body.cardImageBase64 : body?.image
    cardImage = typeof card === 'string' ? card : ''
    cornerImage = typeof body?.cornerImageBase64 === 'string' ? body.cornerImageBase64 : ''
  } catch {
    return json({ error: 'No recibí la foto de la carta.' }, 400)
  }

  cardImage = cleanScanImage(cardImage)
  cornerImage = cleanScanImage(cornerImage)
  if (!cardImage || cardImage.length > MAX_IMAGE_CHARS || cornerImage.length > MAX_IMAGE_CHARS) {
    return json({ error: 'La foto no es válida. Acerca la carta al marco e inténtalo otra vez.' }, 400)
  }

  const unlimited = isUnlimitedAccount(req)
  let remaining: number | null = null
  if (unlimited) {
    console.error('scan-card quota skipped')
  } else {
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
    remaining = DAILY_LIMIT - quota
  }

  try {
    const payload = await askGemini(key, cardImage, cornerImage)
    const text = extractText(payload)
    const parsed = parseScan(text)
    console.error('scan-card extracted', JSON.stringify(parsed ?? { raw: text.slice(0, 500) }))
    if (!parsed) return json({ error: 'No pude reconocer la carta. Intenta otra vez.' }, 422)
    return json({ ...parsed, unlimited, remaining })
  } catch (error) {
    const status = error instanceof VisionError ? error.status : 0
    console.error('scan-card', error instanceof Error ? error.message : 'unknown', status || '')
    if (status === 429) return json({ error: 'Límite diario de escaneos alcanzado' }, 429)
    if (status === 400 || status === 401 || status === 403 || status >= 500) {
      return json({ error: 'Error del servidor al analizar la imagen' }, 502)
    }
    return json({ error: 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.' }, 502)
  }
})

function cleanScanImage(value: string): string {
  const trimmed = value.trim()
  const prefix = trimmed.match(/^data:image\/[a-z0-9.+-]+;base64,/i)
  const payload = prefix ? trimmed.slice(prefix[0].length) : trimmed
  return payload.replace(/\s/g, '')
}

class VisionError extends Error {
  status: number

  constructor(status: number) {
    super('vision request failed')
    this.status = status
  }
}

async function reserveScan(req: Request): Promise<number | 'limited' | 'unavailable'> {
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
    return typeof count === 'number' ? count : 'limited'
  } catch (error) {
    console.error('scan-card quota', error instanceof Error ? error.message : 'unknown')
    return 'unavailable'
  }
}

function isUnlimitedAccount(req: Request): boolean {
  const email = emailFromAuthorization(req.headers.get('Authorization'))
  if (!email) return false
  return unlimitedEmails().has(email)
}

function unlimitedEmails(): Set<string> {
  const raw = Deno.env.get('SCAN_UNLIMITED_EMAILS') ?? ''
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0),
  )
}

async function scanSubject(req: Request): Promise<string> {
  const userId = userIdFromAuthorization(req.headers.get('Authorization'))
  if (userId) return `user:${userId}`
  const ip = clientIp(req)
  const hash = await sha256(ip)
  return `ip:${hash.slice(0, 32)}`
}

function emailFromAuthorization(header: string | null): string | null {
  const claims = authClaims(header)
  return claims?.email ?? null
}

function userIdFromAuthorization(header: string | null): string | null {
  return authClaims(header)?.userId ?? null
}

function authClaims(header: string | null): { userId: string; email: string | null } | null {
  if (!header?.toLowerCase().startsWith('bearer ')) return null
  const payload = header.slice(7).trim().split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const json = JSON.parse(atob(padded)) as { role?: unknown; sub?: unknown; email?: unknown }
    if (json.role !== 'authenticated' || typeof json.sub !== 'string') return null
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(json.sub)) return null
    const email = typeof json.email === 'string' ? json.email.trim().toLowerCase() : null
    return { userId: json.sub, email }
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

async function askGemini(key: string, cardImage: string, cornerImage: string): Promise<unknown> {
  let lastStatus = 0
  for (const model of MODELS) {
    const first = await callGemini(key, model, cardImage, cornerImage, true)
    console.error('scan-card gemini', JSON.stringify({ model, status: first.status, corner: Boolean(cornerImage) }))
    if (first.ok) return readGeminiPayload(first.text)
    lastStatus = first.status
    if (first.status === 400) console.error(first.text)
    if (first.status === 404) continue
    if (first.status === 503) {
      const retry = await callGemini(key, model, cardImage, cornerImage, true)
      console.error('scan-card gemini', JSON.stringify({ model, status: retry.status, retry: true }))
      if (retry.ok) return readGeminiPayload(retry.text)
      lastStatus = retry.status
      break
    }
    if (first.status !== 400) break
    const second = await callGemini(key, model, cardImage, cornerImage, false)
    console.error('scan-card gemini', JSON.stringify({ model, status: second.status, schema: false }))
    if (second.ok) return readGeminiPayload(second.text)
    lastStatus = second.status
    if (second.status === 400) console.error(second.text)
    break
  }
  console.error('scan-card status', lastStatus)
  throw new VisionError(lastStatus)
}

function readGeminiPayload(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return { candidates: [{ content: { parts: [{ text }] } }] }
  }
}

async function callGemini(
  key: string,
  model: string,
  cardImage: string,
  cornerImage: string,
  withSchema: boolean,
): Promise<{ ok: boolean; status: number; text: string }> {
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: 480,
    responseMimeType: 'application/json',
  }
  if (withSchema) generationConfig.responseSchema = RESPONSE_SCHEMA
  const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [
    { text: PROMPT },
    { inlineData: { mimeType: 'image/jpeg', data: cardImage } },
  ]
  if (cornerImage) parts.push({ inlineData: { mimeType: 'image/jpeg', data: cornerImage } })
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': key,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig,
    }),
  })
  const text = await response.text()
  return { ok: response.ok, status: response.status, text: text.slice(0, 2000) }
}

function extractText(payload: unknown): string {
  const candidates = (payload as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates
  const parts = candidates?.[0]?.content?.parts ?? []
  return parts.map((part) => part.text ?? '').join('').trim()
}

function parseScan(text: string): {
  name: string
  number: string | null
  totalInSet: number | null
  setCode: string | null
  hp: number | null
  firstAttack: string | null
  visualRarity: string | null
  stamp: '30th' | '25th' | '1st_edition' | null
  stampDigits: string | null
  stampConfidence: 'high' | 'low' | null
  game: 'pokemon' | 'other'
  language: 'ES-LATAM' | 'EN' | 'JP' | null
  nameJa: string | null
} | null {
  const value = parseJsonObject(text)
  if (!value) return null
  const game = normalizeGame(typeof value.game === 'string' ? value.game : '')
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const number = cleanNumber(value.number ?? value.localId)
  const totalInSet = cleanInt(value.totalInSet)
  const setCode = cleanSetCode(value.setCode)
  const hp = cleanInt(value.hp)
  const firstAttack = cleanText(value.firstAttack)
  const visualRarity = cleanText(value.visualRarity)
  const stampDigits = cleanText(value.stampDigits)
  const stamp = cleanStamp(value.stampDigits) ?? cleanStamp(value.stamp ?? value.specialStamp)
  const stampConfidence = cleanConfidence(value.stampConfidence, stamp, stampDigits)
  const language = normalizeLanguage(value.language)
  const nameJa = cleanText(value.nameJa)
  if (game === 'pokemon' && !name && !number && !nameJa) return null
  return { name, number, totalInSet, setCode, hp, firstAttack, visualRarity, stamp, stampDigits, stampConfidence, game, language, nameJa }
}

function cleanConfidence(value: unknown, stamp: string | null, stampDigits: string | null): 'high' | 'low' | null {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'low') return 'low'
  if (typeof value === 'string' && value.trim().toLowerCase() === 'high') return 'high'
  if (stamp && stampDigits) return 'high'
  if (stamp) return 'low'
  return null
}

function cleanStamp(value: unknown): '30th' | '25th' | '1st_edition' | null {
  if (typeof value !== 'string') return null
  const text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
  if (!text || text === 'null' || text === 'none') return null
  if (text.includes('30')) return '30th'
  if (text.includes('25')) return '25th'
  if (text.includes('1st') || text.includes('firstedition') || text === 'edition1') return '1st_edition'
  return null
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

function normalizeLanguage(value: unknown): 'ES-LATAM' | 'EN' | 'JP' | null {
  if (typeof value !== 'string') return null
  const text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
  if (!text || text === 'null' || text === 'other' || text === 'unknown') return null
  if (text === 'jp' || text === 'ja' || text.includes('japan') || text.includes('japones')) return 'JP'
  if (text === 'es-latam' || text.startsWith('es') || text.includes('spanish') || text.includes('espanol')) {
    return 'ES-LATAM'
  }
  if (text === 'en' || text.startsWith('en') || text.includes('english') || text.includes('ingles')) return 'EN'
  return null
}

function cleanInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value)
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim())
    return parsed > 0 ? parsed : null
  }
  return null
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text || /^(null|none|n\/a|unknown|unk|desconocido)$/i.test(text)) return null
  return text
}

function cleanNumber(value: unknown): string | null {
  if (value == null) return null
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? value : ''
  const trimmed = raw.trim()
  if (!trimmed || /^(null|none|n\/a|unknown|unk|desconocido)$/i.test(trimmed)) return null
  const head = trimmed.replace(/^#/, '').split('/')[0]?.trim() ?? ''
  if (!head || head === '?') return null
  if (/^\d+$/.test(head)) return String(Number(head))
  return head
}

function cleanSetCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  if (!code || /^(null|none|n\/a|unknown)$/i.test(code)) return null
  if (!/^[A-Za-z0-9]{2,10}$/.test(code)) return null
  return code
}
