import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { photoNote, reviewView, savedMessage, SHOT_TAKEN, type SavedBatch } from './postSave.ts'

const saved: SavedBatch = { copies: 3, binderId: 'b1', binderName: 'Pokémon 151' }

describe('después de guardar el lote', () => {
  it('confirma cuántas cartas y en qué carpeta, con el plural correcto', () => {
    assert.equal(savedMessage(saved), '3 cartas guardadas en Pokémon 151')
    assert.equal(savedMessage({ ...saved, copies: 1 }), '1 carta guardada en Pokémon 151')
    assert.equal(savedMessage({ ...saved, copies: 1200 }), '1,200 cartas guardadas en Pokémon 151')
  })

  it('muestra la confirmación solo con el lote vacío y sin lecturas pendientes', () => {
    assert.equal(reviewView({ items: [], pending: 0, lastSaved: saved }), 'saved')
    assert.equal(reviewView({ items: [], pending: 0, lastSaved: null }), 'empty')
    assert.equal(reviewView({ items: [{}], pending: 0, lastSaved: saved }), 'list')
    assert.equal(reviewView({ items: [], pending: 1, lastSaved: saved }), 'list')
  })

  it('la siguiente foto borra el aviso de varias cartas y la confirmación', () => {
    const before = { notice: 'Se ven varias cartas en la foto. Para leerlas todas usa Página.', lastSaved: saved as SavedBatch | null }
    const after = { ...before, ...SHOT_TAKEN }
    assert.equal(after.notice, '')
    assert.equal(after.lastSaved, null)
    assert.equal(reviewView({ items: [], pending: 0, lastSaved: after.lastSaved }), 'empty')
  })

  it('avisa en TU FOTO solo cuando no hubo recuadro', () => {
    assert.equal(photoNote({ photoCropped: true }), null)
    assert.equal(photoNote({}), null)
    assert.match(photoNote({ photoCropped: false }) ?? '', /Foto completa/)
    assert.match(photoNote({ photoCropped: false, fromPage: true }) ?? '', /página completa/)
  })
})
