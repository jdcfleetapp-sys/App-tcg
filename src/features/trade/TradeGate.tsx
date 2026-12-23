import { AccessGate } from '../../components/AccessGate'

const POINTS = [
  { title: 'Calcula cambios justos en tiempo real con precio de mercado' },
  { title: 'Descuenta y suma cartas en tus carpetas al cerrar el cambio' },
  { title: 'Guarda historial y exporta resumen para compartir' },
] as const

/** Cambios sin sesión: no se arman borradores anónimos. */
export function TradeGate(props: { onSignIn: () => void; onExplore: () => void }) {
  return <AccessGate title="Entra para armar tus cambios" points={POINTS} {...props} />
}
