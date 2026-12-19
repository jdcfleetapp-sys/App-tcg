export function pillStyle(active: boolean): {
  backgroundColor: string
  color: string
  fontWeight: number
  border: string
} {
  return active
    ? {
        backgroundColor: 'var(--color-lime)',
        color: 'var(--color-accent-fg)',
        fontWeight: 700,
        border: '1px solid transparent',
      }
    : {
        backgroundColor: 'var(--color-subtle)',
        color: 'var(--color-paper)',
        fontWeight: 500,
        border: '1px solid var(--color-line)',
      }
}
