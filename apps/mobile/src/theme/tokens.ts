/** Los mismos tokens de `docs/DESIGN.md`, sección 3. Un color nuevo se agrega allá primero. */
export const palette = {
  dark: {
    bgBase: '#0B0E0C',
    bgSubtle: '#101410',
    bgSurface: '#141916',
    bgRaised: '#0B0E0C',
    borderSubtle: '#232B26',
    textPrimary: '#F4F7F5',
    textSecondary: '#8E9B93',
    accentBg: '#A3E635',
    accentFg: '#0B0E0C',
    accentText: '#A3E635',
    statusUp: '#22C55E',
    statusDown: '#EF4444',
    chart1: '#7BA428',
    chart2: '#3987E5',
    chart3: '#D95926',
  },
  light: {
    // Página gris muy suave y tarjetas blancas encima.
    bgBase: '#F6F7F9',
    bgSubtle: '#F3F4F7',
    bgSurface: '#FFFFFF',
    bgRaised: '#FFFFFF',
    borderSubtle: '#E6E8EC',
    textPrimary: '#111613',
    textSecondary: '#55615A',
    accentBg: '#A3E635',
    // Sobre blanco el lima no se usa como texto: `accentText` es el verde oscuro.
    accentFg: '#111613',
    accentText: '#4D7C0F',
    statusUp: '#15803D',
    statusDown: '#DC2626',
    chart1: '#4D7C0F',
    chart2: '#2A78D6',
    chart3: '#EB6834',
  },
} as const

export type ColorScheme = keyof typeof palette
export type Palette = { [Token in keyof (typeof palette)['dark']]: string }

/** `rounded-2xl` contenedores grandes, `rounded-xl` tarjetas, `rounded-full` botones y filtros. */
export const radius = { container: 16, card: 12, pill: 999 } as const

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

/**
 * Las familias que carga `_layout.tsx`. Cada peso es su propio archivo: en Android, `fontWeight` sobre una
 * fuente propia cae a la del sistema, así que los estilos no lo usan.
 */
export const fonts = {
  display: 'SpaceGrotesk_700Bold',
  title: 'SpaceGrotesk_600SemiBold',
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const

/** Space Grotesk en display y títulos; Inter en el texto. Igual en Claro y Oscuro. */
export const type = {
  display: { fontFamily: fonts.display, fontSize: 28, letterSpacing: -0.7, lineHeight: 32 },
  title: { fontFamily: fonts.title, fontSize: 20, letterSpacing: -0.4, lineHeight: 24 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
} as const

/** Precios, porcentajes, conteos y progreso de sets: siempre con cifras del mismo ancho (Inter las trae). */
export const tabularNums = { fontVariant: ['tabular-nums'] } as const

/** Un precio o un conteo: Inter con cifras tabulares. */
export const numeric = { fontFamily: fonts.semibold, ...tabularNums } as const
