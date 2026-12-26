const PAGE_SIZE = 1000

type Page = { data: unknown[] | null; error: { message: string; code?: string } | null }

/**
 * Supabase corta cada lectura en 1,000 filas sin avisar. Pide páginas hasta terminar.
 * La consulta debe traer un orden único; si no, una fila puede repetirse o faltar entre páginas.
 */
export async function readAllRows(page: (from: number, to: number) => PromiseLike<Page>): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const batch = (data ?? []) as Record<string, unknown>[]
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) return rows
  }
}
