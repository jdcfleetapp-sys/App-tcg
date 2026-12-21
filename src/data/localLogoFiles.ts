/** Archivos reales en `public/logos/`. No pedir rutas que el SPA devolvería como HTML. */
export const LOCAL_LOGO_FILES = new Set([
  '2011bw.png',
  '2012bw.png',
  '2014xy.png',
  '2015xy.png',
  '2016xy.png',
  '2017sm.png',
  '2018sm.png',
  '2019sm.png',
  '2021swsh.png',
  '2022swsh.png',
  '2023sv.png',
  '2024sv.png',
  '30th-c-en.png',
  '30th-c-es.png',
  '30th-es.png',
  '30th.png',
  'B1a.png',
  'B2a.png',
  'bog.png',
  'bwp.png',
  'cel25cc.png',
  'dpp.png',
  'ex5.5.png',
  'hsp.png',
  'me06-en.png',
  'me06-es.png',
  'mee.png',
  'mep.png',
  'mfb.png',
  'rc.png',
  'sm3.5.png',
  'sm7.5.png',
  'sma.png',
  'smp.png',
  'sv05.png',
  'sve.png',
  'svp.png',
  'swsh10tg.png',
  'swsh11tg.png',
  'swsh12.5gg.png',
  'swsh12tg.png',
  'swsh4.5sv.png',
  'swsh9tg.png',
  'swshp.png',
  'tk-bw-e.png',
  'tk-bw-z.png',
  'tk-sm-l.png',
  'tk-sm-r.png',
  'tk-xy-b.png',
  'tk-xy-latio.png',
  'tk-xy-latia.png',
  'tk-xy-n.png',
  'tk-xy-p.png',
  'tk-xy-su.png',
  'tk-xy-sy.png',
  'tk-xy-w.png',
  'wp.png',
  'xyp.png',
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
