import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { formatPortfolioAmount, FX_FALLBACK, roundCents, shownAmount } from '../../lib/currency'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { LocationFields } from '../../components/LocationFields'
import { VariantPicker } from '../../components/VariantPicker'
import { useFxRates } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import { MEXICO_STATES } from '../../data/mexicoStates'
import { CONDITIONS } from '../../lib/conditions'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { suggestedPacks } from '../../lib/sealedPacks'
import {
  createListing,
  DESCRIPTION_MAX,
  LISTING_DAYS,
  LISTING_GRADERS,
  LISTING_GRADES,
  SEALED_TYPES,
  updateListing,
  type ListingCategory,
  type ListingInput,
} from '../../services/market'
import { getMyApplication } from '../../services/profile'
import { resolveVariantId } from '../../services/cardVariants'
import { quoteVariant, useCardVariants } from '../../services/variantPrices'
import { deleteListingPhotos, uploadListingPhoto, type ListingPhotoAsset } from '../../services/mediaStorage'
import { CardImage } from '../search/CardImage'
import { CatalogPicker } from './CatalogPicker'
import type { ListingDraft } from './listingDraft'
import { DELIVERY_LABELS, deliveryField, offersDelivery } from './listingFilters'
import { SealedTypeArt } from './SealedTypeArt'

const CARD_PHOTOS_MIN = 3
const PHOTOS_MAX = 4
const LANGUAGES: CardLanguage[] = ['ES-LATAM', 'EN', 'JP']

type Photo = { key: string; url: string; asset: ListingPhotoAsset | null; file: File | null }

/** Alta, edición y duplicado de una publicación. */
export function ProductForm({
  userId,
  draft,
  onClose,
  onSaved,
}: {
  userId: string
  draft: ListingDraft
  onClose: () => void
  onSaved: (category: ListingCategory) => void
}) {
  const editing = draft.id != null
  const [form, setForm] = useState(draft)
  const [photos, setPhotos] = useState<Photo[]>(() =>
    draft.photos.map((asset) => ({ key: asset.fullPath, url: asset.thumbUrl || asset.fullUrl, asset, file: null })),
  )
  // Lo ya guardado también cuenta como escrito por el vendedor.
  const [packsEdited, setPacksEdited] = useState(draft.title !== '' && draft.packs !== '')
  const [guideOpen, setGuideOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const localUrls = useRef<string[]>([])
  /** Lo que el vendedor ya cambió no lo pisan los datos de su tienda al llegar. */
  const touched = useRef({ place: false, delivery: false })
  const isCard = form.category === 'card'
  const known = useCardVariants(isCard ? (form.card?.cardId ?? null) : null)
  const fx = useFxRates()
  const variants = known?.variants ?? []
  const variantId = resolveVariantId(form.card?.variant ?? 'normal', variants)
  const reference = known ? referenceOf(variantId) : form.reference
  const showsArt = !isCard && photos.length === 0

  useEffect(() => {
    const urls = localUrls.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  useEffect(() => {
    if (draft.state) return
    let live = true
    void getMyApplication(userId)
      .then((store) => {
        if (!live || store?.status !== 'approved') return
        setForm((current) => ({
          ...current,
          ...(touched.current.place ? {} : { state: MEXICO_STATES.find((item) => item === store.state) ?? '', city: store.city }),
          ...(touched.current.delivery || draft.id != null
            ? {}
            : { deliveryPersonal: store.meetsInPerson, deliveryShipping: store.ships || !store.meetsInPerson }),
        }))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [userId, draft])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy && !guideOpen) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, guideOpen, onClose])

  function set(next: Partial<ListingDraft>) {
    setForm((current) => ({ ...current, ...next }))
  }

  function referenceOf(id: string): number | null {
    if (!known) return null
    const variant = known.variants.find((item) => item.id === id) ?? null
    return quoteVariant(variant, { rarity: known.rarity, condition: form.condition, language: form.language, fx }).intercambio
  }

  function setVariant(id: string) {
    if (!form.card) return
    const next = referenceOf(id)
    // El precio sugerido sigue a la variante; uno escrito a mano se respeta.
    const priceOf = (value: number | null) => (value == null ? '' : String(shownAmount(value)))
    const suggested = form.price !== '' && (form.price === priceOf(reference) || form.price === priceOf(form.reference))
    set({
      card: { ...form.card, variant: id },
      reference: next,
      ...(suggested ? { price: priceOf(next) } : {}),
    })
  }

  function setLanguage(language: CardLanguage) {
    // Las cartas japonesas son otro catálogo: al cruzar hay que elegir de nuevo.
    const crosses = (form.language === 'JP') !== (language === 'JP')
    set({ language, packs: form.packs === '' ? '' : nextPacks(form.sealedType, language), ...(crosses ? { card: null } : {}) })
  }

  /** La cantidad sugerida, salvo que el vendedor haya escrito la suya. */
  function nextPacks(type: string, language: CardLanguage): string {
    return packsEdited ? form.packs : suggestedPacks(type, language)
  }

  function addPhotos(list: FileList | null) {
    const added = [...(list ?? [])].slice(0, PHOTOS_MAX - photos.length).map((file) => {
      const url = URL.createObjectURL(file)
      localUrls.current.push(url)
      return { key: crypto.randomUUID(), url, asset: null, file }
    })
    setPhotos((current) => [...current, ...added])
  }

  /** Devuelve los datos listos para guardar o el motivo por el que faltan. */
  function read(): Omit<ListingInput, 'id' | 'photos'> | string {
    if (isCard && !form.card) return 'Busca y elige la carta.'
    if (!isCard && form.title.trim().length < 2) return 'Escribe el título del producto.'
    if (isCard && photos.length < CARD_PHOTOS_MIN) return `Agrega al menos ${CARD_PHOTOS_MIN} fotos reales de la carta.`
    const packs = Number(form.packs || 0)
    if (!isCard && (!Number.isInteger(packs) || packs < 0 || packs > 999)) return 'La cantidad de sobres va de 0 a 999.'
    const price = Number(form.price.replace(/[^0-9.]/g, ''))
    if (!(price > 0) || price > 10_000_000) return 'Escribe un precio en MXN mayor que cero.'
    const stock = Number(form.stock)
    if (!Number.isInteger(stock) || stock < 1 || stock > 999) return 'El stock va de 1 a 999.'
    const link = readLink(form.purchaseUrl)
    if (link === undefined) return 'Revisa el link de compra.'
    if (!form.state) return 'Elige el estado donde está el producto.'
    if (form.city.trim().length === 1) return 'Escribe la ciudad completa.'
    if (!DELIVERY_LABELS.some(([id]) => offersDelivery(form, id))) return 'Marca al menos un tipo de entrega.'
    const graded = isCard && form.isGraded
    const image = form.card?.imageUrl
    return {
      userId,
      category: form.category,
      title: isCard ? form.card!.name : form.title,
      cardId: isCard ? form.card!.cardId : null,
      setName: isCard ? form.card!.setName : null,
      localId: isCard ? form.card!.localId : null,
      officialImageUrl: isCard && image?.startsWith('https://') ? image : null,
      binderCardId: isCard ? form.card!.binderCardId : null,
      language: form.language,
      condition: isCard && !graded ? form.condition : null,
      variant: isCard ? variantId : 'normal',
      isGraded: graded,
      gradingCompany: graded ? form.gradingCompany : null,
      grade: graded ? form.grade : null,
      sealedType: isCard ? null : form.sealedType,
      packCount: isCard || packs === 0 ? null : packs,
      description: isCard ? null : form.description.trim() || null,
      priceMxn: roundCents(price),
      stock,
      purchaseUrl: link,
      state: form.state,
      city: form.city.trim() || null,
      deliveryPersonal: form.deliveryPersonal,
      deliveryShipping: form.deliveryShipping,
      deliveryPickup: form.deliveryPickup,
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const data = read()
    if (typeof data === 'string') {
      setError(data)
      return
    }
    setBusy(true)
    setError(null)
    const id = draft.id ?? crypto.randomUUID()
    const uploaded: ListingPhotoAsset[] = []
    try {
      const assets: ListingPhotoAsset[] = []
      for (const photo of photos) {
        if (photo.asset) assets.push(photo.asset)
        else if (photo.file) {
          const asset = await uploadListingPhoto(photo.file, { userId, listingId: id })
          uploaded.push(asset)
          assets.push(asset)
        }
      }
      const input: ListingInput = { ...data, id, photos: assets }
      if (editing) await updateListing(input, draft.photos)
      else await createListing(input)
      onSaved(form.category)
    } catch (reason: unknown) {
      await deleteListingPhotos(uploaded).catch(() => undefined)
      setError(friendlyError(reason, 'No pude guardar el producto.'))
      setBusy(false)
    }
  }

  const grades = LISTING_GRADES.filter((grade) => grade !== '10 Black Label' || form.gradingCompany === 'BGS')

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar formulario" disabled={busy} className="absolute inset-0 bg-black/60" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        noValidate
        onSubmit={onSubmit}
        className="relative z-10 flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl border border-line bg-surface sm:mx-4 sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 id="product-form-title" className="font-display text-lg font-semibold tracking-tight text-paper">
            {editing ? 'Editar producto' : 'Nuevo producto'}
          </h2>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={busy}
            onClick={onClose}
            className="tap relative grid h-9 w-9 place-items-center rounded-full text-lg text-muted hover:bg-subtle hover:text-paper"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {editing ? null : (
            <Segmented
              label="Categoría"
              value={form.category}
              options={[
                ['card', 'Carta suelta'],
                ['sealed', 'Producto sellado'],
              ]}
              onChange={(category) => set({ category })}
            />
          )}

          <Segmented label="Idioma" value={form.language} options={LANGUAGES.map((item) => [item, item])} onChange={setLanguage} />

          {isCard ? (
            <>
              {form.card ? (
                <div className="flex items-center gap-3 rounded-xl border border-line p-3">
                  <CardImage
                    src={form.card.imageUrl}
                    fallbackSrc={form.card.imageUrl}
                    name={form.card.name}
                    number={form.card.localId ?? ''}
                    compact
                    className="h-16 w-12 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-paper">{form.card.name}</p>
                    <p className="truncate text-xs text-muted">
                      {[form.card.localId, form.card.setName].filter(Boolean).join(' · ') || 'Sin expansión'}
                    </p>
                    {reference != null || known ? (
                      <p className="mt-0.5 text-xs text-muted tabular-nums">
                        Referencia Kardexia: {reference == null ? 'sin precio' : formatPortfolioAmount(reference, 'MXN', FX_FALLBACK)}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => set({ card: null, reference: null })}
                    className="min-h-9 shrink-0 text-xs text-accent-text hover:underline"
                  >
                    Cambiar
                  </button>
                </div>
              ) : (
                <CatalogPicker language={form.language} onPick={(card) => set({ card, reference: null })} />
              )}

              {form.card ? (
                <div>
                  <p className="text-xs text-muted">Variante</p>
                  <VariantPicker variants={variants} value={variantId} onChange={setVariant} />
                </div>
              ) : null}

              <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-paper">
                <input
                  type="checkbox"
                  checked={form.isGraded}
                  onChange={(event) => set({ isGraded: event.target.checked })}
                  className="h-4 w-4 accent-accent-text"
                />
                Es carta gradeada
              </label>
              {form.isGraded ? (
                <div className="grid grid-cols-2 gap-3">
                  <Select
                    label="Empresa"
                    value={form.gradingCompany}
                    options={LISTING_GRADERS}
                    onChange={(gradingCompany) =>
                      set({ gradingCompany, ...(gradingCompany !== 'BGS' && form.grade === '10 Black Label' ? { grade: '10' } : {}) })
                    }
                  />
                  <Select label="Calificación" value={form.grade} options={grades} onChange={(grade) => set({ grade })} />
                </div>
              ) : (
                <Segmented
                  label={
                    <span className="inline-flex items-center gap-2">
                      Condición <ConditionGuideButton onClick={() => setGuideOpen(true)} />
                    </span>
                  }
                  name="Condición"
                  value={form.condition}
                  options={CONDITIONS.map((item) => [item, item])}
                  onChange={(condition) => set({ condition })}
                />
              )}
            </>
          ) : (
            <>
              <label className="block text-xs text-muted">
                Título corto
                <input
                  value={form.title}
                  maxLength={100}
                  onChange={(event) => set({ title: event.target.value })}
                  placeholder="Dominio Delta ETB"
                  className={`${CONTROL} h-11`}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Select
                  label="Tipo"
                  value={form.sealedType}
                  options={SEALED_TYPES}
                  onChange={(sealedType) => set({ sealedType, packs: nextPacks(sealedType, form.language) })}
                />
                <label className="block text-xs text-muted">
                  Cantidad de sobres
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={form.packs}
                    onChange={(event) => {
                      setPacksEdited(event.target.value.trim() !== '')
                      set({ packs: event.target.value })
                    }}
                    placeholder="Opcional"
                    className={`${CONTROL} h-11 tabular-nums`}
                  />
                </label>
              </div>
              <label className="block text-xs text-muted">
                <span className="flex justify-between gap-3">
                  Descripción (opcional)
                  <span className="tabular-nums">
                    {form.description.length}/{DESCRIPTION_MAX}
                  </span>
                </span>
                <textarea
                  rows={3}
                  value={form.description}
                  maxLength={DESCRIPTION_MAX}
                  onChange={(event) => set({ description: event.target.value })}
                  placeholder="Qué incluye, estado de la caja o notas de envío."
                  className={`${CONTROL} py-2`}
                />
              </label>
            </>
          )}

          <div>
            <p className="text-xs text-muted">
              {isCard ? `Fotos reales (${photos.length}/${PHOTOS_MAX}). Mínimo ${CARD_PHOTOS_MIN}: frente, reverso y detalle.` : `Fotos opcionales (${photos.length}/${PHOTOS_MAX}). Sin fotos se usa la imagen del tipo de producto.`}
            </p>
            <ul className="mt-1.5 grid grid-cols-4 gap-2">
              {photos.map((photo, index) => (
                <li key={photo.key} className="relative">
                  <img src={photo.url} alt={`Foto ${index + 1}`} className="aspect-square w-full rounded-lg border border-line object-cover" />
                  <button
                    type="button"
                    aria-label={`Quitar foto ${index + 1}`}
                    onClick={() => setPhotos((current) => current.filter((item) => item.key !== photo.key))}
                    className="tap absolute top-1 right-1 grid h-7 w-7 place-items-center rounded-full border border-line bg-surface text-paper"
                  >
                    ×
                  </button>
                </li>
              ))}
              {showsArt ? (
                <li>
                  <SealedTypeArt type={form.sealedType} className="aspect-square w-full rounded-lg" />
                </li>
              ) : null}
              {Array.from({ length: PHOTOS_MAX - photos.length - (showsArt ? 1 : 0) }, (_, index) => (
                <li key={`slot-${index}`} aria-hidden={index > 0}>
                  <label className="grid aspect-square w-full cursor-pointer place-items-center rounded-lg border border-dashed border-muted/60 text-center text-xs text-muted transition-colors hover:border-accent-text hover:text-accent-text">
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
          </div>

          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <label className="block text-xs text-muted">
              Precio (MXN)
              <input
                inputMode="decimal"
                value={form.price}
                maxLength={12}
                onChange={(event) => set({ price: event.target.value })}
                placeholder="1200"
                className={`${CONTROL} h-11 tabular-nums`}
              />
            </label>
            <label className="block text-xs text-muted">
              Stock
              <input
                type="number"
                min={1}
                max={999}
                value={form.stock}
                onChange={(event) => set({ stock: event.target.value })}
                className={`${CONTROL} h-11 tabular-nums`}
              />
            </label>
          </div>

          <LocationFields
            state={form.state}
            city={form.city}
            onState={(state) => {
              touched.current.place = true
              set({ state })
            }}
            onCity={(city) => {
              touched.current.place = true
              set({ city })
            }}
          />

          <div role="group" aria-label="Entregas">
            <p className="text-xs text-muted">Entregas. Elige al menos una.</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {DELIVERY_LABELS.map(([id, label]) => (
                <label
                  key={id}
                  className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm text-paper transition-colors ${
                    offersDelivery(form, id) ? 'border-accent-text' : 'border-line hover:border-muted'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={offersDelivery(form, id)}
                    onChange={(event) => {
                      touched.current.delivery = true
                      set({ [deliveryField(id)]: event.target.checked })
                    }}
                    className="h-4 w-4 accent-accent-text"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <label className="block text-xs text-muted">
            Link de compra (opcional)
            <input
              inputMode="url"
              value={form.purchaseUrl}
              maxLength={500}
              onChange={(event) => set({ purchaseUrl: event.target.value })}
              placeholder="tutienda.com/producto"
              className={`${CONTROL} h-11`}
            />
            <span className="mt-1 block">
              {form.purchaseUrl.trim()
                ? 'El botón llevará a este link.'
                : 'Sin link, el botón abre tu WhatsApp verificado, que será visible para quien vea la publicación.'}
            </span>
          </label>
        </div>

        <div className="border-t border-line px-4 py-3">
          {error ? (
            <p role="alert" className="mb-2 text-sm text-alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Publicar'}
            </button>
            <button type="button" disabled={busy} onClick={onClose} className={SECONDARY_BUTTON}>
              Cancelar
            </button>
            {editing ? null : <span className="text-xs text-muted">Vigencia de {LISTING_DAYS} días, renovable.</span>}
          </div>
        </div>
      </form>
      <ConditionGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  )
}

/** null si está vacío, undefined si no es un link válido. */
function readLink(raw: string): string | null | undefined {
  const value = raw.trim()
  if (!value) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`)
    const web = url.protocol === 'https:' || url.protocol === 'http:'
    return web && !url.username && /\.[a-z]{2,}$/i.test(url.hostname) ? url.toString() : undefined
  } catch {
    return undefined
  }
}

function Segmented<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: ReactNode
  name?: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={name ?? (typeof label === 'string' ? label : undefined)}>
      <p className="text-xs text-muted">{label}</p>
      <div className="mt-1 inline-flex max-w-full rounded-full border border-line bg-raised p-0.5">
        {options.map(([id, caption]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`min-h-9 rounded-full px-3 py-1 text-sm whitespace-nowrap sm:px-4 ${
              value === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted hover:text-paper'
            }`}
          >
            {caption}
          </button>
        ))}
      </div>
    </div>
  )
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly string[]
  onChange: (value: string) => void
}) {
  return (
    <label className="block text-xs text-muted">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={`${CONTROL} h-11`}>
        {options.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>
    </label>
  )
}
