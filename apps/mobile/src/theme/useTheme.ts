import { useColorScheme } from 'react-native'
import { useSyncExternalStore } from 'react'
import { palette, type ColorScheme, type Palette } from './tokens'
import { subscribeTheme, themePreference } from './themePreference'

/** Sistema, Claro u Oscuro. Sin preferencia guardada sigue el sistema; si el sistema no dice, Oscuro. */
export function useTheme(): { scheme: ColorScheme; colors: Palette } {
  const system = useColorScheme()
  const preference = useSyncExternalStore(subscribeTheme, themePreference, () => 'system' as const)
  const scheme: ColorScheme = preference === 'light' || preference === 'dark' ? preference : system === 'light' ? 'light' : 'dark'
  return { scheme, colors: palette[scheme] }
}
