import { useEffect, useRef, type RefObject } from 'react'

/** Cierra un menú al tocar fuera de él o con Escape. La referencia va en el contenedor del botón y su lista. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void): RefObject<T | null> {
  const root = useRef<T>(null)
  const latest = useRef(close)
  latest.current = close

  useEffect(() => {
    if (!open) return
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) latest.current()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') latest.current()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return root
}
