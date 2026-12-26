export const PUBLIC_BINDER_NOTE =
  'Quien tenga el enlace ve las cartas y su valor de mercado, nunca lo que pagaste ni el número de certificado.'

/** Lo que explica `ⓘ` junto a «Privada | Pública». */
export function visibilityNote(isPublic: boolean): string {
  return isPublic
    ? PUBLIC_BINDER_NOTE
    : `Solo tú ves esta carpeta. Si la haces pública: ${PUBLIC_BINDER_NOTE.charAt(0).toLowerCase()}${PUBLIC_BINDER_NOTE.slice(1)}`
}

/** Ruta pública de una carpeta compartida, sin dominio. */
export function binderSharePath(slug: string): string {
  return `/c/${slug}`
}
