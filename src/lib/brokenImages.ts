/** Imágenes que no existen en el servidor, para no volver a pedirlas al cambiar de pestaña o de filtro. */
const broken = new Set<string>()

export function isBroken(url: string): boolean {
  return broken.has(url)
}

/** Se llama cuando otra imagen de la misma carta sí cargó: así un corte de red no marca nada. */
export function confirmBroken(urls: Iterable<string>) {
  for (const url of urls) broken.add(url)
}
