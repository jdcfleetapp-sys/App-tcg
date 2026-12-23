import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { matchesSearch } from './searchText'
import { sealedSetName, sealedTitle } from './sealedTitle'

describe('buscadores de Mercado', () => {
  const etb = ['Dominio Delta – Caja de Entrenador Élite', 'ETB', 'Draco Store']

  it('busca por título sin acentos, tipo y tienda, en cualquier orden', () => {
    for (const query of ['', 'elite', 'ETB', 'draco', 'etb dominio', 'latam']) assert.ok(matchesSearch(query, 'ES-LATAM', etb), query)
    assert.ok(!matchesSearch('blister', 'ES-LATAM', etb))
    assert.ok(matchesSearch('psa 10', 'EN', ['Charizard', 'PSA', '10']))
  })

  it('no confunde la calificación con el número de carta', () => {
    const psa9 = ['Charizard', '107', 'PSA 9', 'Draco Store']
    assert.ok(!matchesSearch('PSA 10', 'EN', psa9))
    assert.ok(matchesSearch('charizard psa 9', 'EN', psa9))
    assert.ok(matchesSearch('psa9 charizard', 'EN', psa9))
    assert.ok(!matchesSearch('BGS 9', 'EN', ['Mew', 'BGS 9.5']))
    assert.ok(matchesSearch('BGS 10', 'EN', ['Mew', 'BGS 10 Black Label']))
  })

  it('distingue el idioma EN de la preposición', () => {
    assert.ok(!matchesSearch('EN', 'ES-LATAM', etb))
    assert.ok(!matchesSearch('en', 'ES-LATAM', ['Blíster de 3 Sobres en Español']))
    assert.ok(matchesSearch('sobres en español', 'ES-LATAM', ['Blíster de 3 Sobres en Español']))
    assert.ok(matchesSearch('EN etb', 'EN', etb))
    assert.ok(matchesSearch('jp', 'JP', ['Booster Box']))
    assert.ok(!matchesSearch('jp', 'EN', ['Booster Box']))
  })
})

describe('sealedTitle', () => {
  it('conserva Pokemon Card 151 y quita la marca en lo demás', () => {
    assert.equal(sealedTitle('Pokemon Card 151 - Booster Box (sv2a)', ''), 'Pokemon Card 151 - Booster Box (sv2a)')
    assert.equal(sealedTitle('Pokémon TCG: Pokémon Card 151 Booster Box', ''), 'Pokémon Card 151 Booster Box')
    assert.equal(sealedTitle('Pokémon TCG: Dominio Delta ETB', ''), 'Dominio Delta ETB')
    assert.equal(sealedTitle('Pokemon 151 - Booster Bundle', ''), '151 - Booster Bundle')
    assert.equal(sealedSetName('Pokemon Card 151'), 'Pokemon Card 151')
    assert.equal(sealedSetName('pokemon tcg'), '')
  })
})
