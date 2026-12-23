/** Nombre para mostrar. Sin nombre configurado usa lo que va antes de la @, para no repetir el correo. */
export function accountName(names: (string | null | undefined)[], email: string | null | undefined): string {
  const name = names.map((value) => value?.trim()).find((value) => value && value !== email)
  return name || email?.split('@')[0] || 'Cuenta'
}
