export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const allowed = (import.meta.env.VITE_ADMIN_EMAILS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0)
  return allowed.includes(email.trim().toLowerCase())
}
