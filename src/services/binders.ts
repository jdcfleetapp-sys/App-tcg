import '../lib/platform'
import { publicUrl } from '../lib/publicUrl'

import { binderSharePath } from '@kardexia/shared/collection/binderShare'

export * from '@kardexia/shared/collection/binders'

export function binderShareUrl(slug: string): string {
  return publicUrl(binderSharePath(slug))
}
