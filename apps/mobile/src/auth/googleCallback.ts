export type OAuthCallback = {
  code: string | null
  accessToken: string | null
  refreshToken: string | null
  error: string | null
  errorDescription: string | null
}

/** Lee `code` (PKCE) o los tokens del fragmento (`#access_token=`) de la URL de retorno. */
export function parseOAuthCallback(url: string): OAuthCallback {
  const parsed = new URL(url)
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''))
  const pick = (key: string) => parsed.searchParams.get(key) ?? hash.get(key)
  return {
    code: pick('code'),
    accessToken: pick('access_token'),
    refreshToken: pick('refresh_token'),
    error: pick('error') ?? pick('error_code'),
    errorDescription: pick('error_description'),
  }
}
