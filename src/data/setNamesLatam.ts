/**
 * Nombres de expansión donde el impreso de ES-LATAM no coincide con el de España.
 * TCGdex `es` sigue el nombre europeo. `es-mx` cubre solo los sets recientes;
 * esta tabla es la fuente fija para el resto y para cuando `es-mx` no responda.
 *
 * Para agregar un set:
 *   'sv11': { nameLatam: 'Nombre en LATAM', nameEsSpain: 'Nombre en España', aliases: ['nombre en ingles'] }
 * Si TCGdex todavía no publica el logo, deja el archivo en `public/sets/` y apunta `logoUrl`:
 *   'me06': { nameLatam: 'Dominio Delta', logoUrl: '/sets/me06.png' }
 */
export type LatamSetName = {
  nameLatam: string
  nameEsSpain?: string
  aliases?: string[]
  logoUrl?: string
}

export const SET_NAMES_LATAM: Record<string, LatamSetName> = {
  sv09: {
    nameLatam: 'Aventuras Compartidas',
    nameEsSpain: 'Juntos de Aventuras',
    aliases: ['journey together'],
  },
  me02: {
    nameLatam: 'Llamaradas Fantasmales',
    nameEsSpain: 'Fuegos Fantasmales',
    aliases: ['phantasmal flames'],
  },
  'me02.5': {
    nameLatam: 'Ascenso Heroico',
    nameEsSpain: 'Héroes Ascendentes',
    aliases: ['ascended heroes'],
  },
  me05: {
    nameLatam: 'Tinieblas Umbrías',
    nameEsSpain: 'Oscuridad Absoluta',
    aliases: ['pitch black'],
  },
  '30th-c': {
    nameLatam: 'Colección Clásica del 30.º Aniversario',
    nameEsSpain: 'Colección Clásica del 30.º Aniversario',
    aliases: ['30 aniversario', '30th classic collection', 'classic collection'],
  },
}

export type ResolvedSetNames = {
  primaryLatam: string
  nameEn: string
  nameSpain: string
  searchTerms: string[]
}

export function resolveSetNames(setId: string, tcgdexEnName: string, tcgdexEsName: string): ResolvedSetNames {
  const entry = SET_NAMES_LATAM[setId]
  const nameEn = clean(tcgdexEnName) || setId
  const spainFromDex = clean(tcgdexEsName)
  const nameSpain = clean(entry?.nameEsSpain) || spainFromDex || nameEn
  const primaryLatam = clean(entry?.nameLatam) || spainFromDex || nameEn
  const searchTerms = unique([primaryLatam, nameEn, nameSpain, setId, ...(entry?.aliases ?? [])])
  return { primaryLatam, nameEn, nameSpain, searchTerms }
}

function clean(value: string | null | undefined): string {
  return value?.replace(/\s+/g, ' ').trim() ?? ''
}

function unique(values: string[]): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const value of values) {
    const text = clean(value)
    const key = text.toLowerCase()
    if (!text || seen.has(key)) continue
    seen.add(key)
    terms.push(text)
  }
  return terms
}
