import type { ReactNode } from 'react'

const PACK = (x: number, y: number) => (
  <g key={`${x}-${y}`}>
    <rect x={x} y={y} width="14" height="24" rx="1.5" />
    <path d={`M${x} ${y + 4}h14M${x} ${y + 20}h14`} />
  </g>
)

const ART: Record<string, ReactNode> = {
  ETB: (
    <>
      <rect x="12" y="20" width="40" height="32" rx="2" />
      <path d="M12 30h40M26 41h12" />
    </>
  ),
  'Booster Box': (
    <>
      <path d="M10 26 18 14h28l8 12v26H10z" />
      <path d="M10 26h44M24 26v26M40 26v26" />
    </>
  ),
  'Booster Bundle': <>{[8, 25, 42].map((x) => PACK(x, 20))}</>,
  UPC: (
    <>
      <rect x="10" y="12" width="44" height="40" rx="2" />
      <rect x="16" y="18" width="32" height="28" rx="1" />
      <path d="m32 24 2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.8 5.4-.7z" />
    </>
  ),
  'Tin / Colección': (
    <>
      <rect x="14" y="16" width="36" height="36" rx="6" />
      <path d="M14 26h36" />
      <circle cx="32" cy="39" r="6" />
    </>
  ),
  'Mystery Box': (
    <>
      <rect x="12" y="16" width="40" height="38" rx="2" />
      <path d="M12 25h40M27 35a5 5 0 1 1 7 4.6c-1.6.8-2 1.6-2 3.4M32 47.5v.1" />
    </>
  ),
  Blister: (
    <>
      <rect x="10" y="8" width="44" height="48" rx="2" />
      <path d="M28 14h8" />
      {[16, 34].map((x) => PACK(x, 24))}
    </>
  ),
}

/** Imagen por defecto del producto sellado cuando el vendedor no sube foto. */
export function SealedTypeArt({ type, className }: { type: string | null; className: string }) {
  return (
    <span className={`grid place-items-center overflow-hidden border border-line bg-subtle text-muted ${className}`}>
      <svg
        viewBox="0 0 64 64"
        role="img"
        aria-label={type ?? 'Producto sellado'}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="h-3/4 w-3/4"
      >
        {ART[type ?? ''] ?? ART.ETB}
      </svg>
    </span>
  )
}
