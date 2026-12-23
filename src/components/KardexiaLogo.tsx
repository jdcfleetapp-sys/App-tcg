type KardexiaLogoProps = {
  variant?: 'mark' | 'full'
  className?: string
}

function Mark({ alt, className }: { alt: string; className: string }) {
  return (
    <span className={`inline-flex shrink-0 overflow-hidden rounded-lg bg-[#101410] ${className}`}>
      <img src="/brand/kardexia-mark.webp" width={192} height={192} decoding="async" alt={alt} className="h-full w-full object-cover" />
    </span>
  )
}

export function KardexiaLogo({ variant = 'full', className }: KardexiaLogoProps) {
  if (variant === 'mark') {
    return <Mark alt="Kardexia" className={`aspect-square ${className ?? 'h-9 w-9'}`} />
  }

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className ?? ''}`}>
      <Mark alt="" className="aspect-square h-8 w-8" />
      <span className="truncate font-display text-lg leading-none font-bold tracking-tight text-current sm:text-xl">
        Kardexia
      </span>
    </span>
  )
}
