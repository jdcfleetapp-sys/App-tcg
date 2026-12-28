import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'

const SPANISH_ART = /:\/\/assets\.tcgdex\.net\/es(?:-mx)?\//i

/** Con `EN` elegido, el arte en español queda al final: solo sale si no carga ninguna otra imagen. */
export function scanArtUrls(urls: string[], language: CardLanguage): string[] {
  if (language !== 'EN') return urls
  return [...urls.filter((url) => !SPANISH_ART.test(url)), ...urls.filter((url) => SPANISH_ART.test(url))]
}
