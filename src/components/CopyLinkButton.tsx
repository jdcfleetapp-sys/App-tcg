import { useEffect, useState } from 'react'

/** Copia un enlace y lo confirma en el propio botón. Si el navegador no deja, muestra el enlace para copiarlo a mano. */
export function CopyLinkButton({ url, label, className }: { url: string; label: string; className: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('idle'), 2000)
    return () => window.clearTimeout(timer)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setState('copied')
    } catch {
      setState('failed')
    }
  }

  return (
    <>
      <button type="button" onClick={() => void copy()} className={className}>
        <span aria-live="polite">{state === 'copied' ? 'Enlace copiado' : label}</span>
      </button>
      {state === 'failed' ? (
        <input
          readOnly
          autoFocus
          value={url}
          aria-label="Enlace de la tienda"
          onFocus={(event) => event.target.select()}
          className="h-10 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm text-paper"
        />
      ) : null}
    </>
  )
}
