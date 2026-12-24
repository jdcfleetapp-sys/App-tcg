import { useSyncExternalStore } from 'react'
import { safeSetItem } from './storage'

type Theme = 'dark' | 'light'

const CHANGED = 'kardexia-theme'

function current(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

function subscribe(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current)
}

export function toggleTheme(): void {
  const next = current() === 'dark' ? 'light' : 'dark'
  const root = document.documentElement
  // Sin transiciones durante el cambio: cada elemento tiene la suya y los colores llegarían desfasados.
  root.dataset.themeSwitching = ''
  root.dataset.theme = next
  void getComputedStyle(root).color
  delete root.dataset.themeSwitching
  try {
    safeSetItem('app-tcg.theme', next)
  } catch {
    // El navegador puede bloquear localStorage.
  }
  window.dispatchEvent(new Event(CHANGED))
}
