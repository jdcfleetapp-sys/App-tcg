import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { dropRepeatedBoxes } from './boxes.ts'
import { printedLanguage } from './language.ts'
import { readPrintedNumber } from './number.ts'
import { ART_ANSWERS, cleanTraits, PALETTES, type Traits } from './traits.ts'
import { authUser, BodyTooLarge, discardingBody, isPro, limitFrom, readJsonLimited, reserveQuota, serviceHeaders, settingLimit, type AuthUser, type Service } from '../_shared/guard.ts'

const MODELS = ['gemini-3.5-flash-lite']
const MAX_IMAGE_CHARS = 1_500_000
/** Una página va en una sola imagen, con más detalle: ocupa el espacio de las dos de una carta. */
const MAX_PAGE_IMAGE_CHARS = 2 * MAX_IMAGE_CHARS
/** Cartas por foto de página. El mismo número que muestra `src/services/subscription.ts`. */
const MAX_PAGE_CARDS = 12
/** Dos imágenes al máximo y el resto del JSON. */
const MAX_BODY = 2 * MAX_IMAGE_CHARS + 4096
/** Lecturas por cuenta y día. Los mismos números que muestra `src/services/subscription.ts`. */
const DAILY_LIMIT = 10
const PRO_DAILY_LIMIT = 50
/**
 * Llamadas a Gemini por día entre todas las cuentas. Se cambia en Admin → Estadísticas (`app_settings`);
 * SCAN_GLOBAL_DAILY_LIMIT y este valor solo son el respaldo si no se puede leer.
 */
const GLOBAL_DAILY_LIMIT = 1000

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

const ORIENTATION = [
  'Las cartas pueden venir giradas 90°, 180° o 270°, y cada una distinto. Ubica primero el nombre y los PS (arriba de la carta) y lee todo como si estuviera derecha.',
  'El número está en la esquina inferior izquierda DE LA CARTA, no de la foto: si la carta está girada, esa esquina queda en otro lado. Búscalo ahí aunque sea tinta plateada, blanca o negra sobre un fondo oscuro o metálico, junto a la marca de regulación (una letra) y al código de expansión, que puede ir en una pastilla de color.',
]

const CARD_HEAD = [
  'La primera imagen es la carta completa, recortada al marco, o la foto entera si es horizontal. Si se ven varias, lee la más centrada.',
  ...ORIENTATION,
  'Si llega una segunda imagen, es el 50% inferior izquierdo del marco, con un margen para no depender del borde. Ahí están el número (171/086) y el código de set, aunque la carta no llene todo el marco.',
  'Con la carta derecha, lee number, totalInSet y setCode en esa segunda imagen. Si la carta está girada o no hay segunda imagen, léelos en la primera. No inventes dígitos.',
  'Si el número está borroso, cortado o con poco contraste, number es null. No completes cifras.',
  'Cuando number sea null, completa igual hp, firstAttack y visualRarity: sirven de respaldo para identificar la carta.',
]

const FIELD_RULES = [
  'La carta puede ser de una expansión más nueva que las que conoces. Nunca completes el número, el total ni el código de memoria por el nombre del Pokémon: copia los dígitos que se ven en esta foto o deja null.',
  'name: nombre impreso, sin el número. Si la carta está en inglés o español, copia ese nombre. Si no se lee, cadena vacía.',
  'El nombre incluye su terminación si la lleva: "Mew VMAX", "Zacian V", "Mew ex". "V", "VMAX" o "ex" nunca son el number.',
  'number: parte izquierda de la barra. En 171/086 es "171". Si lleva letras son parte del número y se copian: en TG19/TG30 es "TG19", en GG35/GG70 es "GG35", en SV001/SV122 es "SV001"; las promos llevan solo su código, como SWSH301, SM210 o MEP081. null si no es seguro.',
  'La marca de regulación (una letra suelta: D, E, F, G, H, I) y el código de expansión no son parte del número: en "CRLA 100/086" number es "100", totalInSet es 86 y setCode es "CRLA".',
  'numberConfidence: "high" solo si distinguiste cada dígito del número. "low" si alguno pudo ser otro (5 o 6, 1 o 7, 3 u 8) por brillo, tamaño o poco contraste. null si number es null.',
  'totalInSet: parte derecha de la barra, entero, o null. En TG19/TG30 es 30. Copia los dígitos impresos: nunca lo completes a partir del sello, del set que crees que es ni de otra carta.',
  'setCode: código corto impreso con claridad, o null. No lo deduzcas del sello ni del diseño: si no lees las letras, es null.',
  'hp: puntos de vida impresos arriba a la derecha, entero, o null.',
  'hpLabel: las dos letras impresas junto a los puntos de vida, copiadas tal cual: "PS" en las cartas en español, "HP" en las cartas en inglés. Míralas en cada carta; no las supongas. null si no se leen.',
  'firstAttack: nombre del primer ataque, copiado como está impreso y en su idioma, o cadena vacía si no se lee. Es el dato que mejor distingue dos cartas del mismo Pokémon: léelo siempre que se pueda.',
  'energyType: tipo de energía de la carta, en inglés (Grass, Fire, Water, Lightning, Psychic, Fighting, Darkness, Metal, Dragon, Fairy, Colorless), o null.',
  'borderColor: color de la franja más externa de la carta, la que la rodea por los cuatro lados hasta el corte: "silver" (gris o plateado, cartas de 2023 en adelante), "yellow" (amarillo brillante y parejo, cartas anteriores), "gold" (dorado) u "other". Mira solo esa franja, no lo que hay dentro: el fondo verde o amarillento de una carta de tipo Planta, el fondo de una de tipo Rayo y la mica no son el borde. Una luz cálida o el reflejo de un foco amarillean el gris: si toda la foto se ve cálida, compáralo con algo blanco. Si no lo distingues con claridad, null; nunca elijas "yellow" por descarte.',
  'cardMechanic: "ex" (minúsculas), "EX" (mayúsculas), "V", "VMAX", "VSTAR", "GX", "Mega" (Mega Evolución), "Trainer", "Energy" o "standard" si es un Pokémon sin nada de eso. Solo lo que lleva impreso el nombre. null si no se lee.',
  'has_art_frame: decídelo antes que art_style. true si la ilustración termina en un recuadro y debajo sigue un panel de color liso con los ataques o el texto (carta regular). false si la ilustración ocupa toda la carta y los ataques o el texto van impresos encima del dibujo (arte completo). Sirve igual para Pokémon, Entrenadores y Estadios. null si no se distingue.',
  'art_style: qué versión de la carta es, por lo que se ve y no por el número. Si has_art_frame es false en un Pokémon sin ex, V ni GX, o en un Entrenador, nunca es "regular". "regular" si la ilustración está en su recuadro o se ven el marco y las cajas de texto normales, aunque sea un ex, V o VMAX cuyo dibujo se sale un poco. "full_art_plain_bg" si el Pokémon cubre toda la carta sobre un fondo liso, monocromático o de líneas de energía, sin lugar ni paisaje. "rainbow_rare" si toda la carta, Pokémon incluido, lleva degradado arcoíris metálico. "gold_secret" si es dorada. "alt_art_scene" si una escena con lugar, clima o paisaje cubre una carta V, VMAX, VSTAR, GX o ex (Lugia V en una tormenta sobre el mar). "trainer_gallery" si el número empieza con TG o GG, o si el Pokémon comparte la escena con un personaje humano. "illustration_rare" si una escena cubre la carta de un Pokémon con marco plateado, de 2023 en adelante; "special_illustration_rare" si además es un ex o un Partidario. "full_art" si es un Entrenador o Estadio cuyo dibujo cubre toda la carta. "hyper_rare" si es toda dorada, de 2023 en adelante. "shiny" si es la versión variocolor sobre fondo casi blanco. null si dudas.',
  'dominant_palette: "dark" (negro, rojo oscuro, azul noche), "light", "rainbow" (arcoíris metálico), "gold" o "colorful". null si dudas.',
  'has_scene_background: true si detrás del Pokémon hay un lugar (mar, ciudad, cielo con nubes, interior); false si el fondo es liso o solo energía.',
  'has_trainer_character: true si en la ilustración aparece una persona; false si no.',
  'visualRarity: rareza que se ve (Full Art, Special Illustration Rare, Hyper Rare, Illustration Rare, Ultra Rare, Rare, Common) o cadena vacía.',
]

const CARD_STAMP =
  'stamp: mira la carta completa y también la segunda imagen. El sello puede estar abajo a la izquierda o abajo a la derecha del arte, y a veces solo se ve entero en la carta completa.'

const DETAIL_RULES = [
  'stampDigits: copia solo los dígitos escritos DENTRO de la silueta de Pikachu, "30" o "25". Si no hay sello o no se leen los dígitos, null. No uses el copyright ni el número de la carta.',
  'Verifica los dígitos exactos dentro de la silueta. 30 = aniversario 30 (stamp "30th" o "30th-c"). 25 = aniversario 25 (stamp "25th" o "25th-c"). El primer dígito 3 es 30; el primer dígito 2 es 25. No intercambies 25 y 30.',
  'El sello es el mismo en dos colecciones distintas. Decide cuál es por el diseño de la carta y por su número, nunca por el sello solo:',
  'stamp "30th" o "25th" = set principal de aniversario: diseño moderno (ilustración grande, tipografía y símbolos de energía actuales, PS altos) y numeración propia del set, por ejemplo 001/128 o 023/161 en el 30.',
  'stamp "30th-c" o "25th-c" = Colección Clásica: reimpresión de una carta antigua con su marco retro original (borde y recuadros de la época, PS bajos como 40), con el número de la carta original, por ejemplo 58/102, o con denominador corto como 14/30.',
  'Nunca pongas "30th-c" ni "25th-c" en una carta de diseño moderno. Si dudas entre las dos colecciones, usa "30th" o "25th" sin "-c".',
  'Si el sello se ve pero los dígitos no: el borde holográfico dorado de confeti y estrellas es del aniversario 30; el borde de Celebrations es del 25.',
  'stampConfidence: "high" si leíste los dígitos con claridad. "low" si ves el sello de aniversario pero los dígitos no se distinguen y elegiste 30 o 25 por el borde. null si no hay sello.',
  'El sello mide pocos píxeles y con brillo el 30 y el 25 se confunden. Si no lees los dos dígitos, stampDigits es null y stampConfidence es "low". Leer mal un sello no cambia el resto: number, totalInSet y setCode salen solo de lo impreso.',
  'Si el dígito no se distingue con claridad y el borde tampoco, stamp es null y stampConfidence es "low". No adivines 25th.',
  'No respondas 25th solo porque la carta parece una reimpresión clásica o porque el código parece CEL.',
  'stamp "1st_edition" si ves el sello Edition 1 a la izquierda del arte.',
  'stamp null si no hay ningún sello especial.',
  'No te dejes engañar por el número original (por ejemplo 58/102) ni por el copyright 1995, 1996 o 1998. Si hay sello de aniversario en una carta de marco retro, es la reimpresión "30th-c" o "25th-c", aunque el número y el copyright sean los de la carta original.',
  'stamp y stampDigits son obligatorios. Si no hay sello, ambos son null.',
  'game: "pokemon" si es Pokémon TCG. Si es otro juego, "other".',
  'language: la señal principal es hpLabel: "PS" es "ES-LATAM" y "HP" es "EN". Confírmala con el resto: Básico, Fase 1, Debilidad son español; Basic, Stage 1, Weakness son inglés. Solo si lees en la carta texto de ataques, habilidades, tipo, debilidad o pie en ese idioma. Muchos Pokémon se llaman igual en inglés y en español (Meowth, Kangaskhan, Eevee, Pikachu): si solo lees el nombre, language es null; no supongas "EN". "JP" si ves texto japonés (たね, 1進化, 2進化, 弱点, 抵抗力, にげる, トレーナーズ, サポート, o el nombre en katakana/kanji). "ES-LATAM" si ves términos en español (PS, PI, Pokémon Básico, Fase 1, Fase 2, Debilidad, Resistencia, Coste de retirada, Costo de retirada, Entrenador, Partidario). "EN" si ves términos en inglés (HP, Basic, Stage 1, Stage 2, Weakness, Resistance, Retreat cost, Trainer, Supporter). null si no se distingue con claridad.',
  'name: si la carta es japonesa, traduce el nombre al inglés (ピカチュウ → Pikachu). Si no se lee, cadena vacía.',
  'nameJa: nombre exacto impreso en japonés, por ejemplo "ピカチュウ". null si la carta no es japonesa o no se lee.',
  'setCode: en cartas japonesas es el código de la esquina inferior izquierda, por ejemplo SV2a, SV8a o S12a. Conserva mayúsculas y minúsculas como están impresas.',
  'Responde solo JSON.',
]

const CARD_COUNT =
  'cardsVisible: cuántas cartas distintas se ven casi completas en la primera imagen. 1 si solo hay una, aunque asome el borde de otra.'

const PROMPT = [...CARD_HEAD, ...FIELD_RULES, CARD_COUNT, CARD_STAMP, ...DETAIL_RULES].join('\n')

const PAGE_PROMPT = [
  'La imagen es una página de carpeta o varias cartas sobre una mesa, vistas de frente.',
  ...ORIENTATION,
  `Devuelve {"cards": [...]} con un objeto por cada carta visible, máximo ${MAX_PAGE_CARDS}, de izquierda a derecha y de arriba a abajo.`,
  'Ignora los espacios vacíos, los reversos y las cartas cortadas por el borde de la foto. Si hay dos copias de la misma carta, devuelve las dos.',
  'box: posición de esa carta como [ymin, xmin, ymax, xmax], enteros de 0 a 1000 relativos a la imagen tal como llega, sin girarla.',
  'Lee cada carta por separado, solo con lo que se ve dentro de su propio box. No copies datos de una carta a otra ni deduzcas el nombre, el número o el set por las cartas vecinas, aunque la página parezca ir en orden.',
  'Si dos cartas tienen arte distinto, no son la misma carta: no repitas el nombre ni el número de la anterior. Repite una carta solo si en ese box lees su propio nombre y su propio número.',
  'Si el brillo no deja leer el nombre, name es cadena vacía; si no deja leer el número, number, totalInSet y setCode son null. Devuelve igual esa carta con su box y confidence "low". Es mejor un campo vacío que un dato copiado o adivinado.',
  'Las micas brillan y el texto es pequeño. Si el número está borroso, cortado o tapado por un reflejo, number es null. No completes cifras.',
  'En cada carta completa hp, firstAttack, energyType, borderColor, cardMechanic, has_art_frame, art_style, dominant_palette, has_scene_background y has_trainer_character con lo que ves en ella, tengas o no el número: son grandes y la identifican aunque el número no se lea.',
  'Cada carta lleva estos campos:',
  ...FIELD_RULES,
  'confidence: "high" solo si viste con claridad cada dígito del número y el nombre de esa carta. "low" si alguno está tapado, borroso o lo dedujiste.',
  'languageText: copia de 1 a 6 palabras impresas en esa misma carta, distintas del nombre del Pokémon, que muestren su idioma, por ejemplo "Debilidad", "Weakness" o parte del texto de un ataque. null si el brillo no deja leer ninguna; entonces language también es null.',
  'languageConfidence: "high" si leíste en esa carta palabras que solo existen en ese idioma. "low" si lo dedujiste por el nombre del Pokémon, por las cartas vecinas o por poco texto.',
  'stamp: el sello puede estar abajo a la izquierda o abajo a la derecha del arte.',
  'Celebrations Classic Collection (stamp "25th-c") exige ver las dos cosas en esa carta: el marco retro y el sello del aniversario 25. Una carta moderna, Full Art o con mucho brillo nunca es "25th-c", aunque su Pokémon también exista en esa colección. Si no ves el sello, stamp es null.',
  ...DETAIL_RULES,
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
    hpLabel: { type: 'STRING', nullable: true },
    firstAttack: { type: 'STRING' },
    visualRarity: { type: 'STRING' },
    energyType: { type: 'STRING', nullable: true },
    borderColor: { type: 'STRING', nullable: true },
    cardMechanic: { type: 'STRING', nullable: true },
    numberConfidence: { type: 'STRING', nullable: true },
    has_art_frame: { type: 'BOOLEAN', nullable: true },
    art_style: { type: 'STRING', enum: ART_ANSWERS, nullable: true },
    dominant_palette: { type: 'STRING', enum: PALETTES, nullable: true },
    has_scene_background: { type: 'BOOLEAN', nullable: true },
    has_trainer_character: { type: 'BOOLEAN', nullable: true },
    stamp: { type: 'STRING', nullable: true },
    stampDigits: { type: 'STRING', nullable: true },
    stampConfidence: { type: 'STRING', nullable: true },
    language: { type: 'STRING', nullable: true },
    nameJa: { type: 'STRING', nullable: true },
  },
  required: ['game', 'name', 'language', 'stamp', 'stampDigits'],
}

/** Modo `1 carta`: además avisa si la foto era en realidad una página. */
const CARD_SCHEMA = {
  ...RESPONSE_SCHEMA,
  properties: { ...RESPONSE_SCHEMA.properties, cardsVisible: { type: 'INTEGER', nullable: true } },
}

const PAGE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          box: { type: 'ARRAY', items: { type: 'INTEGER' } },
          ...RESPONSE_SCHEMA.properties,
          confidence: { type: 'STRING' },
          languageText: { type: 'STRING', nullable: true },
          languageConfidence: { type: 'STRING', nullable: true },
        },
        required: ['box', ...RESPONSE_SCHEMA.required, 'confidence'],
      },
    },
  },
  required: ['cards'],
}

type VisionTask = {
  prompt: string
  schema: unknown
  maxOutputTokens: number
  images: string[]
  /** Una página reparte el detalle de una sola imagen entre nueve o más cartas: pide el nivel más alto. */
  fineDetail?: boolean
}

Deno.serve(discardingBody(async (req) => {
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

  const service = serviceConfig()
  if (!service) return json({ error: 'No pude comprobar tu sesión. Intenta más tarde.' }, 503)
  let user: AuthUser | null
  try {
    user = await authUser(req, service)
  } catch {
    return json({ error: 'No pude comprobar tu sesión. Intenta más tarde.' }, 503)
  }
  if (!user) return json({ error: 'Inicia sesión para escanear cartas.' }, 401)

  let cardImage = ''
  let cornerImage = ''
  let page = false
  let size = ''
  try {
    const body = await readJsonLimited(req, MAX_BODY)
    const card = typeof body.cardImageBase64 === 'string' ? body.cardImageBase64 : body.image
    cardImage = typeof card === 'string' ? card : ''
    cornerImage = typeof body.cornerImageBase64 === 'string' ? body.cornerImageBase64 : ''
    page = body.mode === 'page'
    size = typeof body.imageSize === 'string' && /^\d{2,5}x\d{2,5}$/.test(body.imageSize) ? body.imageSize : ''
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({ error: 'La foto pesa demasiado. Inténtalo otra vez.' }, 413)
    return json({ error: 'No recibí la foto de la carta.' }, 400)
  }

  cardImage = cleanScanImage(cardImage)
  cornerImage = cleanScanImage(cornerImage)
  if (!cardImage || cardImage.length > (page ? MAX_PAGE_IMAGE_CHARS : MAX_IMAGE_CHARS) || cornerImage.length > MAX_IMAGE_CHARS) {
    return json({ error: 'La foto no es válida. Acerca la carta al marco e inténtalo otra vez.' }, 400)
  }

  const unlimited = user.email != null && unlimitedEmails().has(user.email)
  let remaining: number | null = null
  if (!unlimited) {
    const pro = await isPro(service, user.id)
    // Antes de reservar: un intento sin PRO no gasta lecturas.
    if (page && !pro) return json({ error: 'Escanear una página completa es parte de Kardexia PRO.' }, 403)
    const limit = pro ? PRO_DAILY_LIMIT : DAILY_LIMIT
    const quota = await reserveQuota(service, `user:${user.id}`, limit)
    if (quota === 'limited') {
      return json(
        {
          error: `Hoy ya usaste las ${limit} lecturas del escáner. Mañana puedes volver a intentarlo.`,
        },
        429,
      )
    }
    if (quota === 'unavailable') {
      return json({ error: 'No pude comprobar el límite de lecturas. Intenta más tarde.' }, 503)
    }
    remaining = limit - quota
  }

  try {
    if (page) {
      const text = extractText(
        await askGemini(key, service, { prompt: PAGE_PROMPT, schema: PAGE_SCHEMA, maxOutputTokens: 8192, images: [cardImage], fineDetail: true }),
      )
      const cards = parsePage(text)
      console.error('scan-card page', JSON.stringify(cards.length ? { cards: cards.length, size, reads: cards.map(readSummary) } : { raw: text.slice(0, 500) }))
      if (!cards.length) {
        return json({ error: 'No encontré cartas en esa foto. Llena el marco con la página y evita los reflejos.' }, 422)
      }
      return json({ cards, unlimited, remaining })
    }
    const images = cornerImage ? [cardImage, cornerImage] : [cardImage]
    const payload = await askGemini(key, service, { prompt: PROMPT, schema: CARD_SCHEMA, maxOutputTokens: 900, images })
    const text = extractText(payload)
    const parsed = parseScan(text)
    console.error('scan-card extracted', JSON.stringify(parsed ?? { raw: text.slice(0, 500) }))
    if (!parsed) return json({ error: 'No pude reconocer la carta. Intenta otra vez.' }, 422)
    return json({ ...parsed, cardsVisible: cleanInt(parseJsonObject(text)?.cardsVisible), unlimited, remaining })
  } catch (error) {
    if (error instanceof GlobalLimit) {
      console.error('scan-card global limit', error.message)
      if (error.message === 'unavailable') return json({ error: 'No pude comprobar el límite de lecturas. Intenta más tarde.' }, 503)
      return json({ error: 'El escáner llegó a su límite de hoy. Mañana vuelve a estar disponible.' }, 429)
    }
    const status = error instanceof VisionError ? error.status : 0
    console.error('scan-card', error instanceof Error ? error.message : 'unknown', status || '')
    if (status === 429) return json({ error: 'Límite diario de escaneos alcanzado' }, 429)
    if (status === 400 || status === 401 || status === 403 || status >= 500) {
      return json({ error: 'Error del servidor al analizar la imagen' }, 502)
    }
    return json({ error: 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.' }, 502)
  }
}))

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

class GlobalLimit extends Error {}

function serviceConfig(): Service | null {
  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  return url && key ? { url, key } : null
}

/** Fusible de gasto: cuenta cada llamada a Gemini, también los reintentos y las cuentas sin límite. */
async function reserveGemini(service: Service): Promise<void> {
  const fallback = limitFrom(Deno.env.get('SCAN_GLOBAL_DAILY_LIMIT'), GLOBAL_DAILY_LIMIT)
  const limit = await settingLimit(service, 'scan_global_daily_limit', fallback)
  const count = await reserveQuota(service, 'global:scan', limit)
  if (typeof count === 'string') throw new GlobalLimit(count)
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

async function askGemini(key: string, service: Service, task: VisionTask): Promise<unknown> {
  let lastStatus = 0
  for (const model of MODELS) {
    await reserveGemini(service)
    let first = await callGemini(key, model, task, true)
    console.error('scan-card gemini', JSON.stringify({ model, status: first.status, images: task.images.length, fineDetail: task.fineDetail === true }))
    if (first.status === 400 && task.fineDetail) {
      // Este modelo no acepta el detalle alto: la página se lee igual, con el normal.
      console.error(first.text)
      task = { ...task, fineDetail: false }
      await reserveGemini(service)
      first = await callGemini(key, model, task, true)
      console.error('scan-card gemini', JSON.stringify({ model, status: first.status, fineDetail: false }))
    }
    if (first.ok) return readGeminiPayload(first.text)
    lastStatus = first.status
    if (first.status === 400) console.error(first.text)
    if (first.status === 404) continue
    if (first.status === 503) {
      await reserveGemini(service)
      const retry = await callGemini(key, model, task, true)
      console.error('scan-card gemini', JSON.stringify({ model, status: retry.status, retry: true }))
      if (retry.ok) return readGeminiPayload(retry.text)
      lastStatus = retry.status
      break
    }
    if (first.status !== 400) break
    await reserveGemini(service)
    const second = await callGemini(key, model, task, false)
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
  task: VisionTask,
  withSchema: boolean,
): Promise<{ ok: boolean; status: number; text: string }> {
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: task.maxOutputTokens,
    responseMimeType: 'application/json',
  }
  if (withSchema) generationConfig.responseSchema = task.schema
  const parts = [
    { text: task.prompt },
    ...task.images.map((data) => ({
      inlineData: { mimeType: 'image/jpeg', data },
      ...(task.fineDetail ? { mediaResolution: { level: 'MEDIA_RESOLUTION_ULTRA_HIGH' } } : {}),
    })),
  ]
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
  return { ok: response.ok, status: response.status, text: response.ok ? text : text.slice(0, 2000) }
}

function extractText(payload: unknown): string {
  const candidates = (payload as { candidates?: { content?: { parts?: { text?: string }[] } }[] }).candidates
  const parts = candidates?.[0]?.content?.parts ?? []
  return parts.map((part) => part.text ?? '').join('').trim()
}

type Stamp = '30th' | '30th-c' | '25th' | '25th-c' | '1st_edition'

type Scan = Traits & {
  name: string
  number: string | null
  /** `low`: algún dígito pudo ser otro; la app ofrece también la carta de al lado. */
  numberConfidence: 'high' | 'low' | null
  totalInSet: number | null
  setCode: string | null
  hp: number | null
  firstAttack: string | null
  visualRarity: string | null
  stamp: Stamp | null
  stampDigits: string | null
  stampConfidence: 'high' | 'low' | null
  game: 'pokemon' | 'other'
  language: 'ES-LATAM' | 'EN' | 'JP' | null
  nameJa: string | null
}

function parseScan(text: string): Scan | null {
  const value = parseJsonObject(text)
  const scan = value ? readScan(value) : null
  if (!value || !scan) return null
  const printed = printedLanguage({ language: scan.language, name: scan.name, hpLabel: value.hpLabel })
  return printed.certain || !scan.language ? { ...scan, language: printed.language } : scan
}

type PageScan = Scan & { box: number[] | null; confidence: 'high' | 'low' | null; languageConfidence: 'high' | 'low' | null; hpLabel: string | null }

/** Las cartas de una página, en el orden de la foto. Una ilegible se conserva si se sabe dónde está, para avisar cuál fue. */
function parsePage(text: string): PageScan[] {
  const cards = parseJsonObject(text)?.cards
  if (!Array.isArray(cards)) return []
  const read = cards.flatMap((card: unknown) => {
    if (!card || typeof card !== 'object') return []
    const value = card as Record<string, unknown>
    const box = cleanBox(value.box)
    const scan = readScan(value, box != null)
    if (!scan) return []
    const { language, certain } = printedLanguage({ language: scan.language, text: value.languageText, name: scan.name, hpLabel: value.hpLabel })
    const languageConfidence = certain == null ? cleanLevel(value.languageConfidence) : certain ? 'high' : 'low'
    return [{ ...scan, language, box, confidence: cleanLevel(value.confidence), languageConfidence, hpLabel: cleanText(value.hpLabel) }]
  })
  return dropRepeatedBoxes(read).slice(0, MAX_PAGE_CARDS)
}

/** Una línea por carta en los logs: permite saber por qué una quedó en `Revisar`. */
function readSummary(card: PageScan): string {
  return [
    card.name || '-',
    `${card.number ?? '?'}/${card.totalInSet ?? '?'}`,
    card.setCode ?? '-',
    card.stamp ?? '-',
    `${card.hp ?? '?'} ${card.hpLabel?.slice(0, 4) ?? '(sin etiqueta)'}`,
    card.firstAttack ?? '-',
    [card.borderColor, card.cardMechanic, card.art_style, card.dominant_palette].map((item) => item ?? '?').join('/'),
    `${card.language ?? '-'} ${card.languageConfidence ?? ''}`.trim(),
    `${card.confidence ?? '-'} n:${card.numberConfidence ?? '-'}`,
    card.box?.join(',') ?? 'sin posición',
  ].join(' | ')
}

function cleanBox(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== 4) return null
  return value.every((item) => typeof item === 'number' && item >= 0 && item <= 1000) ? value : null
}

function readScan(value: Record<string, unknown>, keepUnreadable = false): Scan | null {
  const game = normalizeGame(typeof value.game === 'string' ? value.game : '')
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const { number, totalInSet, setCode: printedCode } = readPrintedNumber(value.number ?? value.localId, value.totalInSet)
  const numberConfidence = number ? cleanLevel(value.numberConfidence) : null
  const setCode = cleanSetCode(value.setCode) ?? printedCode
  const hp = cleanInt(value.hp)
  const firstAttack = cleanText(value.firstAttack)
  const visualRarity = cleanText(value.visualRarity)
  const stampDigits = cleanText(value.stampDigits)
  const stamp = readStamp(value.stampDigits, value.stamp ?? value.specialStamp)
  const stampConfidence = cleanConfidence(value.stampConfidence, stamp, stampDigits)
  const language = normalizeLanguage(value.language)
  const nameJa = cleanText(value.nameJa)
  if (game === 'pokemon' && !name && !number && !nameJa && !keepUnreadable) return null
  return { name, number, numberConfidence, totalInSet, setCode, hp, firstAttack, visualRarity, stamp, stampDigits, stampConfidence, game, language, nameJa, ...cleanTraits(value) }
}

function cleanConfidence(value: unknown, stamp: string | null, stampDigits: string | null): 'high' | 'low' | null {
  const level = cleanLevel(value)
  if (level) return level
  if (stamp && stampDigits) return 'high'
  if (stamp) return 'low'
  return null
}

function cleanLevel(value: unknown): 'high' | 'low' | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return text === 'high' || text === 'low' ? text : null
}

/** Los dígitos deciden el aniversario; el sello, si es la Colección Clásica. Igual que `readStamp` en `matchScan.ts`. */
function readStamp(digits: unknown, stamp: unknown): Stamp | null {
  const named = cleanStamp(stamp)
  const year = cleanStamp(digits)
  if (year === '30th') return named?.endsWith('-c') ? '30th-c' : '30th'
  if (year === '25th') return named?.endsWith('-c') ? '25th-c' : '25th'
  return year ?? named
}

function cleanStamp(value: unknown): Stamp | null {
  if (typeof value !== 'string') return null
  const text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
  if (!text || text === 'null' || text === 'none') return null
  const classic = text.endsWith('thc') || text.includes('classic')
  if (text.includes('30')) return classic ? '30th-c' : '30th'
  if (text.includes('25')) return classic ? '25th-c' : '25th'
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

function cleanSetCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  if (!code || /^(null|none|n\/a|unknown)$/i.test(code)) return null
  if (!/^[A-Za-z0-9]{2,10}$/.test(code)) return null
  return code
}
