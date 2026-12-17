const money = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
})

export function formatMxn(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return money.format(value)
}
