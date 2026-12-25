import { lazy, type ComponentType } from 'react'

/**
 * Pantalla que se descarga al abrirla. Tras un despliegue, el archivo viejo puede ya no existir: `deployReload`
 * recarga la página y aquí llega vacío. Mientras recarga se queda el aviso de carga, no una pantalla de error.
 */
export function lazyPanel<Name extends string, Props>(
  load: () => Promise<Record<Name, ComponentType<Props>>>,
  name: Name,
) {
  return lazy(async () => {
    const module = (await load()) as Record<Name, ComponentType<Props>> | undefined
    return module ? { default: module[name] } : new Promise<never>(() => undefined)
  })
}

export function PanelLoading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <p role="status" className="py-4 text-sm text-muted">
      {label}
    </p>
  )
}
