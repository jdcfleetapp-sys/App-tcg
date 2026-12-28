import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatMxn } from '../../../../packages/shared/src/pricing/currency.ts'
import type { ScanItem } from '../../../../packages/shared/src/scanner/scanBatch.ts'
import { createScanJobs, NO_JOBS, type ScanJobsView } from '../../../../packages/shared/src/scanner/scanJobs.ts'
import { createShutter } from '../../../../packages/shared/src/scanner/shutter.ts'
import { pendingPill, reviewSummary } from './pendingScans.ts'

function item(id: string, patch: Partial<ScanItem> = {}): ScanItem {
  return {
    id,
    previewUrl: '',
    status: 'ready',
    candidates: [],
    selectedId: `base1-${id}`,
    confidence: 'high',
    priceMxn: 100,
    variants: [{ id: 'normal', label: 'Normal', priceMxn: 100 }],
    variant: 'normal',
    language: 'ES-LATAM',
    condition: 'NM',
    quantity: 1,
    message: '',
    read: null,
    ...patch,
  } as ScanItem
}

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('pendingScans', () => {
  it('sin fotos en curso ni cartas, la píldora está vacía', () => {
    assert.deepEqual(pendingPill(NO_JOBS, []), { progress: '', batch: '', busy: false })
  })

  it('una hoja en curso dice «Analizando hoja…» y SIGUIENTE muestra el spinner', async () => {
    const views: ScanJobsView[] = []
    const jobs = createScanJobs((view) => views.push(view))
    const page = deferred()
    const running = jobs.track('p1', 'page', () => page.promise)
    assert.deepEqual(pendingPill(jobs.view(), []), { progress: 'Analizando hoja…', batch: '', busy: true })
    page.resolve()
    await running
    assert.equal(jobs.view().pending, 0)
    assert.equal(views.at(-1)?.label, '')
  })

  it('dos hojas a la vez se cuentan juntas, y se puede disparar otra mientras', async () => {
    const jobs = createScanJobs(() => undefined)
    const first = deferred()
    const second = deferred()
    const a = jobs.track('p1', 'page', () => first.promise)
    const b = jobs.track('p2', 'page', () => second.promise)
    assert.equal(pendingPill(jobs.view(), []).progress, 'Analizando 2 hojas…')
    assert.equal(jobs.view().pages, 2)
    first.resolve()
    await a
    assert.equal(pendingPill(jobs.view(), []).progress, 'Analizando hoja…')
    second.resolve()
    await b
    assert.equal(pendingPill(jobs.view(), []).busy, false)
  })

  it('una foto quitada del lote deja de esperarse pero sigue ocupando memoria', async () => {
    const jobs = createScanJobs(() => undefined)
    const page = deferred()
    const running = jobs.track('p1', 'page', () => page.promise)
    jobs.dismiss('p1')
    assert.equal(jobs.view().pending, 0)
    assert.equal(jobs.view().pages, 1)
    page.resolve()
    await running
    assert.equal(jobs.view().pages, 0)
  })

  it('una lectura que falla sale de la cola', async () => {
    const jobs = createScanJobs(() => undefined)
    await assert.rejects(jobs.track('c1', 'card', () => Promise.reject(new Error('sin red'))))
    assert.equal(jobs.view().pending, 0)
  })

  it('muestra cuántas cartas y el valor en MXN del lote', () => {
    const pill = pendingPill(NO_JOBS, [item('1'), item('2', { quantity: 2, priceMxn: 250 })])
    assert.equal(pill.batch, `3 cartas · ${formatMxn(600)}`)
  })

  it('con cartas en el lote, la píldora sigue diciendo qué se analiza', async () => {
    const jobs = createScanJobs(() => undefined)
    const first = deferred()
    const second = deferred()
    const a = jobs.track('c1', 'card', () => first.promise)
    const b = jobs.track('c2', 'card', () => second.promise)
    const pill = pendingPill(jobs.view(), [item('1'), item('2', { priceMxn: 131 })])
    assert.equal([pill.progress, pill.batch].join(' · '), `Analizando 2 cartas… · 2 cartas · ${formatMxn(231)}`)
    first.resolve()
    await a
    assert.equal(pendingPill(jobs.view(), [item('1')]).progress, 'Analizando carta…')
    second.resolve()
    await b
  })

  it('una carta sin coincidencia cuenta pero no suma valor', () => {
    const pill = pendingPill(NO_JOBS, [item('1', { selectedId: null, priceMxn: null })])
    assert.equal(pill.batch, '1 carta')
  })

  it('Revisar lote resume el lote en una sola línea', () => {
    const page = (group: string, count: number, doubtful: number) =>
      Array.from({ length: count }, (_, index) => item(`${group}${index}`, { scanGroupId: group, fromPage: true, confidence: index < doubtful ? 'review' : 'high' }))
    assert.equal(reviewSummary([...page('a', 9, 5), ...page('b', 7, 3)]), '16 cartas (2 páginas) · 8 por revisar · Toca una carta para editar')
    assert.equal(reviewSummary(page('a', 1, 0)), '1 carta · Toca una carta para editar')
    assert.equal(reviewSummary([item('1', { quantity: 2 }), item('2')]), '3 cartas · Toca una carta para editar')
    assert.equal(reviewSummary([item('1', { status: 'reading', selectedId: null })]), '')
  })

  it('el disparador ignora un doble toque', async () => {
    const shutter = createShutter(() => undefined)
    const shot = deferred()
    const first = shutter.shoot(0, async () => {
      await shot.promise
      return 'foto'
    })
    assert.equal(await shutter.shoot(0, async () => 'otra'), null)
    shot.resolve()
    assert.equal(await first, 'foto')
  })
})
