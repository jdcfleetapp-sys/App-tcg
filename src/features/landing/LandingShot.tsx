import { useState } from 'react'

type LandingShotProps = {
  /** Nombre del archivo dentro de `public/landing/`. */
  file: string
  alt: string
  /** Captura vertical para teléfono: marco 9/16 en móvil y `file` en 16/10 desde `sm`. */
  mobileFile?: string
  /** La del hero se pide de inmediato; las demás, al acercarse. */
  priority?: boolean
  /** Línea fina que recorre el marco una vez, al entrar el `Reveal` que lo contiene. */
  scanLine?: boolean
}

export function LandingShot({ file, alt, mobileFile, priority = false, scanLine = false }: LandingShotProps) {
  const [missing, setMissing] = useState(false)

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-line bg-subtle ${
        mobileFile ? 'mx-auto aspect-[9/16] max-w-xs sm:aspect-[16/10] sm:max-w-none' : 'aspect-[16/10]'
      }`}
    >
      {missing ? (
        <div role="img" aria-label={alt} className="grid h-full place-content-center gap-1 p-6 text-center">
          <p className="text-sm font-medium break-all text-muted">
            {mobileFile ? (
              <>
                <span className="sm:hidden">{mobileFile}</span>
                <span className="hidden sm:inline">{file}</span>
              </>
            ) : (
              file
            )}
          </p>
          <p className="text-xs text-muted tabular-nums">
            {mobileFile ? (
              <>
                <span className="sm:hidden">9/16</span>
                <span className="hidden sm:inline">16/10</span>
              </>
            ) : (
              '16/10'
            )}
          </p>
        </div>
      ) : (
        <picture>
          {mobileFile ? <source media="(max-width: 639px)" srcSet={`/landing/${mobileFile}`} /> : null}
          <img
            src={`/landing/${file}`}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onError={() => setMissing(true)}
            className="absolute inset-0 h-full w-full object-contain"
          />
        </picture>
      )}
      {scanLine ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 border-t border-lime opacity-0 motion-safe:group-data-shown/reveal:animate-landing-scan"
        />
      ) : null}
    </div>
  )
}
