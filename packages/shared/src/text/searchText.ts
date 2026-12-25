/** Sin acentos ni mayúsculas, para comparar texto escrito a mano. */
export function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

const GRADE = /\b(psa|bgs|cgc|tag|sgc)\s*(\d+(?:\.\d+)?)(?=\s|$)/gi

/**
 * Filtro de los buscadores de Mercado: todas las palabras deben aparecer en alguna parte.
 * `PSA 10` se busca junto, para no mezclarlo con un PSA 9 cuyo número de carta lleve un 10.
 * `en` también es preposición: cuenta como idioma en mayúsculas o al final (`EN`, `etb en`), y si no se ignora.
 */
export function matchesSearch(query: string, language: string, parts: (string | null | undefined)[]): boolean {
  const text = foldText([language, ...parts].filter(Boolean).join(' '))
  const grades = [...query.matchAll(GRADE)]
  if (!grades.every(([, company, grade]) => ` ${text} `.includes(` ${company.toLowerCase()} ${grade} `))) return false
  const words = query.replace(GRADE, ' ').trim().split(/\s+/).filter(Boolean)
  return words.every((raw, index) => {
    const word = foldText(raw)
    if (word === 'jp') return language === 'JP'
    if (word === 'en') return raw === 'EN' || index === words.length - 1 ? language === 'EN' : true
    return text.includes(word)
  })
}
