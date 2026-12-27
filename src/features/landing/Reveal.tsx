import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'

type RevealProps = {
  children: ReactNode
  as?: 'div' | 'li'
  id?: string
  className?: string
  /** Espera en ms, para escalonar elementos vecinos. */
  delay?: number
  /** Entra al montar, sin esperar al scroll. */
  onMount?: boolean
}

/**
 * Entrada suave, una sola vez, al llegar con el scroll. Con movimiento reducido el CSS lo deja visible desde el inicio.
 * `data-shown` permite que un hijo arranque su propia animación con `group-data-shown/reveal`.
 */
export function Reveal({ children, as: Tag = 'div', id, className = '', delay = 0, onMount = false }: RevealProps) {
  const ref = useRef<HTMLElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (onMount || !('IntersectionObserver' in window)) {
      // Primero se pinta el estado inicial; si no, no habría transición.
      void element.offsetWidth
      setShown(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        observer.disconnect()
        setShown(true)
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [onMount])

  return (
    <Tag
      ref={ref as Ref<HTMLDivElement & HTMLLIElement>}
      id={id}
      data-shown={shown ? '' : undefined}
      style={{ transitionDelay: `${delay}ms` }}
      className={`group/reveal transition-[opacity,translate] duration-600 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none ${
        shown ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
      } ${className}`}
    >
      {children}
    </Tag>
  )
}
