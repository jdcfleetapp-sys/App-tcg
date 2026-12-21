import { describe, expect, it } from 'vitest'
import { matchScan, type ScanRead } from './matchScan'

const CLASSIC_30TH: { id: string; name: string; number: string; total: number }[] = [
  { id: '30th-c-014', name: 'Pikachu', number: '58', total: 102 },
  { id: '30th-c-001', name: 'Charizard', number: '4', total: 102 },
  { id: '30th-c-005', name: 'Misty', number: '18', total: 132 },
  { id: '30th-c-015', name: "Erika's Jigglypuff", number: '69', total: 132 },
  { id: '30th-c-007', name: 'Sneasel', number: '25', total: 111 },
  { id: '30th-c-024', name: 'Shining Celebi', number: '106', total: 105 },
  { id: '30th-c-029', name: 'Lugia', number: '149', total: 147 },
  { id: '30th-c-002', name: 'Delcatty', number: '5', total: 109 },
  { id: '30th-c-006', name: 'Dark Tyranitar', number: '19', total: 109 },
  { id: '30th-c-025', name: 'Scizor ex', number: '108', total: 115 },
  { id: '30th-c-003', name: 'Metagross δ', number: '11', total: 113 },
  { id: '30th-c-022', name: 'Palkia LV.X', number: '106', total: 106 },
  { id: '30th-c-010', name: 'Uxie', number: '43', total: 146 },
  { id: '30th-c-011', name: 'Crobat G', number: '47', total: 127 },
  { id: '30th-c-018', name: 'Gengar Prime', number: '94', total: 102 },
  { id: '30th-c-019', name: 'Darkrai & Cresselia LEGEND', number: '99', total: 102 },
  { id: '30th-c-020', name: 'Darkrai & Cresselia LEGEND', number: '100', total: 102 },
  { id: '30th-c-021', name: 'N', number: '101', total: 101 },
  { id: '30th-c-016', name: 'Rayquaza-EX', number: '85', total: 124 },
  { id: '30th-c-004', name: 'Genesect-EX', number: '11', total: 101 },
  { id: '30th-c-023', name: 'M Gardevoir-EX', number: '106', total: 160 },
  { id: '30th-c-009', name: 'Greninja BREAK', number: '41', total: 122 },
  { id: '30th-c-017', name: 'Solgaleo-GX', number: '89', total: 149 },
  { id: '30th-c-013', name: 'Buzzwole-GX', number: '57', total: 111 },
  { id: '30th-c-008', name: 'Pikachu & Zekrom-GX', number: '33', total: 181 },
  { id: '30th-c-028', name: 'Zacian V', number: '138', total: 202 },
  { id: '30th-c-012', name: 'Raikou', number: '50', total: 185 },
  { id: '30th-c-026', name: 'Mew VMAX', number: '114', total: 264 },
  { id: '30th-c-027', name: 'Arceus VSTAR', number: '123', total: 172 },
  { id: '30th-c-030', name: 'Magikarp', number: '203', total: 193 },
]

function read(card: (typeof CLASSIC_30TH)[number], stamp: ScanRead['stamp']): ScanRead {
  return {
    game: 'pokemon',
    name: card.name,
    number: card.number,
    totalInSet: card.total,
    setCode: null,
    hp: null,
    firstAttack: null,
    visualRarity: null,
    stamp,
    language: 'EN',
    nameJa: null,
    remaining: null,
    unlimited: true,
  }
}

describe('matchScan 30th Classic Collection', () => {
  it('elige la carta de 30th-c para las 30 reimpresiones cuando el sello es 30th', async () => {
    for (const card of CLASSIC_30TH) {
      const match = await matchScan(read(card, '30th'))
      expect(match.selected?.id, card.name).toBe(card.id)
      if (card.id === '30th-c-019') expect(match.candidates[1]?.id).toBe('30th-c-020')
      if (card.id === '30th-c-020') expect(match.candidates[1]?.id).toBe('30th-c-019')
    }
  })

  it('deja la versión de 30th-c en alternativos cuando el sello no se lee', async () => {
    for (const card of CLASSIC_30TH) {
      const match = await matchScan(read(card, null))
      expect(match.candidates.some((hit) => hit.id === card.id), card.name).toBe(true)
    }
  })

  it('si Charizard sale con sello 30th, Celebrations y Base Set quedan en alternativos', async () => {
    const charizard = CLASSIC_30TH.find((card) => card.id === '30th-c-001')
    expect(charizard).toBeTruthy()
    const match = await matchScan(read(charizard!, '30th'))
    expect(match.selected?.id).toBe('30th-c-001')
    expect(match.candidates.some((hit) => hit.id === 'cel25cc-CC002')).toBe(true)
    expect(match.candidates.some((hit) => hit.id === 'base1-4')).toBe(true)
  })
})
