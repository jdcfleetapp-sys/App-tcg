export function CardGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <ul
      className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6"
      aria-hidden
      aria-busy="true"
    >
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="aspect-[2.5/3.5] animate-pulse bg-subtle" />
          <div className="space-y-2 p-3">
            <div className="h-4 w-4/5 animate-pulse rounded bg-line" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-line" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-line" />
          </div>
        </li>
      ))}
    </ul>
  )
}
