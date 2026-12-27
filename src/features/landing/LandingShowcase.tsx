import { LandingShot } from './LandingShot'
import { Reveal } from './Reveal'

const BLOCKS = [
  {
    file: 'feature-card-sheet.webp',
    alt: 'Ficha de una carta con su precio y el historial',
    title: 'Precios reales, sin sorpresas al cambiar.',
    text: 'Cada idioma y cada variante tiene su propio precio. Lo revisas antes de cerrar el trato.',
    points: [
      'Comparador EN vs ES-LATAM e historial 1M / 3M / 6M / 1A',
      'Variantes separadas: Reverse, Holo, Shadowless y 1ª Ed.',
      'Importación CSV en un clic',
    ],
  },
  {
    file: 'feature-scanner.webp',
    alt: 'Escáner de Kardexia con las cartas detectadas en una foto',
    title: 'Escanea hojas enteras en segundos.',
    text: 'Toma la foto, revisa las coincidencias y guarda las cartas en tu carpeta.',
    points: [
      '10 escaneos gratis al día',
      'Detecta cartas en español, inglés y japonés',
      'Vista Tu foto vs. Coincidencia antes de guardar',
    ],
    mobileFile: 'feature-scanner-mobile.webp',
    scanLine: true,
  },
  {
    file: 'feature-trade.webp',
    alt: 'Calculadora de cambios con los dos lados del trato',
    title: 'Cambios justos y radar de producto cerrado.',
    text: 'Ajusta el valor de cada lado y encuentra sellado en oferta sin salir de Kardexia.',
    points: [
      'Porcentajes independientes: 100%, 85%, 80% y 70%',
      'Historial de tratos con balance real',
      'Ofertas en Amazon MX y tiendas verificadas en México',
    ],
  },
] as const

export function LandingShowcase() {
  return (
    <div className="border-y border-line">
      <div className="mx-auto w-full max-w-7xl space-y-20 px-4 py-20 sm:px-6 lg:px-8 lg:space-y-28 lg:py-28">
        {BLOCKS.map((block, index) => (
          <section key={block.file} className="grid items-center gap-8 lg:grid-cols-[5fr_7fr] lg:gap-14 lg:even:grid-cols-[7fr_5fr]">
            <Reveal className={index % 2 === 1 ? 'lg:order-last' : ''}>
              <h2 className="font-display text-[1.75rem] leading-[1.12] font-bold tracking-[-0.025em] text-balance text-paper sm:text-4xl">
                {block.title}
              </h2>
              <p className="mt-4 text-base leading-normal text-muted">{block.text}</p>
              <ul className="mt-6 divide-y divide-line border-y border-line text-[15px] leading-normal text-paper tabular-nums">
                {block.points.map((point) => (
                  <li key={point} className="py-3">
                    {point}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={100}>
              <LandingShot
                file={block.file}
                alt={block.alt}
                mobileFile={'mobileFile' in block ? block.mobileFile : undefined}
                scanLine={'scanLine' in block}
              />
            </Reveal>
          </section>
        ))}
      </div>
    </div>
  )
}
