import { AccessGate } from '../../components/AccessGate'

const POINTS = [
  { title: 'Lo nuevo de cada versión de Kardexia' },
  { title: 'Avisos de mantenimiento con anticipación' },
  { title: 'Respuestas a tus solicitudes en la campana' },
] as const

/** Los anuncios son para cuentas: la base no los da sin sesión. */
export function NewsGate(props: { onSignIn: () => void; onExplore: () => void }) {
  return <AccessGate title="Entra para ver las novedades" points={POINTS} {...props} />
}
