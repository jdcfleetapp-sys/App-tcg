import * as Crypto from 'expo-crypto'

type Globals = {
  crypto?: { getRandomValues?: unknown; randomUUID?: unknown }
  DOMException?: unknown
}

const scope = globalThis as unknown as Globals

// Los ids de filas y de lecturas (`randomUUID`) y el link de una carpeta (`getRandomValues`).
scope.crypto ??= {}
if (typeof scope.crypto.getRandomValues !== 'function') scope.crypto.getRandomValues = Crypto.getRandomValues
if (typeof scope.crypto.randomUUID !== 'function') scope.crypto.randomUUID = Crypto.randomUUID

if (typeof scope.DOMException !== 'function') {
  scope.DOMException = class DOMException extends Error {
    constructor(message = '', name = 'Error') {
      super(message)
      this.name = name
    }
  }
}

// Las llamadas a Supabase y a `scan-card` tienen un tope de tiempo.
if (typeof AbortSignal.timeout !== 'function') {
  AbortSignal.timeout = (ms: number) => {
    const controller = new AbortController()
    const reason = new Error('Se agotó el tiempo de espera.')
    reason.name = 'TimeoutError'
    setTimeout(() => controller.abort(reason), ms)
    return controller.signal
  }
}
