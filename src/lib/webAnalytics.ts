/**
 * Lo único que se manda a Vercel Web Analytics: la sección abierta. Se quitan los parámetros, que al volver de Google
 * traen el código de acceso, y el identificador de las carpetas compartidas, que funciona como llave.
 */
export function analyticsUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return `${url.origin}${url.pathname.replace(/^\/c\/[^/]+/, '/c/carpeta').replace(/^\/carta\/[^/]+/, '/carta/ficha')}`
  } catch {
    return null
  }
}
