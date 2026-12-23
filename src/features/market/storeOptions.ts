export type StoreOption = { id: string; name: string }

/** Opciones del filtro de tiendas: solo las presentes en los resultados, sin repetir y en orden alfabético. */
export function storeOptions(stores: (StoreOption | null)[]): [string, string][] {
  const names = new Map<string, string>()
  for (const store of stores) if (store) names.set(store.id, store.name)
  return [['all', 'Todas las tiendas'], ...[...names].sort((left, right) => left[1].localeCompare(right[1], 'es'))]
}
