import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

// Cron diario (Dashboard → Edge Functions → Schedules, o pg_cron):
// POST /functions/v1/snapshot-prices
// Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>
// Copia card_prices_cache → card_price_history del día. No inventa precios.
// Solo la llama el servidor: sin CORS, un navegador no puede usarla.

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  const auth = req.headers.get('Authorization') ?? ''
  if (!url || !serviceKey || auth !== `Bearer ${serviceKey}`) {
    return json({ error: 'No autorizado' }, 401)
  }

  const response = await fetch(`${url}/rest/v1/rpc/snapshot_cached_prices`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  })
  if (!response.ok) {
    console.error('snapshot', response.status, (await response.text().catch(() => '')).slice(0, 240))
    return json({ error: 'No pude guardar el snapshot' }, 502)
  }
  const written = await response.json()
  return json({ snapshotted: written, source: 'card_prices_cache' })
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
