import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { axisTicks, dailySeriesFrom, formatDay } from './dailySeries'

describe('dailySeriesFrom', () => {
  it('ordena y rellena con ceros los días sin actividad', () => {
    const series = dailySeriesFrom([
      { day: '2026-03-01', new_users: 2, scans: '7' },
      { day: '2026-02-27', listing_views: 5, whatsapp_clicks: 1, link_clicks: 3, graded_lookups: 4 },
    ])
    assert.deepEqual(series.map((point) => point.day), ['2026-02-27', '2026-02-28', '2026-03-01'])
    assert.deepEqual(series[0], { day: '2026-02-27', newUsers: 0, scans: 0, gradedLookups: 4, listingViews: 5, whatsappClicks: 1, linkClicks: 3 })
    assert.deepEqual(series[1], { day: '2026-02-28', newUsers: 0, scans: 0, gradedLookups: 0, listingViews: 0, whatsappClicks: 0, linkClicks: 0 })
    assert.equal(series[2]?.scans, 7)
  })

  it('ignora filas y números que no sirven', () => {
    for (const bad of [null, undefined, {}, 'x', [], [null, { day: 'ayer' }, { day: '2026-13-40' }]]) assert.deepEqual(dailySeriesFrom(bad), [])
    assert.equal(dailySeriesFrom([{ day: '2026-01-01', scans: -3 }])[0]?.scans, 0)
    assert.equal(dailySeriesFrom([{ day: '2026-01-01', scans: 'NaN' }])[0]?.scans, 0)
  })

  it('no crece sin límite por una fecha lejana', () => {
    assert.equal(dailySeriesFrom([{ day: '1990-01-01' }, { day: '2026-01-01' }]).length, 365)
  })
})

describe('axisTicks', () => {
  it('da marcas enteras que cubren el máximo', () => {
    assert.deepEqual(axisTicks(0), [0, 1, 2, 3])
    assert.deepEqual(axisTicks(7), [0, 5, 10])
    assert.deepEqual(axisTicks(1000), [0, 500, 1000])
    for (const max of [1, 4, 13, 99, 101, 2500, 100_000]) {
      const ticks = axisTicks(max)
      assert.ok(ticks.at(-1)! >= max && ticks.length <= 5 && ticks.every(Number.isInteger), `${max}: ${ticks}`)
    }
  })

  it('muestra el día sin moverlo por la zona horaria', () => {
    assert.match(formatDay('2026-12-01'), /^1 dic/)
  })
})
