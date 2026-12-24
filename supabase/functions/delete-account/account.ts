/** Buckets con archivos de usuarios, siempre bajo `{userId}/`. */
export const USER_BUCKETS = ['avatars', 'listing-photos', 'seller-photos', 'store-branding'] as const

const PAGE = 100

type Failure = { message: string } | null
type Entry = { name: string; id: string | null }

/** Lo que se usa del cliente con `service_role`. Así se puede probar sin red. */
export type AdminClient = {
  storage: {
    from(bucket: string): {
      list(path: string, options: { limit: number; offset: number }): Promise<{ data: Entry[] | null; error: Failure }>
      remove(paths: string[]): Promise<{ error: Failure }>
    }
  }
  from(table: string): {
    delete(): { eq(column: string, value: string): PromiseLike<{ error: Failure }> }
  }
  auth: { admin: { deleteUser(id: string): Promise<{ error: Failure }> } }
}

function check(step: string, error: Failure) {
  if (error) throw new Error(`${step}: ${error.message}`)
}

/** Rutas de todos los archivos de una carpeta, incluidas sus subcarpetas (`listing-photos` usa una por publicación). */
async function listFiles(client: AdminClient, bucket: string, folder: string): Promise<string[]> {
  const files: string[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await client.storage.from(bucket).list(folder, { limit: PAGE, offset })
    check(`listar ${bucket}`, error)
    for (const entry of data ?? []) {
      const path = `${folder}/${entry.name}`
      // Storage devuelve las carpetas sin id.
      if (entry.id == null) files.push(...(await listFiles(client, bucket, path)))
      else files.push(path)
    }
    if ((data ?? []).length < PAGE) return files
  }
}

/**
 * Borra una cuenta completa. Si algo falla se detiene antes de borrar el usuario, y se puede repetir.
 *
 * Todo lo demás cae por `ON DELETE CASCADE` desde `auth.users` → `profiles`. Dos cosas van a mano:
 * - `market_listings`: borrar las carpetas pone `binder_card_id = null` en sus publicaciones, y ese cambio pasa por
 *   `enforce_free_listing_cap()`, que exige la sesión del dueño. Quitarlas antes evita depender del orden de la cascada.
 * - `scan_quota`: guarda el id como texto, sin llave foránea.
 */
export async function deleteAccount(client: AdminClient, userId: string): Promise<void> {
  for (const bucket of USER_BUCKETS) {
    const files = await listFiles(client, bucket, userId)
    for (let index = 0; index < files.length; index += PAGE) {
      const { error } = await client.storage.from(bucket).remove(files.slice(index, index + PAGE))
      check(`borrar ${bucket}`, error)
    }
  }
  check('borrar publicaciones', (await client.from('market_listings').delete().eq('user_id', userId)).error)
  // Un contador por función: escáner, precios gradeados y actualización de precios.
  for (const kind of ['user', 'graded', 'prices']) {
    check('borrar cuota', (await client.from('scan_quota').delete().eq('subject', `${kind}:${userId}`)).error)
  }
  check('borrar usuario', (await client.auth.admin.deleteUser(userId)).error)
}
