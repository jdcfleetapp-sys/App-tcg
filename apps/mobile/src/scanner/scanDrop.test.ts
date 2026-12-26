import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { classifyInvokeError, dropFailedScan, readInvokeError, ScanQuotaError, scanCard } from '../../../../packages/shared/src/scanner/scanClient.ts'
import { configurePlatform } from '../../../../packages/shared/src/platform/platform.ts'
import { pendingPill } from './pendingScans.ts'
import { NO_JOBS } from '../../../../packages/shared/src/scanner/scanJobs.ts'

describe('error 429 de scan-card', () => {
  it('no se muestra como falta de red y no suma al lote', async () => {
    const error = { name: 'FunctionsHttpError', context: { status: 429, json: async () => ({ error: 'Hoy ya usaste las 10 lecturas del escáner.' }) } }
    assert.equal(classifyInvokeError(error), 'quota')
    assert.match(await readInvokeError(error), /10 lecturas/)
    assert.doesNotMatch(await readInvokeError(error), /No hay conexión/)
    configurePlatform({
      supabase: () =>
        ({
          functions: {
            invoke: async () => ({ data: null, error }),
          },
        }) as never,
    })
    await assert.rejects(() => scanCard('img', ''), (reason: unknown) => reason instanceof ScanQuotaError && dropFailedScan(reason))
    assert.equal(pendingPill(NO_JOBS, []).batch, '')
  })
})
