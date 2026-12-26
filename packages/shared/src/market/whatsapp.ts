/** Dígitos con lada para `wa.me`. Agrega 52 a los números de 10 y quita el 1 del formato viejo `521`. */
export function whatsappDigits(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  if (digits.length < 10) return null
  if (digits.length === 10) return `52${digits}`
  return digits.length === 13 && digits.startsWith('521') ? `52${digits.slice(3)}` : digits
}

export function whatsappHref(phone: string | null | undefined, text?: string): string | null {
  const digits = whatsappDigits(phone)
  if (!digits) return null
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
