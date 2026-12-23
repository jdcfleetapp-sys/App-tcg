import { useEffect } from 'react'

/** Foto ampliada sobre la página. Flechas para cambiar y Escape para cerrar. */
export function PhotoLightbox({
  urls,
  index,
  onIndex,
  onClose,
}: {
  urls: string[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
}) {
  const many = urls.length > 1
  const url = urls[index]

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
      if (urls.length < 2) return
      if (event.key === 'ArrowRight') onIndex((index + 1) % urls.length)
      if (event.key === 'ArrowLeft') onIndex((index - 1 + urls.length) % urls.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [urls.length, index, onIndex, onClose])

  if (!url) return null
  const control = 'absolute z-10 grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-lg text-paper'
  return (
    <div role="dialog" aria-modal="true" aria-label="Foto ampliada" className="fixed inset-0 z-[80] grid place-items-center p-4">
      <button type="button" aria-label="Cerrar foto" className="absolute inset-0 bg-black/80" onClick={onClose} />
      <img src={url} alt={`Foto ${index + 1} de ${urls.length}`} className="relative max-h-[85dvh] max-w-full rounded-xl object-contain" />
      <button type="button" aria-label="Cerrar" autoFocus onClick={onClose} className={`${control} top-4 right-4`}>
        ×
      </button>
      {many ? (
        <>
          <button
            type="button"
            aria-label="Foto anterior"
            onClick={() => onIndex((index - 1 + urls.length) % urls.length)}
            className={`${control} top-1/2 left-4 -translate-y-1/2`}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Foto siguiente"
            onClick={() => onIndex((index + 1) % urls.length)}
            className={`${control} top-1/2 right-4 -translate-y-1/2`}
          >
            ›
          </button>
        </>
      ) : null}
    </div>
  )
}
