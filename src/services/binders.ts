import '../lib/platform'
import { publicUrl } from '../lib/publicUrl'

export * from '@kardexia/shared/collection/binders'

export function binderShareUrl(slug: string): string {
  return publicUrl(`/c/${slug}`)
}
