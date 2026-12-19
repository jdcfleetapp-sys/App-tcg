export function expansionSetId(path = window.location.pathname): string | null {
  const match = /^\/expansiones\/([^/]+)\/?$/.exec(path)
  if (!match?.[1]) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function isExpansionPath(path = window.location.pathname): boolean {
  return path === '/expansiones' || path.startsWith('/expansiones/')
}
