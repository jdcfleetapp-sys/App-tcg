import { friendlyError } from '@kardexia/shared/text/friendlyError'
import type { Session } from '@supabase/supabase-js'
import { Suspense, useCallback, useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  getMyApplication,
  getMyProfile,
  resetAvatar,
  uploadAvatar,
  type MyProfile,
  type SellerApplication,
} from '../../services/profile'
import { accountName } from '../../lib/accountName'
import { trustedAvatarUrl } from '../../lib/trustedAvatar'
import type { CardPreview } from '../search/cardPreview'
import { lazyPanel, PanelLoading } from '../../lib/lazyPanel'
import { SubscriptionPanel } from '../subscription/SubscriptionPanel'
import { useSubscription } from '../subscription'
import { ProfileSettings } from './ProfileSettings'
import { ProfileSummary } from './ProfileSummary'
import { formatDay, SellerSection } from './SellerSection'
import type { AdminSection, ProfileSection } from './profileSection'
import { useProfileStats } from './useProfileStats'

// Solo los descarga una cuenta de administrador.
const AnnouncementsAdmin = lazyPanel(() => import('./AnnouncementsAdmin'), 'AnnouncementsAdmin')
const ApplicationsAdmin = lazyPanel(() => import('./ApplicationsAdmin'), 'ApplicationsAdmin')
const ProAdmin = lazyPanel(() => import('./ProAdmin'), 'ProAdmin')
const StatsAdmin = lazyPanel(() => import('./StatsAdmin'), 'StatsAdmin')

const ADMIN_SECTIONS: readonly [AdminSection, string][] = [
  ['solicitudes', 'Solicitudes'],
  ['estadisticas', 'Estadísticas'],
  ['avisos', 'Avisos'],
  ['cuentas-pro', 'Cuentas PRO'],
]

function isAdminSection(section: ProfileSection): section is AdminSection {
  return ADMIN_SECTIONS.some(([id]) => id === section)
}

export function ProfilePanel({
  session,
  visible,
  section: chosen,
  onSection,
  pending,
  onSignIn,
  onSignOut,
  onGo,
  onScan,
  onWatchlist,
  onOpenCard,
  onSellerChange,
  onProfile,
}: {
  session: Session | null
  visible: boolean
  section: ProfileSection
  onSection: (section: ProfileSection) => void
  /** Solicitudes por revisar; `null` si la cuenta no es de administrador. */
  pending: number | null
  onSignIn: () => void
  onSignOut: () => void
  onGo: (tab: 'carpetas' | 'cambios' | 'mercado') => void
  onScan: () => void
  onWatchlist: () => void
  onOpenCard: (preview: CardPreview) => void
  onSellerChange: () => void
  /** El perfil recién leído o guardado, para la barra superior. */
  onProfile: (profile: MyProfile) => void
}) {
  const userId = session?.user.id ?? null
  const { pro, canBuy } = useSubscription()
  // Quien ya tiene PRO, por ejemplo de cortesía, ve su estado y el CSV aunque todavía no se venda.
  const showPro = canBuy || pro
  const isAdmin = pending != null
  const allowed = chosen === 'suscripcion' ? showPro : isAdmin || !isAdminSection(chosen)
  const section = allowed ? chosen : 'resumen'
  const [profile, setProfile] = useState<MyProfile | null>(null)
  const [application, setApplication] = useState<SellerApplication | null>(null)
  const { stats, error: statsError } = useProfileStats(userId, visible)
  const [error, setError] = useState<string | null>(null)
  const [avatarBusy, setAvatarBusy] = useState(false)

  const loadAccount = useCallback(async () => {
    if (!userId) return
    try {
      const [nextProfile, nextApplication] = await Promise.all([getMyProfile(userId), getMyApplication(userId)])
      setProfile(nextProfile)
      onProfile(nextProfile)
      setApplication(nextApplication)
      setError(null)
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude cargar tu perfil.'))
    }
  }, [userId, onProfile])

  // Al volver a la pestaña se actualiza: pudo cambiar una carpeta o llegar una aprobación.
  useEffect(() => {
    if (!visible || !userId) return
    void loadAccount()
  }, [visible, userId, loadAccount])

  useEffect(() => {
    setProfile(null)
    setApplication(null)
  }, [userId])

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
  const googleName = accountName([metadata?.full_name, metadata?.name], session.user.email)
  const name = profile?.displayName || googleName
  const seller = profile?.isVerifiedSeller === true

  async function changeAvatar(run: () => Promise<string | null>) {
    setAvatarBusy(true)
    setError(null)
    try {
      const url = await run()
      if (profile) {
        const next = { ...profile, avatarUrl: url }
        setProfile(next)
        onProfile(next)
      }
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude cambiar la foto.'))
    } finally {
      setAvatarBusy(false)
    }
  }

  function onAvatarFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file && userId) void changeAvatar(() => uploadAvatar(userId, file))
  }
  const sections: [ProfileSection, string][] = [
    ['resumen', 'Resumen'],
    ['vendedor', seller ? 'Mi tienda' : 'Vendedor'],
    ['ajustes', 'Ajustes'],
  ]
  if (showPro) sections.splice(1, 0, ['suscripcion', 'PRO'])
  const pendingLabel = pending ? ` (${pending})` : ''
  const inAdmin = isAdminSection(section)
  // La pestaña Admin abre la primera de sus secciones.
  if (isAdmin) sections.push(['solicitudes', `Admin${pendingLabel}`])

  return (
    <section aria-label="Perfil" className="py-4">
      <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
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
            {profile?.isVerifiedSeller ? <Badge>Vendedor verificado</Badge> : null}
            {pro ? <Badge>PRO</Badge> : null}
            {isAdmin ? <Badge>Admin</Badge> : null}
            {profile ? <span className="text-muted">Miembro desde {formatDay(profile.createdAt)}</span> : null}
          </div>
        </div>
      </div>

      <div className="no-scrollbar mt-5 max-w-full overflow-x-auto">
        <div className="inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Secciones del perfil">
          {sections.map(([id, label]) => {
            const active = isAdminSection(id) ? inAdmin : section === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (!active) onSection(id)
                }}
                className={`min-h-10 touch-manipulation rounded-full px-3 py-1.5 text-sm whitespace-nowrap sm:px-4 ${
                  active ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>
      </div>

      {inAdmin ? (
        <div className="no-scrollbar mt-3 max-w-full overflow-x-auto border-b border-line">
          <div className="flex gap-5" role="tablist" aria-label="Secciones de administración">
            {ADMIN_SECTIONS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={section === id}
                onClick={() => onSection(id)}
                className={`min-h-10 touch-manipulation border-b-2 text-sm whitespace-nowrap ${
                  section === id ? 'border-accent-text font-semibold text-paper' : 'border-transparent text-muted hover:text-paper'
                }`}
              >
                {label}
                {id === 'solicitudes' ? pendingLabel : ''}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-sm text-alert">
          {error}
        </p>
      ) : null}

      <div className="mt-4">
        {section === 'resumen' ? (
          <ProfileSummary
            stats={stats}
            error={statsError}
            seller={seller}
            storeSlug={seller ? (profile?.storeSlug ?? null) : null}
            onGo={onGo}
            onScan={onScan}
            onWatchlist={onWatchlist}
            onOpenCard={onOpenCard}
            onStore={() => onSection('vendedor')}
          />
        ) : null}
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
          <ProfileSettings
            userId={userId}
            displayName={profile?.displayName ?? null}
            fallbackName={googleName}
            email={session.user.email ?? ''}
            onSaved={() => void loadAccount()}
            onSignOut={onSignOut}
          />
        ) : null}
        <Suspense fallback={<PanelLoading />}>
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
        </Suspense>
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
