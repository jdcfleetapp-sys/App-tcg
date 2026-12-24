import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deleteAccount, type AdminClient } from './account'

const ME = 'yo'

/** Storage en memoria con el mismo formato de `list`: las carpetas no traen id. */
function fake(files: Record<string, string[]>, failing?: string) {
  const log: string[] = []
  const error = (step: string) => (step === failing ? { message: 'falla' } : null)
  const client: AdminClient = {
    storage: {
      from: (bucket) => ({
        async list(path, { limit, offset }) {
          const inside = (files[bucket] ?? []).filter((file) => file.startsWith(`${path}/`)).map((file) => file.slice(path.length + 1))
          const entries = [...new Set(inside.map((file) => file.split('/')[0]))].map((name) => ({
            name,
            id: inside.includes(name) ? name : null,
          }))
          return { data: entries.slice(offset, offset + limit), error: null }
        },
        async remove(paths) {
          log.push(`remove ${bucket}`)
          if (!error(bucket)) files[bucket] = files[bucket].filter((file) => !paths.includes(file))
          return { error: error(bucket) }
        },
      }),
    },
    from: (table) => ({
      delete: () => ({
        async eq(column, value) {
          log.push(`${table} ${column}=${value}`)
          return { error: error(table) }
        },
      }),
    }),
    auth: {
      admin: {
        async deleteUser(id) {
          log.push(`user ${id}`)
          return { error: null }
        },
      },
    },
  }
  return { client, log, files }
}

describe('deleteAccount', () => {
  it('borra todos los archivos propios, con subcarpetas y más de una página, y nada ajeno', async () => {
    const many = Array.from({ length: 130 }, (_, index) => `${ME}/pub-${index}/foto.webp`)
    const { client, log, files } = fake({
      avatars: [`${ME}/a.webp`, 'otra/a.webp', `${ME}-2/a.webp`],
      'listing-photos': [...many, 'otra/pub/foto.webp'],
      'seller-photos': [],
      'store-branding': [`${ME}/logo.webp`, `${ME}/banner.webp`, 'otra/logo.webp'],
    })
    await deleteAccount(client, ME)
    assert.deepEqual(files, { avatars: ['otra/a.webp', `${ME}-2/a.webp`], 'listing-photos': ['otra/pub/foto.webp'], 'seller-photos': [], 'store-branding': ['otra/logo.webp'] })
    assert.deepEqual(log.slice(-5), [
      `market_listings user_id=${ME}`,
      `scan_quota subject=user:${ME}`,
      `scan_quota subject=graded:${ME}`,
      `scan_quota subject=prices:${ME}`,
      `user ${ME}`,
    ])
  })

  it('no borra el usuario si falla un paso anterior', async () => {
    for (const step of ['avatars', 'market_listings', 'scan_quota']) {
      const { client, log } = fake({ avatars: [`${ME}/a.webp`] }, step)
      await assert.rejects(deleteAccount(client, ME), /falla/)
      assert.ok(!log.includes(`user ${ME}`), step)
    }
  })
})
