import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { COUNTRY_OPTIONS } from '../../lib/geo'
import {
  getMyApplication,
  getMyProfile,
  resetAvatar,
  saveUsername,
  uploadAvatar,
  USERNAME_PATTERN,
  type MyProfile,
  type SellerApplication,
} from '../../services/profile'
import { accountName } from '../../lib/accountName'
import { trustedAvatarUrl } from '../../lib/trustedAvatar'
import { readCheckoutReturn, SubscriptionPanel, useSubscription } from '../subscription'
import { AnnouncementsAdmin } from './AnnouncementsAdmin'
import { ApplicationsAdmin } from './ApplicationsAdmin'
import { DeleteAccount } from './DeleteAccount'
import { ProAdmin } from './ProAdmin'
import { loadProfileStats, type ProfileStats } from './profileStats'
import { formatDay, SellerSection } from './SellerSection'
import { StatsAdmin } from './StatsAdmin'

type Section = 'resumen' | 'suscripcion' | 'vendedor' | 'ajustes' | 'solicitudes' | 'estadisticas' | 'avisos' | 'cuentas-pro'

export function ProfilePanel({
  session,
  visible,
  sellerRequest,
  pending,
  onSignIn,
  onSignOut,
  onGo,
  onSellerChange,
  onAvatar,
}: {
  session: Session | null
  visible: boolean
  /** Aumenta cada vez que se pide abrir la sección de vendedor. */
  sellerRequest: number
  /** Solicitudes por revisar; `null` si la cuenta no es de administrador. */
  pending: number | null
  onSignIn: () => void
  onSignOut: () => void
  onGo: (tab: 'carpetas' | 'cambios' | 'mercado') => void
  onSellerChange: () => void
  onAvatar: (url: string | null) => void
}) {
  const userId = session?.user.id ?? null
  const [chosen, setSection] = useState<Section>('resumen')
  const { pro, canBuy } = useSubscription()
  // Quien ya tiene PRO, por ejemplo de cortesía, ve su estado y el CSV aunque todavía no se venda.
  const showPro = canBuy || pro
  const section = chosen === 'suscripcion' && !showPro ? 'resumen' : chosen
  const [profile, setProfile] = useState<MyProfile | null>(null)
  const [application, setApplication] = useState<SellerApplication | null>(null)
  const [stats, setStats] = useState<ProfileStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [statsError, setStatsError] = useState<string | null>(null)
  const [avatarBusy, setAvatarBusy] = useState(false)

  const loadAccount = useCallback(async () => {
    if (!userId) return
    try {
      const [nextProfile, nextApplication] = await Promise.all([getMyProfile(userId), getMyApplication(userId)])
      setProfile(nextProfile)
      setApplication(nextApplication)
      setError(null)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cargar tu perfil.')
    }
  }, [userId])

  // Al volver a la pestaña se actualiza: pudo cambiar una carpeta o llegar una aprobación.
  useEffect(() => {
    if (!visible || !userId) return
    let live = true
    void loadAccount()
    setStatsError(null)
    void loadProfileStats((next) => {
      if (live) setStats(next)
    }).catch((reason: unknown) => {
      if (live) setStatsError(reason instanceof Error ? reason.message : 'No pude calcular tu colección.')
    })
    return () => {
      live = false
    }
  }, [visible, userId, loadAccount])

  useEffect(() => {
    setProfile(null)
    setApplication(null)
    setStats(null)
    setSection(userId && readCheckoutReturn() ? 'suscripcion' : 'resumen')
  }, [userId])

  useEffect(() => {
    if (sellerRequest > 0) setSection('vendedor')
  }, [sellerRequest])

  if (!session || !userId) {
    return (
      <section className="py-6" aria-label="Perfil">
        <p className="text-sm text-paper">Inicia sesión para ver tu perfil, tu colección y registrarte como vendedor.</p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-4 min-h-10 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg"
        >
          Iniciar sesión
        </button>
      </section>
    )
  }

  const metadata = session.user.user_metadata as
    | { avatar_url?: string; picture?: string; full_name?: string; name?: string }
    | undefined
  const accountAvatar = trustedAvatarUrl(metadata?.avatar_url ?? metadata?.picture)
  const avatar = profile ? profile.avatarUrl : accountAvatar
  const ownAvatar = Boolean(avatar && avatar !== accountAvatar)
  const name = accountName([metadata?.full_name, metadata?.name], session.user.email)
  const isAdmin = pending != null

  async function changeAvatar(run: () => Promise<string | null>) {
    setAvatarBusy(true)
    setError(null)
    try {
      const url = await run()
      setProfile((current) => (current ? { ...current, avatarUrl: url } : current))
      onAvatar(url)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cambiar la foto.')
    } finally {
      setAvatarBusy(false)
    }
  }

  function onAvatarFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file && userId) void changeAvatar(() => uploadAvatar(userId, file))
  }
  const sections: [Section, string][] = [
    ['resumen', 'Resumen'],
    ['vendedor', 'Vendedor'],
    ['ajustes', 'Ajustes'],
  ]
  if (showPro) sections.splice(1, 0, ['suscripcion', 'PRO'])
  if (isAdmin) {
    sections.push(
      ['solicitudes', pending > 0 ? `Solicitudes (${pending})` : 'Solicitudes'],
      ['estadisticas', 'Estadísticas'],
      ['avisos', 'Avisos'],
      ['cuentas-pro', 'Cuentas PRO'],
    )
  }

  return (
    <section aria-label="Perfil" className="py-4">
      <div className="flex items-center gap-4">
        <div className="shrink-0 text-center">
          <label className={`block ${avatarBusy ? 'opacity-50' : 'cursor-pointer'}`}>
            <span className="mx-auto grid h-16 w-16 place-items-center overflow-hidden rounded-full border border-line bg-subtle font-display text-2xl text-accent-text sm:h-20 sm:w-20">
              {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
            </span>
            <span className="mt-1 block text-xs text-accent-text">{avatarBusy ? 'Guardando…' : 'Cambiar foto'}</span>
            <input type="file" accept="image/*" disabled={avatarBusy} onChange={onAvatarFile} className="sr-only" />
          </label>
          {ownAvatar && !avatarBusy ? (
            <button
              type="button"
              onClick={() => void changeAvatar(() => resetAvatar(userId, accountAvatar).then(() => accountAvatar))}
              className="min-h-8 text-xs text-muted hover:text-paper"
            >
              Quitar
            </button>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-xl font-bold tracking-tight text-paper">{name}</p>
          <p className="truncate text-sm text-muted">{session.user.email}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            {profile?.username ? <span className="text-accent-text">@{profile.username}</span> : null}
            {profile?.isVerifiedSeller ? <Badge>Vendedor verificado</Badge> : null}
            {pro ? <Badge>PRO</Badge> : null}
            {isAdmin ? <Badge>Admin</Badge> : null}
            {profile ? <span className="text-muted">Miembro desde {formatDay(profile.createdAt)}</span> : null}
          </div>
        </div>
      </div>

      <div className="mt-5 max-w-full overflow-x-auto">
        <div className="inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="Secciones del perfil">
          {sections.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              onClick={() => setSection(id)}
              className={`min-h-10 touch-manipulation rounded-full px-3 py-1.5 text-sm whitespace-nowrap sm:px-4 ${
                section === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-alert">
          {error}
        </p>
      ) : null}

      <div className={`mt-4 ${section === 'resumen' || section === 'suscripcion' || section === 'ajustes' ? 'max-w-3xl' : ''}`}>
        {section === 'resumen' ? <Summary stats={stats} error={statsError} onGo={onGo} /> : null}
        {section === 'suscripcion' ? <SubscriptionPanel /> : null}
        {section === 'vendedor' ? (
          profile ? (
            <SellerSection
              key={`${application?.status ?? 'none'}:${application?.submittedAt ?? ''}`}
              userId={userId}
              verified={profile.isVerifiedSeller || isAdmin}
              isAdmin={isAdmin}
              storeSlug={profile.storeSlug}
              logoUrl={profile.storeLogoUrl}
              bannerUrl={profile.storeBannerUrl}
              application={application}
              onChanged={() => {
                void loadAccount()
                onSellerChange()
              }}
            />
          ) : error ? null : (
            <p className="text-sm text-muted">Cargando…</p>
          )
        ) : null}
        {section === 'ajustes' ? (
          <Settings
            userId={userId}
            username={profile?.username ?? null}
            onSaved={() => void loadAccount()}
            onSignOut={onSignOut}
          />
        ) : null}
        {section === 'solicitudes' && isAdmin ? (
          <ApplicationsAdmin
            onReviewed={() => {
              void loadAccount()
              onSellerChange()
            }}
          />
        ) : null}
        {section === 'estadisticas' && isAdmin ? <StatsAdmin /> : null}
        {section === 'avisos' && isAdmin ? <AnnouncementsAdmin /> : null}
        {section === 'cuentas-pro' && isAdmin ? <ProAdmin /> : null}
      </div>
    </section>
  )
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-lime/40 bg-lime/15 px-2 py-0.5 text-[11px] font-semibold text-accent-text">
      {children}
    </span>
  )
}

function Summary({
  stats,
  error,
  onGo,
}: {
  stats: ProfileStats | null
  error: string | null
  onGo: (tab: 'carpetas' | 'cambios') => void
}) {
  const money = useFormatMoney()
  if (error && !stats) {
    return (
      <p role="alert" className="text-sm text-alert">
        {error}
      </p>
    )
  }
  if (!stats) return <SummarySkeleton />
  const gain = stats.paidMxn != null ? stats.paidValueMxn - stats.paidMxn : null
  const gainPct = gain != null && stats.paidMxn ? Math.round((gain / stats.paidMxn) * 100) : null

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="text-xs text-muted">Valor de tu colección</p>
        <p className="mt-1 font-display text-3xl leading-none font-bold tracking-tight text-paper tabular-nums">
          {money(stats.valueMxn)}
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-3">
          <Stat label="Cartas" value={stats.cards} />
          <Stat label="Gradeadas" value={stats.graded} />
          <Stat label="Intercambios" value={stats.trades} />
        </dl>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-display text-lg font-semibold tracking-tight text-paper">Rendimiento</h2>
        {gain != null ? (
          <>
            <p className={`mt-1 font-display text-2xl font-bold tabular-nums ${gain >= 0 ? 'text-up' : 'text-down'}`}>
              {gain >= 0 ? '+' : '-'}
              {money(Math.abs(gain))}
              {gainPct != null ? <span className="ml-2 text-sm font-semibold">({gainPct}%)</span> : null}
            </p>
            <p className="mt-1 text-sm text-muted">
              Pagaste {money(stats.paidMxn)} y hoy valen {money(stats.paidValueMxn)}. Solo cuenta las cartas con precio de compra.
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">
            Anota cuánto pagaste por tus cartas para ver cuánto ganaste o perdiste. En Carpetas, abre el menú de una carta y elige
            Editar.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold tracking-tight text-paper">Carpetas</h2>
          <button type="button" onClick={() => onGo('carpetas')} className="min-h-10 text-sm text-accent-text">
            Ver todas
          </button>
        </div>
        {stats.folders.length === 0 ? <p className="text-sm text-muted">Aún no tienes carpetas.</p> : null}
        <ul className="divide-y divide-line">
          {stats.folders.map((folder) => (
            <li key={folder.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate text-paper">{folder.name}</span>
              <span className="shrink-0 text-muted tabular-nums">
                {folder.cards} {folder.cards === 1 ? 'carta' : 'cartas'} · <span className="text-paper">{money(folder.valueMxn)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        onClick={() => onGo('cambios')}
        className="min-h-11 w-full rounded-full border border-line px-4 py-2 text-sm text-paper hover:bg-subtle"
      >
        Ver mis intercambios
      </button>
    </div>
  )
}

function Bone({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-line ${className}`} />
}

/** Mismas tarjetas y alturas que el resumen, para que nada salte al llegar los datos. */
function SummarySkeleton() {
  return (
    <div role="status" aria-label="Calculando tu colección" className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <Bone className="h-4 w-32" />
        <Bone className="mt-1 h-8 w-44" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[0, 1, 2].map((item) => (
            <div key={item}>
              <Bone className="h-4 w-16 max-w-full" />
              <Bone className="mt-1 h-6 w-10" />
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4">
        <Bone className="h-6 w-32" />
        <Bone className="mt-2 h-7 w-40" />
        <Bone className="mt-2 h-4 w-full max-w-md" />
      </div>
      <div className="rounded-2xl border border-line bg-surface p-4">
        <Bone className="h-6 w-28" />
        <div className="mt-3 divide-y divide-line">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center justify-between gap-3 py-2.5">
              <Bone className="h-4 w-1/3" />
              <Bone className="h-4 w-1/4" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-display text-xl font-semibold text-paper tabular-nums">{value}</dd>
    </div>
  )
}

function Settings({
  userId,
  username,
  onSaved,
  onSignOut,
}: {
  userId: string
  username: string | null
  onSaved: () => void
  onSignOut: () => void
}) {
  const { country, setCountry } = usePreferences()
  const [draft, setDraft] = useState(username ?? '')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => setDraft(username ?? ''), [username])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const next = draft.trim()
    if (!USERNAME_PATTERN.test(next)) {
      setNotice({ ok: false, text: 'Usa de 3 a 20 caracteres: letras sin acento, números o guion bajo.' })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      await saveUsername(userId, next)
      setNotice({ ok: true, text: 'Guardado.' })
      onSaved()
    } catch (reason: unknown) {
      setNotice({ ok: false, text: reason instanceof Error ? reason.message : 'No pude guardarlo.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="rounded-2xl border border-line bg-surface p-4">
        <label className="block text-xs text-muted">
          Nombre de usuario
          <span className="mt-1 flex gap-2">
            <span className="flex h-11 min-w-0 flex-1 items-center rounded-lg border border-line bg-subtle px-3">
              <span className="text-sm text-muted">@</span>
              <input
                value={draft}
                maxLength={20}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Nombre de usuario"
                onChange={(event) => setDraft(event.target.value.toLowerCase())}
                className="min-w-0 flex-1 bg-transparent pl-1 text-sm text-paper outline-none"
              />
            </span>
            <button
              type="submit"
              disabled={busy || draft.trim() === (username ?? '')}
              className="min-h-11 rounded-full bg-lime px-4 text-sm font-semibold text-accent-fg disabled:opacity-40"
            >
              Guardar
            </button>
          </span>
        </label>
        <p className="mt-2 text-xs text-muted">Aparece junto a tus publicaciones en Mercado.</p>
        {notice ? (
          <p role="status" className={`mt-1 text-sm ${notice.ok ? 'text-up' : 'text-alert'}`}>
            {notice.text}
          </p>
        ) : null}
      </form>

      <div className="rounded-2xl border border-line bg-surface p-4">
        <label className="block text-xs text-muted">
          País
          <select
            value={COUNTRY_OPTIONS.some((item) => item.code === country) ? country : 'MX'}
            onChange={(event) => setCountry(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-paper"
          >
            {COUNTRY_OPTIONS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-xs text-muted">Mercado está disponible solo en México por ahora.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-11 rounded-full border border-line px-4 py-2 text-sm text-paper hover:bg-subtle"
        >
          Cerrar sesión
        </button>
      </div>

      <DeleteAccount />
    </div>
  )
}
