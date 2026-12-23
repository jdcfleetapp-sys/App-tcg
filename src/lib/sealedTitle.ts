/** Las filas viejas del radar guardaron la búsqueda (`pokemon tcg`) como expansión: esas no se muestran. */
export function sealedSetName(value: string): string {
  const name = value.trim()
  return /^pok[eé]mon\b(?!\s+card\s+151\b)/i.test(name) ? '' : name
}

/**
 * Título con la expansión al principio: `Dominio Delta – Caja de Entrenador Élite`.
 * Mismo criterio que `clean_amazon_title` en `scripts/amazon_radar.py`, para lo que aún no pasa por él.
 */
export function sealedTitle(value: string, setName: string): string {
  const title = value
    .replace(/^\s*pok[eé]mon\b(?!\s+(?:cent(?:er|ro)|card\s+151)\b),?(?:\s+(?:tcg|jcc)\b)?\s*[:\-–—|]?\s*/i, '')
    .replace(/(\bsobres?)\s+de\s+refuerzo\b/gi, '$1')
    .trim()
  const at = setName.length > 3 ? title.toLowerCase().indexOf(setName.toLowerCase()) : -1
  if (at < 0) return title || value
  const name = setName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rest = title
    .replace(new RegExp(`(?:\\bde\\s+)?(?:\\b(?:megaevoluci[oó]n|mega evolution)\\s*[-–—]?\\s*)?${name}`, 'gi'), ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|,:;]+|[\s\-–—|,:;]+$/g, '')
  return rest ? `${setName} – ${rest}` : title
}
