import { AccessGate } from '../../components/AccessGate'

const POINTS = [
  { title: 'Organiza tus cartas sueltas, variantes y slabs gradeados' },
  { title: 'Controla valuación y precio pagado en privado' },
  { title: 'Comparte carpetas públicas solo cuando tú lo decidas' },
] as const

/** Carpetas sin sesión. Las carpetas compartidas en `/c/:slug` siguen siendo públicas. */
export function BindersGate(props: { onSignIn: () => void; onExplore: () => void }) {
  return <AccessGate title="Entra para ver tus carpetas" points={POINTS} {...props} />
}
