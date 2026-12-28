import { describe, expect, it } from 'vitest'
import { artFit, catalogArt, nearNumber } from '@kardexia/shared/scanner/artClass'
import { sameCollectorNumber } from '@kardexia/shared/scanner/matchScan'
import { toScanRead, type ScanBody } from '@kardexia/shared/scanner/scanClient'
import { matchScan } from './matchScan'

const card = (body: ScanBody) => toScanRead({ game: 'pokemon', language: 'EN', ...body })
const CORVIKNIGHT: ScanBody = { name: 'Corviknight VMAX', hp: 320, cardMechanic: 'VMAX', art_style: 'trainer_gallery', dominant_palette: 'dark', has_scene_background: true, has_trainer_character: true }
const LUGIA: ScanBody = { name: 'Lugia V', hp: 220, cardMechanic: 'V', art_style: 'alt_art_scene', dominant_palette: 'dark', has_scene_background: true, has_trainer_character: false }
const ids = (match: { candidates: { id: string }[] }) => match.candidates.map((hit) => hit.id)

describe('Corviknight VMAX: Trainer Gallery contra Rainbow Rare', () => {
  it('sin número legible elige TG19 y pide revisar', async () => {
    const match = await matchScan(card(CORVIKNIGHT))
    expect(match.selected?.id).toBe('swsh12tg-TG19')
    expect(match.confidence).toBe('review')
  })

  it('tampoco cae en la Rainbow si el lector la llamó alt_art_scene o solo vio la paleta oscura', async () => {
    for (const patch of [{ art_style: 'alt_art_scene' }, { art_style: 'alt_art_scene', has_trainer_character: false }, { art_style: null }]) {
      const match = await matchScan(card({ ...CORVIKNIGHT, ...patch }))
      expect(match.selected?.id, JSON.stringify(patch)).not.toBe('swsh5-171')
    }
  })

  it('con TG19/TG30 la confirma', async () => {
    const match = await matchScan(card({ ...CORVIKNIGHT, number: 'TG19/TG30' }))
    expect(match.selected?.id).toBe('swsh12tg-TG19')
    expect(match.confidence).toBe('high')
  })

  it('un 171/163 dudoso no le gana a lo que se ve', async () => {
    const match = await matchScan(card({ ...CORVIKNIGHT, number: '171', totalInSet: 163, numberConfidence: 'low' }))
    expect(match.selected?.id).toBe('swsh12tg-TG19')
    expect(match.confidence).toBe('review')
    expect(ids(match).slice(0, 2)).toEqual(['swsh12tg-TG19', 'swsh5-171'])
  })

  it('la Rainbow de verdad se sigue confirmando', async () => {
    const match = await matchScan(card({ ...CORVIKNIGHT, number: '171', totalInSet: 163, art_style: 'rainbow_rare', dominant_palette: 'rainbow', has_trainer_character: false, has_scene_background: false }))
    expect(match.selected?.id).toBe('swsh5-171')
    expect(match.confidence).toBe('high')
  })
})

describe('Lugia V: Alternate Art 186 contra Full Art 185', () => {
  it('con 185 leído y una escena elige 186 y deja 185 al lado', async () => {
    for (const patch of [{}, { numberConfidence: 'low' }, { totalInSet: null }]) {
      const match = await matchScan(card({ ...LUGIA, number: '185', totalInSet: 195, ...patch }))
      expect(ids(match).slice(0, 2), JSON.stringify(patch)).toEqual(['swsh12-186', 'swsh12-185'])
      expect(match.selected?.id).toBe('swsh12-186')
      expect(match.confidence).toBe('review')
    }
  })

  it('sin número elige 186 y deja 185 al lado', async () => {
    const match = await matchScan(card(LUGIA))
    expect(ids(match).slice(0, 2)).toEqual(['swsh12-186', 'swsh12-185'])
    expect(match.confidence).toBe('review')
  })

  it('con 186/195 claro la confirma; con un dígito dudoso pide revisar', async () => {
    const sure = await matchScan(card({ ...LUGIA, number: '186', totalInSet: 195, numberConfidence: 'high' }))
    expect(sure.selected?.id).toBe('swsh12-186')
    expect(sure.confidence).toBe('high')
    const doubt = await matchScan(card({ ...LUGIA, number: '186', totalInSet: 195, numberConfidence: 'low' }))
    expect(ids(doubt).slice(0, 2)).toEqual(['swsh12-186', 'swsh12-185'])
    expect(doubt.confidence).toBe('review')
  })

  it('la Full Art de fondo liso sigue siendo 185', async () => {
    const plain = { art_style: 'full_art_plain_bg', dominant_palette: 'light', has_scene_background: false }
    const read = await matchScan(card({ ...LUGIA, ...plain, number: '185', totalInSet: 195 }))
    expect(read.selected?.id).toBe('swsh12-185')
    expect(read.confidence).toBe('high')
    const blind = await matchScan(card({ ...LUGIA, ...plain }))
    expect(blind.selected?.id).toBe('swsh12-185')
  })
})

describe('números con prefijo', () => {
  it('conserva TG y GG, y separa el código de la expansión', async () => {
    expect(card({ name: 'Corviknight VMAX', number: 'TG19/TG30' })).toMatchObject({ number: 'TG19', totalInSet: 30 })
    expect(card({ name: 'Leafeon VSTAR', number: 'GG35/GG70' })).toMatchObject({ number: 'GG35', totalInSet: 70 })
    expect(card({ name: 'Mega-Greninja ex', number: 'CRLA 100/086' })).toMatchObject({ number: '100', totalInSet: 86, setCode: 'CRLA' })
    const leafeon = await matchScan(card({ name: 'Leafeon VSTAR', number: 'GG35/GG70' }))
    expect(leafeon.selected?.id).toBe('swsh12.5gg-GG35')
  })

  it('Mega Greninja ex CRLA 100/086 se sigue confirmando, aunque el arte se lea como escena', async () => {
    for (const art_style of ['full_art_plain_bg', 'alt_art_scene', null]) {
      const match = await matchScan(card({ name: 'Mega-Greninja ex', number: 'CRLA 100/086', language: 'ES-LATAM', cardMechanic: 'Mega', art_style }))
      expect(match.selected?.id, String(art_style)).toBe('me04-100')
      expect(match.confidence, String(art_style)).toBe('high')
    }
  })

  it('una promo con sigla encuentra su carta', async () => {
    const mep = await matchScan(card({ name: 'Mega Greninja ex', number: 'MEP081' }))
    expect(mep.selected?.id).toBe('mep-081')
    const swsh = await matchScan(card({ name: 'Lugia V', number: 'SWSH301' }))
    expect(swsh.selected?.id).toBe('swshp-SWSH301')
  })

  it('compara sin ceros de relleno y sin mezclar prefijos', () => {
    expect(sameCollectorNumber('TG05', 'TG5')).toBe(true)
    expect(sameCollectorNumber('081', 'MEP081')).toBe(true)
    expect(sameCollectorNumber('19', 'TG19')).toBe(false)
  })
})

describe('clase de arte', () => {
  it('separa 185 de 186 aunque TCGdex les ponga la misma rareza', () => {
    expect(catalogArt('swsh12', '185', 'Ultra Rare')).toBe('plain')
    expect(catalogArt('swsh12', '186', 'Ultra Rare')).toBe('alternate')
    expect(catalogArt('swsh12tg', 'TG19', 'Holo Rare VMAX')).toBe('gallery')
    expect(catalogArt('swsh5', '171', 'Secret Rare')).toBe('metal')
  })

  it('una escena choca con Rainbow, Gold y fondo liso', () => {
    for (const artClass of ['alt_art_scene', 'trainer_gallery'] as const) {
      expect(artFit({ artClass }, 'metal')).toBe('clash')
      expect(artFit({ artClass }, 'plain')).toBe('clash')
    }
    expect(artFit({ artClass: null }, 'metal')).toBeNull()
  })

  it('un solo dígito de diferencia', () => {
    expect(nearNumber('185', '186')).toBe(true)
    expect(nearNumber('100', '116')).toBe(false)
    expect(nearNumber('19', 'TG19')).toBe(false)
  })
})

describe('arte completo contra la regular', () => {
  const AURORUS: ScanBody = { name: 'Aurorus', hp: 170, firstAttack: 'Tundra Wall', borderColor: 'silver', cardMechanic: 'standard', numberConfidence: 'high', confidence: 'high' }
  const ARMAROUGE: ScanBody = { name: 'Armarouge', hp: 140, firstAttack: 'Flame Legion', borderColor: 'silver', cardMechanic: 'standard', numberConfidence: 'high', confidence: 'high' }
  const FOREST: ScanBody = { name: 'Forest of Vitality', cardMechanic: 'Trainer', borderColor: 'silver', confidence: 'high', numberConfidence: 'high' }

  it('Aurorus 092 leída como regular y con el total equivocado propone la Illustration Rare y pide revisar', async () => {
    const match = await matchScan(card({ ...AURORUS, number: '92', totalInSet: 208, setCode: 'POR', art_style: 'regular' }))
    expect(match.selected?.id).toBe('me03-092')
    expect(match.confidence).toBe('review')
  })

  it('Armarouge 086 con el número mal leído propone la Illustration Rare antes que la 012', async () => {
    for (const art_style of ['full_art_plain_bg', 'illustration_rare', 'special_illustration_rare', 'full_art']) {
      const match = await matchScan(card({ ...ARMAROUGE, number: '38', totalInSet: 84, setCode: 'PBLN', art_style }))
      expect(ids(match).slice(0, 2), art_style).toEqual(['me05-086', 'me05-012'])
      expect(match.confidence, art_style).toBe('review')
    }
  })

  it('el Estadio Forest of Vitality en arte completo no cae en la regular', async () => {
    const match = await matchScan(card({ ...FOREST, number: '199', totalInSet: 208, setCode: 'POR', art_style: 'illustration_rare' }))
    expect(match.selected?.id).toBe('me03-109')
    expect(match.confidence).toBe('review')
  })

  it('con el número de la regular leído claro, el arte completo pide revisar y ofrece la especial', async () => {
    const aurorus = await matchScan(card({ ...AURORUS, number: '24', totalInSet: 88, art_style: 'illustration_rare' }))
    expect(aurorus.confidence).toBe('review')
    expect(ids(aurorus).slice(0, 2).sort()).toEqual(['me03-024', 'me03-092'])
    const armarouge = await matchScan(card({ ...ARMAROUGE, number: '12', totalInSet: 84, art_style: 'full_art_plain_bg' }))
    expect(armarouge.confidence).toBe('review')
    expect(ids(armarouge).slice(0, 2).sort()).toEqual(['me05-012', 'me05-086'])
  })

  it('al revés, el número de la especial con arte regular también pide revisar', async () => {
    const match = await matchScan(card({ ...AURORUS, number: '92', totalInSet: 88, art_style: 'regular' }))
    expect(match.selected?.id).toBe('me03-092')
    expect(match.confidence).toBe('review')
  })

  it('sin número, dos artes del mismo nombre piden revisar', async () => {
    expect((await matchScan(card({ ...AURORUS, number: null, art_style: 'regular' }))).confidence).toBe('review')
  })

  it('cuando número y arte coinciden, se confirma', async () => {
    const regular = await matchScan(card({ ...AURORUS, number: '24', totalInSet: 88, art_style: 'regular' }))
    expect([regular.selected?.id, regular.confidence]).toEqual(['me03-024', 'high'])
    const special = await matchScan(card({ ...AURORUS, number: '92', totalInSet: 88, art_style: 'illustration_rare' }))
    expect([special.selected?.id, special.confidence]).toEqual(['me03-092', 'high'])
  })
})
