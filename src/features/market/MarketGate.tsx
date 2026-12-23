import { AccessGate } from '../../components/AccessGate'
import { MARKET_AVAILABILITY } from '../../services/market'

const POINTS = [
  { title: 'Radar de Producto Cerrado', detail: 'Ofertas con precio por sobre.' },
  { title: 'Cartas sueltas y gradeadas', detail: 'De tiendas verificadas.' },
  { title: 'Contacto directo', detail: 'Sin comisiones.' },
] as const

/** Mercado sin sesión. Las páginas `/tienda/:slug` siguen siendo públicas. */
export function MarketGate(props: { onSignIn: () => void; onExplore: () => void }) {
  return <AccessGate title="Entra para ver Mercado" lead={MARKET_AVAILABILITY} points={POINTS} {...props} />
}
