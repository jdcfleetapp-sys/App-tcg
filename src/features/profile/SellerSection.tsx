import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { MEXICO_STATES } from '../../data/mexicoStates'
import {
  deleteStorePhotos,
  MAX_STORE_PHOTOS,
  pruneStorePhotos,
  storePhotoUrls,
  submitSellerApplication,
  updateSellerDetails,
  uploadStorePhoto,
  type SellerApplication,
  type SellerType,
} from '../../services/profile'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { MARKET_AVAILABILITY } from '../../services/market'
import { SellerDetails } from './SellerDetails'
import { SellerPanel } from './SellerPanel'
import { hasStorefront, normalizeSocial, normalizeWebsite, SELLER_TYPES, sellerTypeLabel } from './sellerForm'

const ABOUT_MIN = 20
const ABOUT_MAX = 600
const PHOTO_SLOT = 'aspect-square w-full rounded-lg sm:aspect-[4/3]'

export function SellerSection({
  userId,
  verified,
  isAdmin,
  storeSlug,
  application,
  onChanged,
}: {
  userId: string
  verified: boolean
  isAdmin: boolean
  storeSlug: string | null
  application: SellerApplication | null
  onChanged: () => void
}) {
  const [editing, setEditing] = useState(false)
  const sent = () => {
    setEditing(false)
    onChanged()
  }

  if (verified && !editing) {
    return (
      <SellerPanel
        userId={userId}
        storeSlug={storeSlug}
        hasDetails={application?.status === 'approved'}
        isAdmin={isAdmin}
        onEditStore={() => setEditing(true)}
      />
    )
  }

  if (application?.status === 'pending' && !editing) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-paper">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-lime" />
              Solicitud en revisión
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              Enviada el {formatDay(application.submittedAt)}. Cuando se apruebe vas a poder publicar en Mercado.
            </p>
          </div>
          <button type="button" onClick={() => setEditing(true)} className={SECONDARY_BUTTON}>
            Editar solicitud
          </button>
        </div>
        <SellerDetails data={application} />
      </div>
    )
  }

  return (
    <div className="max-w-3xl">
      <h2 className="font-display text-lg font-semibold tracking-tight text-paper">
        {verified ? 'Datos de tienda' : 'Regístrate como vendedor'}
      </h2>
      {verified ? (
        <p className="mt-1 text-sm text-muted">Los cambios se aplican también a tus publicaciones.</p>
      ) : application?.status === 'rejected' ? (
        <div className="mt-3 rounded-xl border border-alert px-3 py-2 text-sm">
          <p className="font-semibold text-paper">Tu solicitud no fue aprobada.</p>
          {application.reviewNote ? <p className="mt-0.5 text-muted">{application.reviewNote}</p> : null}
          <p className="mt-0.5 text-muted">Puedes corregir los datos y enviarla otra vez.</p>
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted">
          Para publicar en Mercado revisamos cada cuenta. Así quien compra sabe con quién trata.
        </p>
      )}
      {verified ? null : <p className="mt-1 text-xs text-muted">{MARKET_AVAILABILITY}</p>}
      <ApplicationForm
        userId={userId}
        initial={application}
        verified={verified}
        onCancel={editing ? () => setEditing(false) : undefined}
        onSent={sent}
      />
    </div>
  )
}

type PhotoDraft = { id: string; url: string | null; path: string | null; file: File | null }

function ApplicationForm({
  userId,
  initial,
  verified,
  onSent,
  onCancel,
}: {
  userId: string
  initial: SellerApplication | null
  /** Guarda directo, sin volver a revisión. */
  verified: boolean
  onSent: () => void
  onCancel?: () => void
}) {
  // Lo que ya se verificó (nombre, tipo y fotos) no se edita.
  const locked = verified && initial?.status === 'approved'
  const [sellerType, setSellerType] = useState<SellerType | null>(initial?.sellerType ?? null)
  const [storeName, setStoreName] = useState(initial?.storeName ?? '')
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ?? '')
  const [city, setCity] = useState(initial?.city ?? '')
  const [state, setState] = useState(MEXICO_STATES.find((item) => item === initial?.state) ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [ships, setShips] = useState(initial?.ships ?? false)
  const [meets, setMeets] = useState(initial?.meetsInPerson ?? false)
  const [facebook, setFacebook] = useState(initial?.facebookUrl ?? '')
  const [instagram, setInstagram] = useState(initial?.instagramUrl ?? '')
  const [website, setWebsite] = useState(initial?.websiteUrl ?? '')
  const [about, setAbout] = useState(initial?.about ?? '')
  const [photos, setPhotos] = useState<PhotoDraft[]>(() =>
    (initial?.photoPaths ?? []).map((path) => ({ id: path, url: null, path, file: null })),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const localUrls = useRef<string[]>([])
  const store = sellerType != null && sellerType !== 'individual'
  const storefront = sellerType != null && hasStorefront(sellerType)

  useEffect(() => {
    let live = true
    void storePhotoUrls(initial?.photoPaths ?? []).then((urls) => {
      if (live) setPhotos((current) => current.map((photo) => (photo.path ? { ...photo, url: urls.get(photo.path) ?? null } : photo)))
    })
    return () => {
      live = false
    }
  }, [initial])

  useEffect(() => {
    const urls = localUrls.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  function addPhotos(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, MAX_STORE_PHOTOS - photos.length)
    const drafts = files.map((file) => {
      const url = URL.createObjectURL(file)
      localUrls.current.push(url)
      return { id: crypto.randomUUID(), url, path: null, file }
    })
    setPhotos((current) => [...current, ...drafts])
  }

  function firstProblem(links: (string | null)[], digits: string): string | null {
    if (!sellerType) return 'Elige qué tipo de vendedor eres.'
    if (store && storeName.trim().length < 2) return 'Escribe el nombre de tu tienda.'
    if (digits.length < 10 || digits.length > 15) return 'Escribe un WhatsApp de 10 a 15 dígitos.'
    if (!state) return 'Elige tu estado.'
    if (city.trim().length < 2) return 'Elige tu ciudad o municipio.'
    if (storefront && address.trim().length < 8) return 'Escribe la dirección completa del local.'
    if (!ships && !meets) return 'Marca cómo entregas: envíos, en persona o ambas.'
    if (links[0] == null) return 'Revisa el link de Facebook.'
    if (links[1] == null) return 'Revisa el link de Instagram.'
    if (links[2] == null) return 'Revisa el link de tu página.'
    if (store && links.every((link) => !link)) return 'Agrega al menos un link de tu tienda: Facebook, Instagram o página web.'
    if (storefront && photos.length === 0) return 'Agrega al menos una foto de tu local.'
    if (about.trim().length < ABOUT_MIN) return `Cuéntanos un poco más: faltan ${ABOUT_MIN - about.trim().length} caracteres.`
    return null
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const digits = whatsapp.replace(/\D/g, '')
    const links = [normalizeSocial(facebook, 'facebook'), normalizeSocial(instagram, 'instagram'), normalizeWebsite(website)]
    const problem = firstProblem(links, digits)
    if (problem || !sellerType) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    const uploaded: string[] = []
    try {
      const photoPaths: string[] = []
      for (const photo of photos) {
        if (photo.path) photoPaths.push(photo.path)
        else if (photo.file) {
          const path = await uploadStorePhoto(userId, photo.file)
          uploaded.push(path)
          photoPaths.push(path)
        }
      }
      await (verified ? updateSellerDetails : submitSellerApplication)({
        sellerType,
        storeName: store ? storeName : '',
        whatsapp: digits,
        city,
        state,
        address: storefront ? address : '',
        ships,
        meetsInPerson: meets,
        facebookUrl: links[0] ?? '',
        instagramUrl: links[1] ?? '',
        websiteUrl: links[2] ?? '',
        photoPaths,
        about,
      })
      await pruneStorePhotos(userId, photoPaths).catch(() => undefined)
      onSent()
    } catch (reason: unknown) {
      await deleteStorePhotos(uploaded).catch(() => undefined)
      setError(reason instanceof Error ? reason.message : 'No pude enviar la solicitud.')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
      <FormSection
        title={locked ? initial.storeName || sellerTypeLabel(initial.sellerType) : '¿Cómo vendes?'}
        hint={locked ? 'El nombre, el tipo y las fotos ya se verificaron, así que no cambian.' : undefined}
      >
        {locked ? null : (
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de vendedor">
              {SELLER_TYPES.map((item) => (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                    sellerType === item.id ? 'border-accent-text' : 'border-line hover:border-muted'
                  }`}
                >
                  <input
                    type="radio"
                    name="seller-type"
                    checked={sellerType === item.id}
                    onChange={() => setSellerType(item.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-accent-text"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-paper">{item.label}</span>
                    <span className="block text-xs text-muted">{item.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {store && !locked ? <Field label="Nombre de la tienda" value={storeName} onChange={setStoreName} maxLength={80} /> : null}
          <div role="group" aria-label="Entregas">
            <p className="text-xs text-muted">¿Cómo entregas?</p>
            <div className="flex flex-wrap gap-x-5">
              <Check label="Hago envíos" checked={ships} onChange={setShips} />
              <Check label="Entrego en persona" checked={meets} onChange={setMeets} />
            </div>
          </div>
        </FormSection>

        <FormSection title="Contacto y ubicación">
          <Field
            label="WhatsApp"
            value={whatsapp}
            onChange={setWhatsapp}
            maxLength={24}
            inputMode="tel"
            autoComplete="tel"
            placeholder="+52 55 1234 5678"
          />
          <LocationFields state={state} city={city} onState={setState} onCity={setCity} />
          {storefront ? (
            <Field label="Dirección del local" value={address} onChange={setAddress} maxLength={200} placeholder="Calle, número, colonia o plaza" />
          ) : null}
        </FormSection>

        <FormSection
          title="Links"
          hint={store ? 'Agrega al menos uno. Nos ayudan a confirmar que la tienda es tuya.' : 'Opcional, pero ayuda a que te aprobemos más rápido.'}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Facebook" value={facebook} onChange={setFacebook} maxLength={200} placeholder="facebook.com/tutienda" />
            <Field label="Instagram" value={instagram} onChange={setInstagram} maxLength={200} placeholder="@tutienda" />
          </div>
          <Field label="Página web o tienda en línea" value={website} onChange={setWebsite} maxLength={200} placeholder="tutienda.com" />
        </FormSection>

        {locked ? null : (
        <FormSection
          title="Fotos"
          aside={`${photos.length}/${MAX_STORE_PHOTOS}`}
          hint={storefront ? 'Fachada, mostrador o vitrinas. Al menos una.' : 'Tu inventario, tu mesa en eventos o tus empaques. Opcional.'}
        >
          <ul className="grid grid-cols-4 gap-2 sm:gap-3">
            {photos.map((photo, index) => (
              <li key={photo.id} className="relative">
                {photo.url ? (
                  <img src={photo.url} alt={`Foto ${index + 1}`} className={`${PHOTO_SLOT} border border-line object-cover`} />
                ) : (
                  <span className={`block ${PHOTO_SLOT} border border-line bg-subtle`} />
                )}
                <button
                  type="button"
                  aria-label={`Quitar foto ${index + 1}`}
                  onClick={() => setPhotos((current) => current.filter((item) => item.id !== photo.id))}
                  className="absolute top-1 right-1 grid h-7 w-7 place-items-center rounded-full border border-line bg-surface text-paper"
                >
                  ×
                </button>
              </li>
            ))}
            {Array.from({ length: MAX_STORE_PHOTOS - photos.length }, (_, index) => (
              <li key={`slot-${index}`} aria-hidden={index > 0}>
                <label
                  className={`grid ${PHOTO_SLOT} cursor-pointer place-items-center border border-dashed border-muted/60 text-center text-xs text-muted transition-colors hover:border-accent-text hover:text-accent-text`}
                >
                  {index === 0 ? '+ Agregar' : '+'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    tabIndex={index === 0 ? undefined : -1}
                    className="sr-only"
                    onChange={(event) => {
                      addPhotos(event.target.files)
                      event.target.value = ''
                    }}
                  />
                </label>
              </li>
            ))}
          </ul>
        </FormSection>
      )}

      <FormSection title="Sobre ti">
        <label className="block text-xs text-muted">
          Descripción de tu tienda. Se muestra en tu página: qué vendes y desde cuándo.
          <textarea
            rows={4}
            maxLength={ABOUT_MAX}
            value={about}
            onChange={(event) => setAbout(event.target.value)}
            placeholder="Por ejemplo: desde cuándo vendes, eventos o referencias."
            className={`${CONTROL} py-2`}
          />
        </label>
      </FormSection>

      <p className="text-xs text-muted">
        {verified ? 'Tu tienda tiene' : 'Al aprobarse, tu tienda tendrá'} una página pública con tu nombre, ciudad, tipo, entregas, WhatsApp, links
        y descripción. La dirección y las fotos solo las vemos tú y el equipo de Kardexia.{' '}
        <a href="/privacidad" className="text-accent-text hover:underline">
          Aviso de Privacidad
        </a>
      </p>
      {error ? (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className={PRIMARY_BUTTON}
        >
          {busy ? 'Guardando…' : verified ? 'Guardar cambios' : 'Enviar solicitud'}
        </button>
        {onCancel ? (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={SECONDARY_BUTTON}
          >
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  )
}

function Field({
  label,
  value,
  onChange,
  ...input
}: {
  label: string
  value: string
  onChange: (value: string) => void
  maxLength: number
  placeholder?: string
  inputMode?: 'tel'
  autoComplete?: string
}) {
  return (
    <label className="block text-xs text-muted">
      {label}
      <input
        {...input}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${CONTROL} h-11`}
      />
    </label>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-paper">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-accent-text"
      />
      {label}
    </label>
  )
}

function FormSection({ title, aside, hint, children }: { title: string; aside?: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-base font-semibold tracking-tight text-paper">{title}</h3>
        {aside ? <span className="text-xs text-muted tabular-nums">{aside}</span> : null}
      </div>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  )
}

const OTHER_CITY = '__other__'

/** Estado y municipio de listas fijas. `Otra` abre un campo libre para lo que no esté en el catálogo. */
function LocationFields({
  state,
  city,
  onState,
  onCity,
}: {
  state: string
  city: string
  onState: (value: string) => void
  onCity: (value: string) => void
}) {
  const [catalog, setCatalog] = useState<Record<string, string> | null>(null)
  const [failed, setFailed] = useState(false)
  const [other, setOther] = useState(false)

  useEffect(() => {
    let live = true
    import('../../data/mexicoMunicipalities')
      .then((module) => {
        if (live) setCatalog(module.MUNICIPALITIES)
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [])

  const cities = catalog?.[state]?.split('|') ?? []
  const custom = other || failed || (catalog != null && city !== '' && !cities.includes(city))
  const place = state === 'Ciudad de México' ? 'Alcaldía' : 'Ciudad o municipio'

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-muted">
          Estado
          <select
            value={state}
            autoComplete="address-level1"
            onChange={(event) => {
              onState(event.target.value)
              onCity('')
              setOther(false)
            }}
            className={`${CONTROL} h-11`}
          >
            <option value="" disabled>
              Elige tu estado
            </option>
            {MEXICO_STATES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        {failed ? null : (
          <label className="block text-xs text-muted">
            {place}
            <select
              value={custom ? OTHER_CITY : city}
              disabled={!state || !catalog}
              onChange={(event) => {
                const next = event.target.value
                setOther(next === OTHER_CITY)
                onCity(next === OTHER_CITY ? '' : next)
              }}
              className={`${CONTROL} h-11`}
            >
              <option value="" disabled>
                {!state ? 'Primero elige tu estado' : catalog ? 'Elige una opción' : 'Cargando…'}
              </option>
              {cities.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value={OTHER_CITY}>Otra</option>
            </select>
          </label>
        )}
      </div>
      {custom ? <Field label="Escribe tu ciudad o municipio" value={city} onChange={onCity} maxLength={80} /> : null}
    </>
  )
}

export function formatDay(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}
