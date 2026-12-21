import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(root, 'public/logos/jp')
const force = process.argv.includes('--force')
const HEADERS = { 'User-Agent': 'app-tcg/0.1 (kardexia-jp-logo-fetcher)' }

function loadJapaneseNames() {
  const raw = readFileSync(resolve(root, 'src/data/japaneseSetNames.ts'), 'utf8')
  const map = new Map()
  for (const match of raw.matchAll(/^\s*"([^"]+)":\s*"([^"]+)"/gm)) {
    map.set(match[1].toLowerCase(), match[2])
  }
  return map
}

function httpsGetBuffer(url, redirects = 5) {
  return new Promise((resolvePromise, reject) => {
    const req = https.get(url, { headers: HEADERS, timeout: 20000 }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume()
        const next = new URL(res.headers.location, url).toString()
        httpsGetBuffer(next, redirects - 1).then(resolvePromise, reject)
        return
      }
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error(`HTTP ${res.statusCode} for ${url}`))
        return
      }
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolvePromise(Buffer.concat(chunks)))
    })
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout for ${url}`))
    })
  })
}

async function httpsGetJson(url) {
  const buf = await httpsGetBuffer(url)
  const text = buf.toString('utf8')
  if (text.trimStart().startsWith('<')) throw new Error(`HTML response from ${url}`)
  return JSON.parse(text)
}

async function resolveBulbaUrls(titles) {
  const found = new Map()
  for (let i = 0; i < titles.length; i += 40) {
    const chunk = titles.slice(i, i + 40)
    const url = `https://archives.bulbagarden.net/w/api.php?action=query&prop=imageinfo&iiprop=url&format=json&titles=${encodeURIComponent(chunk.join('|'))}`
    const data = await httpsGetJson(url)
    for (const page of Object.values(data.query?.pages ?? {})) {
      const imgUrl = page.imageinfo?.[0]?.url
      if (page.title && imgUrl) found.set(page.title.toLowerCase(), imgUrl)
    }
  }
  return found
}

function isGoodJpLogoTitle(title, setId) {
  const lower = title.toLowerCase()
  if (!lower.startsWith('file:') || !lower.includes('logo')) return false
  if (/(indonesian|thai|chinese|korean|traditional|simplified|\btc\b|\ben\b|\bes\b|\bfr\b|\bde\b|\bit\b|\bpt\b|puzzle|booster|pack|symbol|deck|box)/i.test(lower)) {
    return false
  }
  const idLower = setId.toLowerCase()
  return lower.includes(`${idLower} `) || lower.includes('logo jp') || lower.includes('logo.png')
}

async function searchBulbaLogo(setId, enName) {
  const queries = [`${setId} Logo JP`, `${setId} Logo`, enName ? `${enName} Logo JP` : null, enName ? `${enName} Logo` : null].filter(Boolean)
  for (const q of queries) {
    const url = `https://archives.bulbagarden.net/w/api.php?action=query&list=search&srnamespace=6&srlimit=8&format=json&srsearch=${encodeURIComponent(q)}`
    const data = await httpsGetJson(url)
    const hits = (data.query?.search ?? []).map((item) => item.title)
    const match = hits.find((t) => isGoodJpLogoTitle(t, setId))
    if (match) {
      const resolved = await resolveBulbaUrls([match])
      const imgUrl = resolved.get(match.toLowerCase())
      if (imgUrl) return { title: match, url: imgUrl }
    }
  }
  return null
}

function isNearWhite(r, g, b, threshold = 232) {
  return r >= threshold && g >= threshold && b >= threshold && Math.max(r, g, b) - Math.min(r, g, b) <= 24
}

async function processAndSaveWebp(inputBuf, outPath) {
  let image = sharp(inputBuf).ensureAlpha()
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info

  const px = (x, y) => {
    const idx = (y * w + x) * 4
    return [data[idx], data[idx + 1], data[idx + 2], data[idx + 3], idx]
  }

  const corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)]
  const opaqueWhiteCorners = corners.filter(([r, g, b, a]) => a >= 240 && isNearWhite(r, g, b)).length

  if (opaqueWhiteCorners >= 2) {
    const visited = new Uint8Array(w * h)
    const queue = []
    const enqueueIfBg = (x, y) => {
      const pos = y * w + x
      if (visited[pos]) return
      const [r, g, b, a] = px(x, y)
      if (a < 10 || isNearWhite(r, g, b)) {
        visited[pos] = 1
        queue.push(x, y)
      }
    }

    for (let x = 0; x < w; x += 1) {
      enqueueIfBg(x, 0)
      enqueueIfBg(x, h - 1)
    }
    for (let y = 0; y < h; y += 1) {
      enqueueIfBg(0, y)
      enqueueIfBg(w - 1, y)
    }

    let head = 0
    while (head < queue.length) {
      const x = queue[head++]
      const y = queue[head++]
      const idx = (y * w + x) * 4
      data[idx + 3] = 0
      if (x > 0) enqueueIfBg(x - 1, y)
      if (x + 1 < w) enqueueIfBg(x + 1, y)
      if (y > 0) enqueueIfBg(x, y - 1)
      if (y + 1 < h) enqueueIfBg(x, y + 1)
    }

    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const idx = (y * w + x) * 4
        if (data[idx + 3] === 0) continue
        const r = data[idx]
        const g = data[idx + 1]
        const b = data[idx + 2]
        if (isNearWhite(r, g, b, 200)) {
          const touchesTransparent =
            data[((y - 1) * w + x) * 4 + 3] === 0 ||
            data[((y + 1) * w + x) * 4 + 3] === 0 ||
            data[(y * w + (x - 1)) * 4 + 3] === 0 ||
            data[(y * w + (x + 1)) * 4 + 3] === 0
          if (touchesTransparent) {
            const lum = (r + g + b) / 3
            data[idx + 3] = Math.max(0, Math.min(255, Math.round((248 - lum) * 4.5)))
          }
        }
      }
    }
    image = sharp(data, { raw: { width: w, height: h, channels: 4 } })
  }

  const output = await image
    .trim({ threshold: 10 })
    .resize({ width: 420, withoutEnlargement: true })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer({ resolveWithObject: true })

  writeFileSync(outPath, output.data)
  return { width: output.info.width, height: output.info.height, bytes: output.data.length }
}

async function main() {
  mkdirSync(outDir, { recursive: true })
  const jpNames = loadJapaneseNames()
  const allSets = await httpsGetJson('https://api.tcgdex.net/v2/ja/sets')
  const prioritySets = allSets.filter((s) => /^(M\d|M-P|SV\d|SV-P|S\d)/i.test(s.id))

  console.log(`Sets JP prioritarios (M / SV / S): ${prioritySets.length}`)

  const specialTitles = new Map([['m6a', 'File:30th Celebration Logo JP.png']])
  const candidateTitles = []
  const toProcess = []
  let skipped = 0

  for (const set of prioritySets) {
    const outPath = resolve(outDir, `${set.id}.webp`)
    if (!force && existsSync(outPath)) {
      skipped += 1
      continue
    }
    const enName = jpNames.get(set.id.toLowerCase()) ?? ''
    const special = specialTitles.get(set.id.toLowerCase())
    const titles = [
      special,
      `File:${set.id} Logo JP.png`,
      enName ? `File:${set.id} ${enName} Logo.png` : null,
      enName ? `File:${enName} Logo JP.png` : null,
    ].filter(Boolean)
    candidateTitles.push(...titles)
    toProcess.push({ set, enName, titles, outPath })
  }

  const directMap = candidateTitles.length > 0 ? await resolveBulbaUrls(candidateTitles) : new Map()

  let saved = 0
  const notFound = []

  for (const item of toProcess) {
    const { set, enName, titles, outPath } = item
    let source = null

    if (set.logo) {
      source = { label: 'TCGdex', url: `${set.logo}.png` }
    }
    if (!source) {
      for (const t of titles) {
        const u = directMap.get(t.toLowerCase())
        if (u) {
          source = { label: t, url: u }
          break
        }
      }
    }
    if (!source) {
      try {
        const hit = await searchBulbaLogo(set.id, enName)
        if (hit) source = { label: hit.title, url: hit.url }
      } catch {
        // continúa al reporte de faltantes
      }
    }

    if (!source) {
      notFound.push({ id: set.id, name: enName || set.name })
      console.log(`[MISS] ${set.id} (${enName || set.name})`)
      continue
    }

    try {
      const buf = await httpsGetBuffer(source.url)
      const info = await processAndSaveWebp(buf, outPath)
      saved += 1
      console.log(`[OK] ${set.id}.webp <- ${source.label} (${info.width}x${info.height}, ${info.bytes} B)`)
    } catch (err) {
      notFound.push({ id: set.id, name: enName || set.name })
      console.log(`[ERR] ${set.id}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  console.log('\n--- Resumen fetch-jp-logos ---')
  console.log(`Descargados y recortados: ${saved}`)
  console.log(`Omitidos (ya existían): ${skipped}`)
  console.log(`No encontrados automáticamente: ${notFound.length}`)
  if (notFound.length > 0) {
    console.log('Lista de setId faltantes:', notFound.map((s) => s.id).join(', '))
    for (const s of notFound) console.log(`  - ${s.id}\t${s.name}`)
  }
}

await main()
