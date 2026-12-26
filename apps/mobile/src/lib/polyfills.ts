import * as Crypto from 'expo-crypto'

type Globals = {
  crypto?: {
    getRandomValues?: unknown
    randomUUID?: unknown
    subtle?: { digest?: unknown }
  }
  DOMException?: unknown
  btoa?: (data: string) => string
}

const scope = globalThis as unknown as Globals

// Los ids de filas y de lecturas (`randomUUID`) y el link de una carpeta (`getRandomValues`).
scope.crypto ??= {}
if (typeof scope.crypto.getRandomValues !== 'function') scope.crypto.getRandomValues = Crypto.getRandomValues
if (typeof scope.crypto.randomUUID !== 'function') scope.crypto.randomUUID = Crypto.randomUUID
// Supabase PKCE usa `crypto.subtle.digest('SHA-256')`. Sin esto cae a `plain` y Metro avisa.
if (typeof scope.crypto.subtle?.digest !== 'function') {
  scope.crypto.subtle = {
    digest: async (algorithm: string | { name: string }, data: ArrayBuffer | ArrayBufferView) => {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name
      if (name.replace('-', '').toUpperCase() !== 'SHA256') throw new Error(`Algoritmo no soportado: ${name}`)
      const source = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)
      const bytes = new Uint8Array(source.byteLength)
      bytes.set(source)
      return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes)
    },
  }
}
if (typeof scope.btoa !== 'function') {
  scope.btoa = (data: string) => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    let output = ''
    for (let i = 0; i < data.length; i += 3) {
      const a = data.charCodeAt(i)
      const b = i + 1 < data.length ? data.charCodeAt(i + 1) : 0
      const c = i + 2 < data.length ? data.charCodeAt(i + 2) : 0
      const triple = (a << 16) | (b << 8) | c
      output += chars[(triple >> 18) & 63] + chars[(triple >> 12) & 63]
      output += i + 1 < data.length ? chars[(triple >> 6) & 63] : '='
      output += i + 2 < data.length ? chars[triple & 63] : '='
    }
    return output
  }
}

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
