import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CARD_BACK_BYTES = 186316

function fold(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function isPocket(id) {
  return /^(?:tcgp|a[123]|p-a)/i.test(id)
}

async function statusOf(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'app-tcg/0.1' } })
  const length = Number(response.headers.get('content-length') ?? 0)
  const bytes = length > 0 ? length : (await response.arrayBuffer()).byteLength
  return { ok: response.status === 200 && bytes !== CARD_BACK_BYTES, status: response.status, bytes }
}

async function readJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'app-tcg/0.1' } })
  const text = await response.text()
  if (!response.ok || text.trim().startsWith('<')) return null
  return JSON.parse(text)
}

const english = await readJson('https://api.tcgdex.net/v2/en/sets')
const pokemon = await readJson('https://api.pokemontcg.io/v2/sets?pageSize=250&select=id,name,images')
if (!Array.isArray(english)) {
  console.error('No pude leer los sets de TCGdex.')
  process.exit(1)
}

const ptcgByName = new Map()
for (const row of pokemon?.data ?? []) {
  const logo = row.images?.logo
  if (!logo || logo.includes('images.pokemontcg.io/')) continue
  const name = fold(row.name ?? '')
  const shortName = name.replace(/\bcelebration\b/g, '').replace(/\s+/g, ' ').trim()
  if (name && !ptcgByName.has(name)) ptcgByName.set(name, logo)
  if (shortName && !ptcgByName.has(shortName)) ptcgByName.set(shortName, logo)
}

const missing = []
const sets = english.filter((set) => set.id && !isPocket(set.id))
let index = 0
async function worker() {
  while (index < sets.length) {
    const current = index
    index += 1
    const set = sets[current]
    const local = ['webp', 'png'].some((ext) =>
      [`${set.id}-es.${ext}`, `${set.id}-en.${ext}`, `${set.id}.${ext}`].some((file) => existsSync(resolve(root, 'public/logos', file))),
    )
    if (local) continue
    let remote = false
    if (set.logo) {
      const webp = await statusOf(`${set.logo}.webp`)
      const png = webp.ok ? webp : await statusOf(`${set.logo}.png`)
      remote = png.ok
    }
    if (!remote) {
      const ptcg = ptcgByName.get(fold(set.name ?? ''))
      if (ptcg) remote = (await statusOf(ptcg)).ok
    }
    if (!remote) missing.push({ id: set.id, name: set.name ?? set.id, file: `public/logos/${set.id}.webp` })
  }
}
await Promise.all(Array.from({ length: 8 }, () => worker()))
missing.sort((left, right) => left.id.localeCompare(right.id))
console.log(`${missing.length} sets sin logo válido`)
for (const row of missing) console.log(`${row.id}\t${row.name}\t${row.file}`)
