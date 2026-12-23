/** Archivos reales en `public/logos/`. No pedir rutas que el SPA devolvería como HTML. */
export const LOCAL_LOGO_FILES = new Set([
  '2011bw.webp',
  '2012bw.webp',
  '2014xy.webp',
  '2015xy.webp',
  '2016xy.webp',
  '2017sm.webp',
  '2018sm.webp',
  '2019sm.webp',
  '2021swsh.webp',
  '2022swsh.webp',
  '2023sv.webp',
  '2024sv.webp',
  '30th-c-en.webp',
  '30th-c-es.webp',
  '30th-es.webp',
  '30th.webp',
  'B1a.webp',
  'B2a.webp',
  'bog.webp',
  'bwp.webp',
  'cel25cc.webp',
  'dpp.webp',
  'ex5.5.webp',
  'hsp.webp',
  'me06-en.webp',
  'me06-es.webp',
  'mee.webp',
  'mep.webp',
  'mfb.webp',
  'rc.webp',
  'sm3.5.webp',
  'sm7.5.webp',
  'sma.webp',
  'smp.webp',
  'sv05.webp',
  'sve.webp',
  'svp.webp',
  'swsh10tg.webp',
  'swsh11tg.webp',
  'swsh12.5gg.webp',
  'swsh12tg.webp',
  'swsh4.5sv.webp',
  'swsh9tg.webp',
  'swshp.webp',
  'tk-bw-e.webp',
  'tk-bw-z.webp',
  'tk-sm-l.webp',
  'tk-sm-r.webp',
  'tk-xy-b.webp',
  'tk-xy-latio.webp',
  'tk-xy-latia.webp',
  'tk-xy-n.webp',
  'tk-xy-p.webp',
  'tk-xy-su.webp',
  'tk-xy-sy.webp',
  'tk-xy-w.webp',
  'wp.webp',
  'xyp.webp',
])

export function localLogoUrl(file: string): string | null {
  return LOCAL_LOGO_FILES.has(file) ? `/logos/${file}` : null
}

const japaneseLogoFiles = import.meta.glob('../../public/logos/jp/*.{png,webp,jpg,jpeg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const japaneseLogos = new Map<string, string>()
for (const [path, url] of Object.entries(japaneseLogoFiles)) {
  const file = path.split('/').pop()?.replace(/\.(png|webp|jpe?g)$/i, '').toLowerCase()
  if (file && typeof url === 'string') japaneseLogos.set(file, url)
}

export function japaneseLocalLogo(setId: string): string | null {
  return japaneseLogos.get(setId.trim().toLowerCase()) ?? null
}
