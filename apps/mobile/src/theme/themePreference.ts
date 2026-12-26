import { safeGetItem, safeSetItem } from '@kardexia/shared/lib/storage'

export type ThemePreference = 'system' | 'light' | 'dark'

export const THEME_KEY = 'app-tcg.theme'

let preference: ThemePreference = 'system'
const listeners = new Set<() => void>()

export function parseThemePreference(raw: string | null): ThemePreference {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system'
}

export function loadThemePreference() {
  preference = parseThemePreference(safeGetItem(THEME_KEY))
  for (const listener of listeners) listener()
}

export function setThemePreference(next: ThemePreference) {
  preference = next
  safeSetItem(THEME_KEY, next)
  for (const listener of listeners) listener()
}

export function themePreference(): ThemePreference {
  return preference
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
