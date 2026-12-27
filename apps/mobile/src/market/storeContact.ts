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
