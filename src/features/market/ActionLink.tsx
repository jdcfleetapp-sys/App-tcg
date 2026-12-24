/** Botón del pie de una tarjeta. Queda por encima del área que abre la ficha. */
export function ActionLink({ action, onFollow }: { action: { label: string; href: string }; onFollow?: () => void }) {
  return (
    <div className="mt-auto pt-3">
      <a
        href={action.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        onClick={(event) => {
          event.stopPropagation()
          onFollow?.()
        }}
        className="relative z-10 flex min-h-10 w-full items-center justify-center rounded-full border border-line px-3 text-sm font-medium text-paper transition-colors hover:border-accent-text hover:text-accent-text"
      >
        {action.label}
      </a>
    </div>
  )
}
