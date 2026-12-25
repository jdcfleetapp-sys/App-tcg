import { describe, expect, it } from 'vitest'
import { createScanJobs, type ScanJobsView } from './scanJobs'

const deferred = () => {
  let done!: () => void
  let fail!: (error: Error) => void
  const promise = new Promise<void>((resolve, reject) => {
    done = resolve
    fail = reject
  })
  return { promise, done, fail }
}

describe('escaneos en curso', () => {
  it('una hoja de Galería sigue pendiente hasta entregar sus cartas, aunque el lote ya tenga otras', async () => {
    const seen: ScanJobsView[] = []
    const jobs = createScanJobs((view) => seen.push(view))
    const lot = ['a', 'b']
    const network = deferred()
    const work = jobs.track('hoja', 'page', async () => {
      await network.promise
      lot.push('c')
    })
    expect(seen).toHaveLength(1)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(jobs.view()).toEqual({ pending: 1, label: 'Analizando hoja…', pages: 1 })
    expect(lot).toHaveLength(2)
    network.done()
    await work
    expect(lot).toHaveLength(3)
    expect(seen.at(-1)).toEqual({ pending: 0, label: '', pages: 0 })
  })

  it('un fallo también termina la espera y llega a quien la pidió', async () => {
    const jobs = createScanJobs(() => undefined)
    const network = deferred()
    const work = jobs.track('hoja', 'page', () => network.promise)
    network.fail(new Error('sin red'))
    await expect(work).rejects.toThrow('sin red')
    expect(jobs.view().pending).toBe(0)
  })

  it('cuenta cámara y Galería juntas y deja de esperar una foto deshecha', async () => {
    const jobs = createScanJobs(() => undefined)
    const [first, second, card] = [deferred(), deferred(), deferred()]
    const all = [jobs.track('1', 'page', () => first.promise), jobs.track('2', 'page', () => second.promise)]
    expect(jobs.view().label).toBe('Analizando 2 hojas…')
    all.push(jobs.track('3', 'card', () => card.promise))
    expect(jobs.view().label).toBe('Analizando 3 fotos…')
    jobs.dismiss('1')
    jobs.dismiss('3')
    // La hoja deshecha ya no se anuncia, pero su foto sigue ocupando memoria hasta que responde el servidor.
    expect(jobs.view()).toEqual({ pending: 1, label: 'Analizando hoja…', pages: 2 })
    first.done()
    second.done()
    card.done()
    await Promise.all(all)
    expect(jobs.view()).toEqual({ pending: 0, label: '', pages: 0 })
  })
})
