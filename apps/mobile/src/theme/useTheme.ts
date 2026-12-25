import { useColorScheme } from 'react-native'
import { palette, type ColorScheme, type Palette } from './tokens'

/** Sigue el modo del sistema. Sin preferencia, Oscuro: es el default de la app en `DESIGN.md`. */
export function useTheme(): { scheme: ColorScheme; colors: Palette } {
  const scheme: ColorScheme = useColorScheme() === 'light' ? 'light' : 'dark'
  return { scheme, colors: palette[scheme] }
}
