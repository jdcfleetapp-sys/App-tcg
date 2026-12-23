import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  deleteStorePhotos,
  MAX_STORE_PHOTOS,
  pruneStorePhotos,
  storePhotoUrls,
  submitSellerApplication,
  uploadStorePhoto,
  type SellerApplication,
  type SellerType,
} from '../../services/profile'
import { SellerDetails } from './SellerDetails'
import { hasStorefront, normalizeSocial, normalizeWebsite, SELLER_TYPES } from './sellerForm'

const ABOUT_MIN = 20
const ABOUT_MAX = 600

export function SellerSection({
  userId,
  verified,
  application,
  onChanged,
  onGoMarket,
}: {
  userId: string
  verified: boolean
  application: SellerApplication | null
  onChanged: () => void
  onGoMarket: () => void
}) {
  const [editing, setEditing] = useState(false)

  if (verified) {
    return (
      <Card title="Ya eres vendedor verificado">
        <p className="text-sm text-muted">
          Puedes publicar cartas desde su ficha o desde tus carpetas, y administrarlas en Mercado → Cartas → Mis publicaciones.
        </p>
        <button
          type="button"
          onClick={onGoMarket}
          className="mt-4 min-h-10 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg"
        >
          Ir a Mercado
        </button>
      </Card>
    )
  }

  if (application?.status === 'pending' && !editing) {
    return (
      <Card title="Solicitud en revisión">
        <p className="text-sm text-muted">
          La enviaste el {formatDay(application.submittedAt)}. Cuando se apruebe vas a poder publicar cartas en Mercado.
        </p>
        <div className="mt-4 border-t border-line pt-4">
          <SellerDetails data={application} />
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-4 min-h-10 rounded-full border border-line px-4 py-2 text-sm text-paper hover:bg-subtle"
        >
          Corregir datos
        </button>
      </Card>
    )
  }

  return (
    <Card title="Regístrate como vendedor">
      {application?.status === 'rejected' ? (
        <div className="mb-4 rounded-xl border border-alert px-3 py-2 text-sm">
          <p className="font-semibold text-paper">Tu solicitud no fue aprobada.</p>
          {application.reviewNote ? <p className="mt-0.5 text-muted">{application.reviewNote}</p> : null}
          <p className="mt-0.5 text-muted">Puedes corregir los datos y enviarla otra vez.</p>
        </div>
      ) : (
        <p className="text-sm text-muted">
          Para publicar cartas en Mercado revisamos cada cuenta. Así quien compra sabe con quién trata.
        </p>
      )}
      <ApplicationForm
        userId={userId}
        initial={application}
        onCancel={editing ? () => setEditing(false) : undefined}
        onSent={() => {
          setEditing(false)
          onChanged()
        }}
      />
    </Card>
  )
}

type PhotoDraft = { id: string; url: string | null; path: string | null; file: File | null }

function ApplicationForm({
  userId,
  initial,
  onSent,
  onCancel,
}: {
  userId: string
  initial: SellerApplication | null
  onSent: () => void
  onCancel?: () => void
}) {
  const [sellerType, setSellerType] = useState<SellerType | null>(initial?.sellerType ?? null)
  const [storeName, setStoreName] = useState(initial?.storeName ?? '')
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp ?? '')
  const [city, setCity] = useState(initial?.city ?? '')
  const [state, setState] = useState(initial?.state ?? '')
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
    if (city.trim().length < 2 || state.trim().length < 2) return 'Escribe tu ciudad y tu estado.'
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
      await submitSellerApplication({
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
    <form onSubmit={onSubmit} noValidate className="mt-4 space-y-5">
      <fieldset>
        <legend className="text-sm font-semibold text-paper">¿Cómo vendes?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {SELLER_TYPES.map((item) => (
            <label
              key={item.id}
              className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2.5 ${
                sellerType === item.id ? 'border-lime bg-lime/15' : 'border-line hover:bg-subtle'
              }`}
            >
              <input
                type="radio"
                name="seller-type"
                checked={sellerType === item.id}
                onChange={() => setSellerType(item.id)}
                className="mt-1"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-paper">{item.label}</span>
                <span className="block text-xs text-muted">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-3">
        {store ? <Field label="Nombre de la tienda" value={storeName} onChange={setStoreName} maxLength={80} /> : null}
        <Field label="WhatsApp" value={whatsapp} onChange={setWhatsapp} maxLength={24} inputMode="tel" autoComplete="tel" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ciudad" value={city} onChange={setCity} maxLength={80} />
          <Field label="Estado" value={state} onChange={setState} maxLength={80} />
        </div>
        {storefront ? (
          <Field label="Dirección del local" value={address} onChange={setAddress} maxLength={200} placeholder="Calle, número, colonia o plaza" />
        ) : null}
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-paper">¿Cómo entregas?</legend>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
          <Check label="Hago envíos" checked={ships} onChange={setShips} />
          <Check label="Entrego en persona" checked={meets} onChange={setMeets} />
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-paper">Tus links</legend>
        <p className="mt-1 text-xs text-muted">
          {store ? 'Agrega al menos uno. Nos ayudan a confirmar que la tienda es tuya.' : 'Opcional, pero ayuda a que te aprobemos más rápido.'}
        </p>
        <Field label="Facebook" value={facebook} onChange={setFacebook} maxLength={200} placeholder="facebook.com/tutienda" />
        <Field label="Instagram" value={instagram} onChange={setInstagram} maxLength={200} placeholder="@tutienda" />
        <Field label="Página web o tienda en línea" value={website} onChange={setWebsite} maxLength={200} placeholder="tutienda.com" />
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold text-paper">
          Fotos ({photos.length}/{MAX_STORE_PHOTOS})
        </legend>
        <p className="mt-1 text-xs text-muted">
          {storefront ? 'Fachada, mostrador o vitrinas. Al menos una.' : 'Tu inventario, tu mesa en eventos o tus empaques. Opcional.'}
        </p>
        <ul className="mt-2 grid grid-cols-4 gap-2">
          {photos.map((photo, index) => (
            <li key={photo.id} className="relative">
              {photo.url ? (
                <img src={photo.url} alt={`Foto ${index + 1}`} className="aspect-square w-full rounded-lg border border-line object-cover" />
              ) : (
                <span className="block aspect-square w-full rounded-lg border border-line bg-subtle" />
              )}
              <button
                type="button"
                aria-label={`Quitar foto ${index + 1}`}
                onClick={() => setPhotos((current) => current.filter((item) => item.id !== photo.id))}
                className="absolute top-1 right-1 grid h-8 w-8 place-items-center rounded-full border border-line bg-ink text-paper"
              >
                ×
              </button>
            </li>
          ))}
          {photos.length < MAX_STORE_PHOTOS ? (
            <li>
              <label className="grid aspect-square w-full cursor-pointer place-items-center rounded-lg border border-dashed border-line text-center text-xs text-muted hover:bg-subtle">
                + Agregar
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(event) => {
                    addPhotos(event.target.files)
                    event.target.value = ''
                  }}
                />
              </label>
            </li>
          ) : null}
        </ul>
      </fieldset>

      <label className="block text-xs text-muted">
        ¿Qué vendes y dónde has vendido antes?
        <textarea
          rows={4}
          maxLength={ABOUT_MAX}
          value={about}
          onChange={(event) => setAbout(event.target.value)}
          placeholder="Por ejemplo: desde cuándo vendes, eventos o referencias."
          className="mt-1 w-full rounded-lg border border-line bg-subtle px-3 py-2 text-sm text-paper outline-none"
        />
      </label>
      <p className="text-xs text-muted">
        Solo tú y el equipo de Kardexia ven estos datos y fotos.{' '}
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
          className="min-h-10 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
        >
          {busy ? 'Enviando…' : 'Enviar solicitud'}
        </button>
        {onCancel ? (
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-10 rounded-full border border-line px-4 py-2 text-sm text-paper"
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
        className="mt-1 h-11 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-paper outline-none"
      />
    </label>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-paper">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="mb-2 font-display text-lg font-semibold tracking-tight text-paper">{title}</h2>
      {children}
    </div>
  )
}

export function formatDay(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}
