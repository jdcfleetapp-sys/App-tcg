/**
 * Fotos de perfil que se pueden mostrar: la propia (bucket `avatars`) o la de la cuenta de Google. Cualquier otra
 * URL la eligió alguien más y serviría para rastrear a quien la vea. La base aplica la misma regla en
 * `is_trusted_avatar()`; aquí se cubren también los datos que no pasan por ella.
 */
export function trustedAvatarUrl(value: unknown, projectUrl = import.meta.env?.VITE_SUPABASE_URL ?? ''): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    if (url.hostname.endsWith('.googleusercontent.com')) return url.href
    const own = url.origin === new URL(projectUrl).origin && url.pathname.startsWith('/storage/v1/object/public/avatars/')
    return own ? url.href : null
  } catch {
    return null
  }
}

/** Logo o banner subido por una tienda al bucket `store-branding`. Misma regla que `is_store_branding_url()` (`029`). */
export function storeImageUrl(value: unknown, projectUrl = import.meta.env?.VITE_SUPABASE_URL ?? ''): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    const own =
      url.href === value &&
      url.origin === new URL(projectUrl).origin &&
      /^\/storage\/v1\/object\/public\/store-branding\/[0-9a-f-]{36}\/[a-zA-Z0-9-]+\.(?:webp|jpe?g|png)$/.test(url.pathname) &&
      !url.search &&
      !url.hash
    return own ? value : null
  } catch {
    return null
  }
}
