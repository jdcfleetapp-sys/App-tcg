import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { storePath } from '../../lib/storePath'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import {
  ADMIN_PERIODS,
  getAdminStats,
  SCAN_LIMIT_MAX,
  SCAN_LIMIT_MIN,
  setScanLimit,
  type AdminPeriod,
  type AdminStats,
} from '../../services/adminStats'
import { DailyChart } from './DailyChart'

/** Vercel pide elegir equipo y proyecto, y abre su panel de Web Analytics. */
const VERCEL_ANALYTICS = 'https://vercel.com/d?to=%2F%5Bteam%5D%2F%5Bproject%5D%2Fanalytics&title=Web+Analytics'

export function StatsAdmin() {
  const [days, setDays] = useState<AdminPeriod>(30)
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    setError(null)
    void getAdminStats(days)
      .then((next) => {
        if (live) setStats(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        // Sin esto quedarían a la vista los números del periodo anterior.
        setStats(null)
        setError(friendlyError(reason, 'No pude cargar las estadísticas.'))
      })
    return () => {
      live = false
    }
  }, [days, attempt])

  const period = `${days} días`
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-line bg-raised p-0.5" role="group" aria-label="Periodo">
          {ADMIN_PERIODS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={days === item}
              onClick={() => setDays(item)}
              className={`min-h-9 rounded-full px-4 py-1 text-sm tabular-nums ${days === item ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'}`}
            >
              {item}d
            </button>
          ))}
        </div>
        <a href={VERCEL_ANALYTICS} target="_blank" rel="noopener noreferrer" className="text-sm text-accent-text hover:underline">
          Tráfico web en Vercel ↗
        </a>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className={SECONDARY_BUTTON}>
            Reintentar
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Group
          title="Usuarios"
          note="Activos: agregaron cartas o carpetas, cerraron un cambio o escanearon."
          items={[
            ['Totales', stats?.users.total],
            ['Nuevos, 7 días', stats?.users.newWeek],
            [`Nuevos, ${period}`, stats?.users.newPeriod],
            ['Activos, 7 días', stats?.users.activeWeek],
            [`Activos, ${period}`, stats?.users.activePeriod],
          ].filter(([label], index, all) => all.findIndex(([other]) => other === label) === index) as Item[]}
        />
        <Group
          title={`Mercado, ${period}`}
          note="Tiendas, solicitudes y publicaciones son las de hoy."
          items={[
            ['Vistas', stats?.market.views],
            ['Clics a WhatsApp', stats?.market.whatsappClicks],
            ['Clics a enlace', stats?.market.linkClicks],
            ['Tiendas verificadas', stats?.market.stores],
            ['Solicitudes pendientes', stats?.market.pending],
            ['Publicaciones activas', stats?.market.activeListings],
          ]}
        />
        <Group
          title="Colecciones"
          note="Totales desde el inicio."
          items={[
            ['Carpetas', stats?.content.binders],
            ['Cartas guardadas', stats?.content.cards],
            ['En Watchlist', stats?.content.watchlist],
            ['Cambios cerrados', stats?.content.trades],
          ]}
        />
        <Group
          title="IA hoy"
          note="El día cambia a las 00:00, hora de México."
          items={[
            ['Escaneos', stats?.ai.scansToday, stats?.scanLimit ? `de ${stats.scanLimit.toLocaleString('es-MX')}` : undefined],
            ['Consultas de gradeadas', stats?.ai.gradedToday],
          ]}
        >
          {stats ? (
            <LimitEditor limit={stats.scanLimit} onSaved={(scanLimit) => setStats((current) => (current ? { ...current, scanLimit } : current))} />
          ) : null}
        </Group>
      </div>

      {stats && stats.daily.length > 0 ? (
        <div key={stats.days} className={`grid gap-4 xl:grid-cols-3 ${stats.days === days ? '' : 'opacity-60'}`}>
          <DailyChart
            title="Usuarios nuevos por día"
            points={stats.daily}
            panels={[{ series: [{ metric: 'newUsers', label: 'Usuarios nuevos', color: 1 }] }]}
          />
          <DailyChart
            title="Mercado por día"
            points={stats.daily}
            panels={[
              { title: 'Vistas', series: [{ metric: 'listingViews', label: 'Vistas', color: 1 }] },
              {
                title: 'Clics',
                series: [
                  { metric: 'whatsappClicks', label: 'Clics a WhatsApp', color: 2 },
                  { metric: 'linkClicks', label: 'Clics a enlace', color: 3 },
                ],
              },
            ]}
          />
          <DailyChart
            title="Consumo de IA por día"
            points={stats.daily}
            panels={[
              { title: 'Escaneos', series: [{ metric: 'scans', label: 'Escaneos', color: 1 }], limit: stats.scanLimit || null },
              { title: 'Consultas de gradeadas', series: [{ metric: 'gradedLookups', label: 'Consultas de gradeadas', color: 2 }] },
            ]}
          />
        </div>
      ) : null}

      <section aria-labelledby="store-ranking-title" className="rounded-2xl border border-line bg-surface p-4">
        <h2 id="store-ranking-title" className="font-display text-lg font-semibold tracking-tight text-paper">
          Tiendas por clics, {period}
        </h2>
        {stats?.ranking.length === 0 ? <p className="mt-2 text-sm text-muted">Todavía no hay tiendas verificadas.</p> : null}
        {stats && stats.ranking.length > 0 ? (
          <div className="no-scrollbar mt-2 max-w-full overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-line text-right text-xs text-muted">
                  <th scope="col" className="py-2 pr-3 text-left font-normal">Tienda</th>
                  <th scope="col" className="px-3 py-2 font-normal">Activas</th>
                  <th scope="col" className="px-3 py-2 font-normal">Vistas</th>
                  <th scope="col" className="px-3 py-2 font-normal">WhatsApp</th>
                  <th scope="col" className="py-2 pl-3 font-normal">Enlace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {stats.ranking.map((row, index) => (
                  <tr key={row.slug ?? `${row.name}:${index}`} className="text-right text-paper tabular-nums">
                    <th scope="row" className="max-w-56 truncate py-2.5 pr-3 text-left font-semibold">
                      {row.slug ? (
                        <a href={storePath(row.slug)} className="hover:text-accent-text hover:underline">
                          {row.name}
                        </a>
                      ) : (
                        row.name
                      )}
                    </th>
                    <td className="px-3">{row.activeListings.toLocaleString('es-MX')}</td>
                    <td className="px-3">{row.views.toLocaleString('es-MX')}</td>
                    <td className="px-3">{row.whatsappClicks.toLocaleString('es-MX')}</td>
                    <td className="pl-3">{row.linkClicks.toLocaleString('es-MX')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {!stats && !error ? <p className="mt-2 text-sm text-muted">Cargando…</p> : null}
      </section>
    </div>
  )
}

type Item = [label: string, value: number | undefined, hint?: string]

function Group({ title, note, items, children }: { title: string; note: string; items: Item[]; children?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-lg font-semibold tracking-tight text-paper">{title}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
        {items.map(([label, value, hint]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-display text-2xl leading-tight font-bold tracking-tight text-paper tabular-nums">
              {value?.toLocaleString('es-MX') ?? '—'}
              {hint ? <span className="ml-1 text-xs font-normal text-muted">{hint}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted">{note}</p>
      {children}
    </section>
  )
}

function LimitEditor({ limit, onSaved }: { limit: number; onSaved: (limit: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (draft == null) {
    return (
      <button type="button" onClick={() => setDraft(String(limit || ''))} className="mt-1 min-h-9 text-sm text-accent-text hover:underline">
        Editar tope
      </button>
    )
  }

  function close() {
    setDraft(null)
    setError(null)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const next = Number(draft)
    setBusy(true)
    setError(null)
    try {
      await setScanLimit(next)
      onSaved(next)
      close()
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude guardar el tope.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block w-40 text-xs text-muted">
          Escaneos al día, entre todas las cuentas
          <input
            type="number"
            inputMode="numeric"
            required
            autoFocus
            min={SCAN_LIMIT_MIN}
            max={SCAN_LIMIT_MAX}
            step={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className={`h-11 tabular-nums ${CONTROL}`}
          />
        </label>
        <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" disabled={busy} onClick={close} className={SECONDARY_BUTTON}>
          Cancelar
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      ) : null}
    </form>
  )
}
