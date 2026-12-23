/** Regenera `src/data/setReleaseDates.ts` con las fechas de TCGdex. Uso: node scripts/update-set-dates.mjs */
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://api.tcgdex.net/v2/en'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

async function readJson(path) {
  const response = await fetch(`${API}${path}`)
  if (!response.ok) throw new Error(`TCGdex respondió ${response.status} en ${path}`)
  return response.json()
}

function isPocket(set) {
  return /^(?:tcgp|a[123]|p-a)/i.test(set.id) || /\/tcgp\//i.test(`${set.logo ?? ''} ${set.symbol ?? ''}`)
}

const series = await readJson('/series')
const lists = await Promise.all([
  readJson('/sets'),
  ...series.filter((serie) => serie.id !== 'tcgp').map(async (serie) => (await readJson(`/series/${serie.id}`)).sets ?? []),
])
const ids = [...new Set(lists.flat().filter((set) => set.id && !isPocket(set)).map((set) => set.id))]
const dates = []
let index = 0
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (index < ids.length) {
      const id = ids[index++]
      const { releaseDate } = await readJson(`/sets/${encodeURIComponent(id)}`)
      if (/^\d{4}-\d{2}-\d{2}$/.test(releaseDate ?? '')) dates.push([id, releaseDate])
    }
  }),
)
dates.sort((a, b) => a[1].localeCompare(b[1]) || (a[0] < b[0] ? -1 : 1))
const rows = dates.map(([id, date]) => `  ${/^[a-z_]\w*$/i.test(id) ? id : `'${id}'`}: '${date}',`).join('\n')
writeFileSync(
  resolve(root, 'src/data/setReleaseDates.ts'),
  `/** Fechas de lanzamiento según TCGdex. Generado por \`scripts/update-set-dates.mjs\`. */\nexport const SET_RELEASE_DATES: Record<string, string> = {\n${rows}\n}\n`,
)
console.log(`${dates.length} de ${ids.length} expansiones con fecha.`)
