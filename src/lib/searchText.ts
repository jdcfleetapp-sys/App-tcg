/** Sin acentos ni mayúsculas, para comparar texto escrito a mano. */
export function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

/**
 * Filtro de los buscadores de Mercado: todas las palabras deben aparecer en alguna parte.
 * `en` también es preposición: cuenta como idioma en mayúsculas o al final (`EN`, `etb en`), y si no se ignora.
 */
export function matchesSearch(query: string, language: string, parts: (string | null | undefined)[]): boolean {
  const words = query.trim().split(/\s+/).filter(Boolean)
  const text = foldText([language, ...parts].filter(Boolean).join(' '))
  return words.every((raw, index) => {
    const word = foldText(raw)
    if (word === 'jp') return language === 'JP'
    if (word === 'en') return raw === 'EN' || index === words.length - 1 ? language === 'EN' : true
    return text.includes(word)
  })
}
