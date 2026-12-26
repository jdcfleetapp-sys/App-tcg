export * from '@kardexia/shared/data/localLogoFiles'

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

export function webJapaneseLogo(setId: string): string | null {
  return japaneseLogos.get(setId.trim().toLowerCase()) ?? null
}
