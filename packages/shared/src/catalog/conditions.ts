import type { CardCondition } from '../pricing/priceEngine.ts'

export const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

export const CONDITION_TONE: Record<CardCondition, string> = {
  NM: '#059669',
  LP: '#dff25a',
  MP: '#f59e0b',
  HP: '#f97316',
  DMG: '#ef4444',
}

export const CONDITION_GUIDE: {
  id: CardCondition
  name: string
  summary: string
}[] = [
  {
    id: 'NM',
    name: 'Near Mint',
    summary: 'Esquinas afiladas, bordes sin blanco, superficie lisa y holo sin marcas. Lista para carpeta.',
  },
  {
    id: 'LP',
    name: 'Lightly Played',
    summary: 'Un toque de blanco en una o dos esquinas. Algún rayón leve que no cruza el arte. El holo sigue parejo.',
  },
  {
    id: 'MP',
    name: 'Moderately Played',
    summary: 'Esquinas redondeadas y bordes con blanco visible. Rayones en la superficie o en el holo, sin pliegues.',
  },
  {
    id: 'HP',
    name: 'Heavily Played',
    summary: 'Esquinas muy gastadas, bordes pelados y varios rayones. Puede tener una arruga leve. El holo está marcado.',
  },
  {
    id: 'DMG',
    name: 'Damaged',
    summary: 'Pliegue, rotura, mancha o holo levantado. Se puede jugar, pero no está para coleccionar en carpeta.',
  },
]
