/** Los mismos tokens de `docs/DESIGN.md`, sección 3. Un color nuevo se agrega allá primero. */
export const palette = {
  dark: {
    bgBase: '#0B0E0C',
    bgSubtle: '#101410',
    bgSurface: '#141916',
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
    bgBase: '#FFFFFF',
    bgSubtle: '#F5F7F5',
    bgSurface: '#FFFFFF',
    borderSubtle: '#E3E8E4',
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

export const type = {
  display: { fontSize: 28, fontWeight: '800', letterSpacing: -0.7, lineHeight: 32 },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, lineHeight: 24 },
  body: { fontSize: 15, fontWeight: '400', lineHeight: 22 },
  label: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
} as const

/** Precios, porcentajes y progreso de sets: siempre con cifras del mismo ancho. */
export const tabularNums = { fontVariant: ['tabular-nums'] } as const
