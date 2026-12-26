import type { CardLanguage } from '../pricing/priceEngine.ts'

export type CardImageSource = {
  imageUrl?: string | null
  imageFallbackUrl?: string | null
  imageEs?: string | null
  imageEn?: string | null
  imageMarket?: string | null
}

const TCGPLAYER_CDN = /tcgplayer-cdn\.tcgplayer\.com/i
const TCGPLAYER_FILE = /_(\d+w|in_1000x1000)\.(jpe?g|png|webp)(\?.*)?$/i

export function isTcgplayerImage(url: string | null | undefined): boolean {
  return Boolean(url && TCGPLAYER_CDN.test(url))
}

export function upgradeTcgplayerImage(url: string, size: 'grid' | 'high'): string {
  if (!url || !TCGPLAYER_CDN.test(url) || !TCGPLAYER_FILE.test(url)) return url
  const target = size === 'high' ? '_in_1000x1000.jpg' : '_200w.jpg'
  return url.replace(TCGPLAYER_FILE, `${target}$3`)
}

export function tcgplayerOriginalImage(url: string | null | undefined): string | null {
  if (!url || !TCGPLAYER_CDN.test(url) || !TCGPLAYER_FILE.test(url)) return null
  const original = url.replace(TCGPLAYER_FILE, '_200w.jpg$3')
  return original === url ? null : original
}

export function cardAssetUrl(url: string | null | undefined, size: 'low' | 'high'): string | null {
  if (!url) return null
  if (isTcgplayerImage(url)) return upgradeTcgplayerImage(url, size === 'high' ? 'high' : 'grid')
  if (!/assets\.tcgdex\.net/i.test(url) && !/\/(?:low|high)\.(?:webp|png|jpe?g)(?:\?|$)/i.test(url)) {
    return url
  }
  return url.replace(/\/(?:low|high)\.(webp|png|jpe?g)(\?.*)?$/i, `/${size}.$1$2`)
}

export function cardAssetPair(url: string | null | undefined): { low: string | null; high: string | null } {
  return {
    low: cardAssetUrl(url, 'low'),
    high: cardAssetUrl(url, 'high'),
  }
}

const GALLERY_CARD = /^(swsh(?:9|10|11|12))tg-(.+)$|^(swsh12\.5)gg-(.+)$|^(swsh4\.5)sv-(.+)$/i

/**
 * Trainer Gallery, Galarian Gallery y Shiny Vault: TCGdex las lista en un set propio sin imagen, pero guarda
 * la foto en el set principal (`swsh9tg-TG11` está en `swsh9/TG11`).
 */
export function galleryAsset(cardId: string, lang: 'en' | 'es'): string | null {
  const [, ...parts] = GALLERY_CARD.exec(cardId) ?? []
  const [setId, localId] = parts.filter(Boolean)
  return setId && localId ? `https://assets.tcgdex.net/${lang}/swsh/${setId.toLowerCase()}/${localId}` : null
}

/** Series y sets que TCGdex solo fotografió en inglés: su ruta `/es/` siempre da 404. Las nuevas no van aquí. */
const NO_SPANISH_ART = /:\/\/assets\.tcgdex\.net\/es(?:-mx)?\/(?:(?:base|gym|neo|lc|ecard|ex|pop|dp|pl)\/|[a-z]+\/(?:hgssp|bwp|smp|sma|fut2020)\/)/i

/** La misma foto en un idioma que existe. */
export function availableArt(url: string): string {
  return NO_SPANISH_ART.test(url) ? withAssetLang(url, 'en') : url
}

function isTcgdexAsset(url: string): boolean {
  return /assets\.tcgdex\.net/i.test(url)
}

function assetBase(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/(?:low|high)\.(?:webp|png|jpe?g)(?:\?.*)?$/i, '')
}

function withAssetLang(url: string, lang: 'en' | 'es' | 'ja'): string {
  return url.replace(/:\/\/assets\.tcgdex\.net\/(?:es-mx|es|en|ja)\//, `://assets.tcgdex.net/${lang}/`)
}

function sizedLow(base: string, ext: 'webp' | 'png'): string {
  return `${assetBase(base)}/low.${ext}`
}

function pushUrl(urls: string[], source: string | null | undefined) {
  const url = source ? availableArt(source) : null
  if (!url || urls.includes(url)) return
  urls.push(url)
}

function collectBases(card: CardImageSource): { es: string | null; en: string | null; ja: string | null; market: string | null } {
  let es = card.imageEs && !/\/ja\//i.test(card.imageEs) ? assetBase(card.imageEs) : null
  let en = card.imageEn && !/\/ja\//i.test(card.imageEn) ? assetBase(card.imageEn) : null
  let ja =
    (card.imageEs && /\/ja\//i.test(card.imageEs) ? assetBase(card.imageEs) : null) ??
    (card.imageEn && /\/ja\//i.test(card.imageEn) ? assetBase(card.imageEn) : null)
  let market = card.imageMarket && !isTcgdexAsset(card.imageMarket) ? card.imageMarket : null

  for (const url of [card.imageUrl, card.imageFallbackUrl, card.imageMarket, card.imageEs, card.imageEn]) {
    if (!url) continue
    if (!isTcgdexAsset(url)) {
      market = market ?? url
      continue
    }
    const base = assetBase(url)
    if (/\/ja\//i.test(url)) ja = ja ?? base
    else if (/\/en\//i.test(url)) en = en ?? base
    else es = es ?? base
  }

  if (!en && es) en = withAssetLang(es, 'en')
  if (!es && en) es = withAssetLang(en, 'es')
  return { es, en, ja, market }
}

function pushLang(urls: string[], base: string | null) {
  if (base) pushUrl(urls, sizedLow(base, 'webp'))
}

/** Si falta el webp casi siempre falta también el png, así que se prueba al final. */
function pushPng(urls: string[], ...bases: (string | null)[]) {
  for (const base of bases) if (base) pushUrl(urls, sizedLow(base, 'png'))
}

export function resolveCardImageCandidates(card: CardImageSource, activeLang: CardLanguage): string[] {
  const { es, en, ja, market } = collectBases(card)
  const urls: string[] = []
  if (activeLang === 'JP') {
    pushLang(urls, ja)
    pushMarket(urls, market)
    pushPng(urls, ja)
    return urls
  }
  if (activeLang === 'EN') {
    pushLang(urls, en)
    pushMarket(urls, market)
    pushLang(urls, es)
    pushPng(urls, en, es)
  } else {
    pushLang(urls, es)
    pushLang(urls, en)
    pushMarket(urls, market)
    pushPng(urls, es, en)
  }
  return urls
}

/** Las URLs que se prueban en orden para mostrar una carta, con la foto de mercado al final si no venía ya. */
export function cardImageList(card: CardImageSource, activeLang: CardLanguage, size: 'grid' | 'high'): string[] {
  const base = resolveCardImageCandidates(card, activeLang)
  return expandImageCandidates(card.imageMarket && !base.includes(card.imageMarket) ? [...base, card.imageMarket] : base, size)
}

export function expandImageCandidates(urls: string[], size: 'grid' | 'high'): string[] {
  const next: string[] = []
  for (const url of urls) {
    // En grande se pide primero la versión alta; si no existe, la baja que ya usan las miniaturas.
    if (size === 'high') addImage(next, cardAssetUrl(url, 'high'))
    const upgraded = upgradeTcgplayerImage(url, size)
    addImage(next, upgraded)
    const original = tcgplayerOriginalImage(upgraded)
    if (original) addImage(next, original)
    if (url !== upgraded) addImage(next, url)
  }
  return next
}

/** Sin idioma: la foto y su respaldo tal como vienen. */
export function imageCandidates(src: string | null, fallbackSrc: string | null): string[] {
  const urls: string[] = []
  for (const url of [src, fallbackSrc]) addImage(urls, url)
  return urls
}

/** Cada foto de `assets.tcgdex.net` en español tiene detrás la misma en inglés por si no existe. */
function addImage(urls: string[], source: string | null) {
  const url = source ? availableArt(source) : null
  if (!url || urls.includes(url)) return
  urls.push(url)
  const english = url.replace(/:\/\/assets\.tcgdex\.net\/(?:es-mx|es)\//, '://assets.tcgdex.net/en/')
  if (english !== url && !urls.includes(english)) urls.push(english)
}

function pushMarket(urls: string[], market: string | null) {
  if (!market) return
  const upgraded = upgradeTcgplayerImage(market, 'grid')
  pushUrl(urls, upgraded)
  const original = tcgplayerOriginalImage(upgraded) ?? tcgplayerOriginalImage(market)
  if (original) pushUrl(urls, original)
  if (market !== upgraded) pushUrl(urls, market)
}
