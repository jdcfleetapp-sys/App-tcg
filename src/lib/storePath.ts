export function storePath(slug: string): string {
  return `/tienda/${encodeURIComponent(slug)}`
}

export function storeUrl(slug: string): string {
  return `${window.location.origin}${storePath(slug)}`
}

export function storeSlugFromPath(path = window.location.pathname): string | null {
  const match = /^\/tienda\/([^/]+)\/?$/.exec(path)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}
