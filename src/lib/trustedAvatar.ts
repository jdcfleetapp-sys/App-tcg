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
export function storeImageUrl(value: unknown, projectUrl?: string): string | null {
  return ownImageUrl(value, /^store-branding\/[0-9a-f-]{36}\/[a-zA-Z0-9-]+\.(?:webp|jpe?g|png)$/, projectUrl)
}

/** Portada de un aviso, en el bucket que solo escriben administradores. Misma regla que el CHECK de `image_url` (`030`). */
export function announcementImageUrl(value: unknown, projectUrl?: string): string | null {
  return ownImageUrl(value, /^announcement-images\/[a-zA-Z0-9-]+\.(?:webp|jpe?g|png)$/, projectUrl)
}

const PUBLIC_FILES = '/storage/v1/object/public/'

function ownImageUrl(value: unknown, file: RegExp, projectUrl = import.meta.env?.VITE_SUPABASE_URL ?? ''): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    const own =
      url.href === value &&
      url.origin === new URL(projectUrl).origin &&
      url.pathname.startsWith(PUBLIC_FILES) &&
      file.test(url.pathname.slice(PUBLIC_FILES.length)) &&
      !url.search &&
      !url.hash
    return own ? value : null
  } catch {
    return null
  }
}
