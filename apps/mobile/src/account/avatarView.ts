export type AvatarView = { kind: 'icon' } | { kind: 'photo'; uri: string } | { kind: 'initial'; text: string }

type AvatarAccount = { userId: string | null; profile: { displayName?: string | null; avatarUrl?: string | null } | null }

/**
 * Qué muestra el avatar del encabezado. Sin sesión siempre es el ícono genérico, y un perfil que sigue en memoria solo
 * cuenta si es de la cuenta abierta: nunca aparece la inicial ni la foto de la anterior.
 */
export function avatarView(user: { id: string; email?: string | null } | null, account: AvatarAccount): AvatarView {
  if (!user) return { kind: 'icon' }
  const profile = account.userId === user.id ? account.profile : null
  if (profile?.avatarUrl) return { kind: 'photo', uri: profile.avatarUrl }
  const text = (profile?.displayName?.trim() || user.email?.trim() || '').slice(0, 1).toUpperCase()
  return text ? { kind: 'initial', text } : { kind: 'icon' }
}
