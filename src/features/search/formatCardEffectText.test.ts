import { describe, expect, it } from 'vitest'
import { formatCardEffectText, translateCardName } from './formatCardEffectText'

describe('energías en el texto de los ataques', () => {
  it('traduce los once tipos en español', () => {
    expect(formatCardEffectText('Descarta 3 Energías Fire unidas a este Pokémon.')).toBe('Descarta 3 Energías Fuego unidas a este Pokémon.')
    expect(formatCardEffectText('Fire Water Grass Lightning Psychic Fighting Darkness Metal Dragon Fairy Colorless')).toBe(
      'Fuego Agua Planta Rayo Psíquico Lucha Oscuridad Metal Dragón Hada Incolora',
    )
  })

  it('deja el texto en inglés como viene y no toca otras palabras', () => {
    expect(formatCardEffectText('Discard 3 Fire Energy.', 'EN')).toBe('Discard 3 Fire Energy.')
    expect(formatCardEffectText('Dragonite usa Firestorm')).toBe('Dragonite usa Firestorm')
  })

  it('traduce Grass dentro del nombre de una Energía en español', () => {
    expect(translateCardName('Energía Grass Creciente')).toBe('Energía Planta Creciente')
  })
})
