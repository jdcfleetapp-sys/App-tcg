/** `1 carta`, `2 cartas`, `0 cartas`. `many` se escribe cuando el plural no es solo agregar una `s`. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('es-MX')} ${count === 1 ? one : many}`
}
