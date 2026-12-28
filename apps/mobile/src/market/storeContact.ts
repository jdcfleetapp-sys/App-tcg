/** Contacto guardado de la tienda. Sin `registered` no hay datos de tienda aprobados y la base no tiene dónde guardarlo. */
export type StoreContact = { whatsapp: string; website: string; registered: boolean }

/** La fila de `seller_applications`, la misma tabla y columnas que lee `Mi tienda` en la web. Sin fila no hay tienda. */
export function storeContactFrom(row: Record<string, unknown> | null): StoreContact {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  return { whatsapp: text(row?.contact_whatsapp), website: text(row?.website_url), registered: row?.status === 'approved' }
}

/** La tienda va con la cuenta: quien la registró con otro correo tiene que saber con cuál entró aquí. */
export function storeMissingText(email: string | null | undefined): string {
  const account = email ? `La cuenta ${email}` : 'Tu cuenta'
  return `${account} aún no tiene datos de tienda. Si tu tienda está en otra cuenta, entra con esa. Si no, agrégalos en kardexia.app, en Perfil, y tu WhatsApp saldrá aquí. Mientras tanto, publica con un enlace de contacto.`
}

/** El número como lo acepta la base: de 10 a 15 dígitos, sin espacios ni signos. */
export function whatsappDigits(value: string): string | null {
  const digits = value.replace(/\D/g, '')
  return digits.length >= 10 && digits.length <= 15 ? digits : null
}

/** Los datos de tienda tal como están, con otro WhatsApp: `update_seller_details` reemplaza la ficha completa. */
export function storeDetailsWithWhatsapp(row: Record<string, unknown>, whatsapp: string) {
  return {
    seller_type: row.seller_type,
    store_name: row.store_name,
    whatsapp,
    city: row.city,
    state: row.state,
    address: row.address,
    ships: row.ships === true,
    meets_in_person: row.meets_in_person === true,
    facebook_url: row.facebook_url,
    instagram_url: row.instagram_url,
    website_url: row.website_url,
    photo_paths: Array.isArray(row.photo_paths) ? row.photo_paths : [],
    about: row.about,
  }
}

/** Precarga de WhatsApp y enlace de la tienda para Nueva publicación. */
export function prefillStoreContact(store: { whatsapp?: string | null; website?: string | null }): {
  whatsapp: string
  purchaseUrl: string
  whatsappFromStore: boolean
  urlFromStore: boolean
} {
  const whatsapp = (store.whatsapp ?? '').trim()
  const purchaseUrl = (store.website ?? '').trim()
  return {
    whatsapp,
    purchaseUrl,
    whatsappFromStore: whatsapp.length > 0,
    urlFromStore: purchaseUrl.length > 0,
  }
}

/** Guarda el número si la tienda no tenía WhatsApp o si el vendedor lo cambió. */
export function shouldSaveStoreWhatsapp(saved: string, next: string): boolean {
  const value = next.trim()
  if (!value) return false
  return saved.trim() === '' || value !== saved.trim()
}
