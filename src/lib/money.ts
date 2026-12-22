import { formatCurrency, FX_FALLBACK } from '../services/fx'

export function formatMxn(value: number | null | undefined): string {
  return formatCurrency(value, 'MXN', FX_FALLBACK)
}
