/** Carta con su ilustración y dos renglones de texto. Mismo trazo que los demás íconos. */
export function CardIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
      <path d="M8.5 6.5h7v5h-7zM8.5 15h7M8.5 18h4" />
    </svg>
  )
}
