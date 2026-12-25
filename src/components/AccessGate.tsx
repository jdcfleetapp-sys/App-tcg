import { PRIMARY_BUTTON } from '../lib/formStyles'

export type AccessPoint = { title: string; detail?: string }

/** Pantalla de acceso de una sección que exige cuenta. No consulta nada. */
export function AccessGate({
  title,
  lead,
  points,
  onSignIn,
  onExplore,
}: {
  title: string
  lead?: string
  points: readonly AccessPoint[]
  onSignIn: () => void
  onExplore: () => void
}) {
  return (
    <section aria-labelledby="access-gate-title" className="mx-auto max-w-2xl pt-5 pb-10 text-center sm:py-16">
      <h2 id="access-gate-title" className="font-display text-2xl leading-tight font-bold tracking-tight text-paper sm:text-3xl">
        {title}
      </h2>
      {lead ? <p className="mt-2 text-sm text-muted">{lead}</p> : null}
      <ul className="mt-4 grid gap-2 text-left sm:mt-6 sm:grid-cols-3 sm:gap-3">
        {points.map((point) => (
          <li key={point.title} className="rounded-xl border border-line bg-surface p-3 sm:p-4">
            <p className="font-display text-base leading-tight font-semibold tracking-tight text-paper">{point.title}</p>
            {point.detail ? <p className="mt-1 text-sm text-muted">{point.detail}</p> : null}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onSignIn} className={`mt-4 px-6 sm:mt-6 ${PRIMARY_BUTTON}`}>
        Iniciar sesión gratis
      </button>
      <div className="mt-2">
        <button type="button" onClick={onExplore} className="min-h-10 px-2 text-sm text-accent-text hover:underline">
          Seguir explorando cartas
        </button>
      </div>
    </section>
  )
}
