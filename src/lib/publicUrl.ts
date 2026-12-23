/** Dirección pública de la app: `VITE_PUBLIC_APP_URL` o, si no está definida, el sitio abierto. */
export function publicOrigin(): string {
  return (import.meta.env.VITE_PUBLIC_APP_URL?.trim() || window.location.origin).replace(/\/+$/, '')
}

/** Enlace para compartir. `path` empieza con `/`. */
export function publicUrl(path: string): string {
  return `${publicOrigin()}${path}`
}

/** Dominio sin protocolo, para mostrarlo escrito. */
export function publicHost(): string {
  return publicOrigin().replace(/^https?:\/\//, '')
}
