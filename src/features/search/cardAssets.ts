export function cardAssetUrl(url: string | null | undefined, size: 'low' | 'high'): string | null {
  if (!url) return null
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
