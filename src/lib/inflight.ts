const pending = new Map<string, Promise<unknown>>()

export function dedupe<T>(key: string, run: () => Promise<T>): Promise<T> {
  const current = pending.get(key)
  if (current) return current as Promise<T>
  const request = run().finally(() => {
    pending.delete(key)
  })
  pending.set(key, request)
  return request
}
