import { Moon, Sun } from 'lucide-react'
import { toggleTheme, useTheme } from '../lib/theme'

export function ThemeToggle({ className }: { className: string }) {
  const light = useTheme() === 'light'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={light ? 'Usar modo oscuro' : 'Usar modo claro'}
      className={`h-10 w-10 shrink-0 touch-manipulation place-items-center rounded-lg border border-line bg-subtle text-paper hover:bg-subtle-hover ${className}`}
    >
      {light ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
    </button>
  )
}
