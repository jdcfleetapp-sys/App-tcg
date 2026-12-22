export type SealedMeta = {
  productType: string | null
  packsCount: number | null
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

function explicitPacks(name: string): number | null {
  const patterns = [
    /(\d+)\s*booster\s*packs?/,
    /(\d+)\s*packs?/,
    /(\d+)\s*sobres?/,
    /(\d+)\s*-\s*pack/,
    /(\d+)\s*pack\b/,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(name)
    const count = match?.[1] ? Number(match[1]) : NaN
    if (Number.isInteger(count) && count > 0 && count <= 100) return count
  }
  return null
}

function hasUpc(name: string): boolean {
  return /\bupc\b/.test(name) || name.includes('ultra-premium') || name.includes('ultra premium')
}

function inferType(name: string): string | null {
  if (hasUpc(name)) return 'UPC'
  if (name.includes('elite trainer') || /\betb\b/.test(name)) return 'ETB'
  if (name.includes('booster box')) return 'Booster Box'
  if (name.includes('booster bundle')) return 'Booster Bundle'
  if (name.includes('mini tin') || /\btin\b/.test(name) || name.includes('lata') || name.includes('poke ball')) return 'Tin'
  if (
    name.includes('binder collection') ||
    name.includes('coleccion con carpeta') ||
    name.includes('poster collection') ||
    name.includes('tech sticker') ||
    name.includes('build & battle') ||
    name.includes('build and battle')
  ) {
    return 'Collection'
  }
  if (name.includes('blister') || name.includes('booster pack') || /\bsobre\b/.test(name)) return 'Blister'
  return null
}

function exceptionPacks(name: string, language: string): number | null {
  const jp = language === 'JP'
  if ((name.includes('30th') || name.includes('30 aniversario') || name.includes('30.º') || name.includes('30º') || name.includes('30.o')) && hasUpc(name)) {
    return 30
  }
  if ((name.includes('celebrations') || name.includes('25th')) && hasUpc(name)) return 25
  if (name.includes('terapagos') && hasUpc(name)) return 18
  if (name.includes('binder collection') || name.includes('coleccion con carpeta')) return 5
  if (name.includes('poster collection') || name.includes('tech sticker') || name.includes('poke ball')) return 3
  if (name.includes('build & battle stadium') || name.includes('build and battle stadium')) return 12
  if (name.includes('build & battle') || name.includes('build and battle')) return 4
  if (jp && name.includes('151') && name.includes('booster box')) return 20
  if (
    jp &&
    name.includes('booster box') &&
    (name.includes('high class') ||
      name.includes('terastal festival') ||
      name.includes('shiny treasure') ||
      name.includes('vstar universe'))
  ) {
    return 10
  }
  return null
}

function standardPacks(name: string, language: string): number | null {
  if (name.includes('booster box')) return language === 'JP' ? 30 : 36
  if (name.includes('pokemon center') && (name.includes('elite trainer') || /\betb\b/.test(name))) return 11
  if (name.includes('elite trainer') || /\betb\b/.test(name)) return 9
  if (name.includes('booster bundle')) return 6
  if (hasUpc(name)) return 16
  if (name.includes('mini tin')) return 2
  if (/\btin\b/.test(name) || name.includes('lata')) return 4
  if (name.includes('blister') || /\bsobre\b/.test(name) || name.includes('booster pack')) return 1
  return null
}

/** Infiere tipo y sobres de un producto cerrado a partir del título. */
export function inferSealedMeta(productName: string, language?: string): SealedMeta {
  const name = fold(productName.trim())
  const lang = (language ?? '').trim().toUpperCase()
  if (!name) return { productType: null, packsCount: null }

  const productType = inferType(name)
  const packsCount = explicitPacks(name) ?? exceptionPacks(name, lang) ?? standardPacks(name, lang)
  return { productType, packsCount }
}
