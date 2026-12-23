export const FETCH_TIMEOUT_MS = 9000

type FetchOptions = RequestInit & {
  timeoutMs?: number
  retries?: number
}

export function wait(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function retryableStatus(status: number): boolean {
  return status >= 500 && status <= 599
}

export async function fetchWithTimeout(input: RequestInfo | URL, options: FetchOptions = {}): Promise<Response> {
  const { timeoutMs = FETCH_TIMEOUT_MS, retries = 1, signal, ...init } = options
  let lastError: unknown

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), timeoutMs)
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort)

    try {
      const response = await fetch(input, { ...init, signal: controller.signal })
      if (retryableStatus(response.status) && attempt < retries) {
        lastError = new Error(`La red respondió ${response.status}`)
        await wait(250)
        continue
      }
      return response
    } catch (error) {
      lastError = error
      if (signal?.aborted) throw error
      if (attempt < retries && (isAbort(error) || error instanceof TypeError)) {
        await wait(250)
        continue
      }
      throw error
    } finally {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  throw lastError instanceof Error ? lastError : new Error('La red no respondió.')
}
