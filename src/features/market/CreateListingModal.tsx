import type { Session } from '@supabase/supabase-js'
import { useEffect, useState, type ReactNode } from 'react'
import { ConditionGuideButton, ConditionGuideModal } from '../../components/ConditionGuideModal'
import { useFormatMoney } from '../../context/PreferencesContext'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { CONDITIONS } from '../../lib/conditions'
import { createListing, FREE_ACTIVE_LISTING_LIMIT, type ListingType } from '../../services/market'
import { deleteListingPhotos, uploadListingPhoto, type ListingPhotoAsset } from '../../services/mediaStorage'
import { variantLabel } from '../../services/cardVariants'
import type { ListingSeed } from './types'

const TYPES: { id: ListingType; label: string }[] = [
  { id: 'sale', label: 'Venta' },
  { id: 'trade', label: 'Cambio' },
  { id: 'both', label: 'Venta o cambio' },
]

export function CreateListingModal({
  seed,
  session,
  onSignIn,
  onClose,
  onCreated,
}: {
  seed: ListingSeed
  session: Session | null
  onSignIn: () => void
  onClose: () => void
  onCreated: () => void
}) {
  const money = useFormatMoney()
  const [language, setLanguage] = useState<CardLanguage>(seed.language)
  const [condition, setCondition] = useState<CardCondition>(seed.condition)
  const [variant, setVariant] = useState(seed.variant || 'normal')
  const [listingType, setListingType] = useState<ListingType>('sale')
  const [price, setPrice] = useState(seed.suggested.intercambio == null ? '' : String(seed.suggested.intercambio))
  const [city, setCity] = useState('')
  const [stateName, setStateName] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [notes, setNotes] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [guideOpen, setGuideOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file))
    setPreviews(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [files])

  async function publish() {
    if (!session) {
      onSignIn()
      return
    }
    if (files.length < 1 || files.length > 4) {
      setError('Sube entre 1 y 4 fotos reales de la carta.')
      return
    }
    const numeric = Number(price.replace(',', '.'))
    const priceMxn = price.trim() ? numeric : null
    if (listingType !== 'trade' && (priceMxn == null || !Number.isFinite(priceMxn) || priceMxn <= 0)) {
      setError('Escribe un precio en MXN mayor que cero.')
      return
    }
    if (priceMxn != null && (!Number.isFinite(priceMxn) || priceMxn < 0)) {
      setError('El precio no es válido.')
      return
    }
    const phone = whatsapp.trim()
    if (phone && phone.replace(/\D/g, '').length < 10) {
      setError('El WhatsApp necesita al menos 10 dígitos.')
      return
    }
    setBusy(true)
    setError(null)
    const listingId = crypto.randomUUID()
    const photos: ListingPhotoAsset[] = []
    try {
      for (const file of files) {
        photos.push(await uploadListingPhoto(file, { userId: session.user.id, listingId }))
      }
      await createListing({
        id: listingId,
        userId: session.user.id,
        cardId: seed.cardId,
        cardName: seed.cardName,
        setName: seed.setName,
        localId: seed.localId,
        officialImageUrl: seed.officialImageUrl,
        binderCardId: seed.binderCardId,
        language,
        condition,
        variant: variant.trim() || 'normal',
        listingType,
        priceMxn: listingType === 'trade' && !price.trim() ? null : priceMxn,
        photos,
        city: city.trim() || null,
        state: stateName.trim() || null,
        contactWhatsapp: phone || null,
        notes: notes.trim() || null,
      })
      onCreated()
    } catch (reason: unknown) {
      if (photos.length > 0) {
        await deleteListingPhotos(photos).catch(() => undefined)
      }
      setError(reason instanceof Error ? reason.message : 'No pude publicar la carta.')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar publicación" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-listing-title"
        className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto border border-line bg-ink px-4 py-4 sm:mx-4"
        onSubmit={(event) => {
          event.preventDefault()
          void publish()
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="create-listing-title" className="font-display text-2xl tracking-wide uppercase">
              Publicar en Mercado
            </h2>
            <p className="mt-1 text-sm text-paper">{seed.cardName}</p>
            <p className="font-mono text-[11px] text-muted">
              {seed.setName || 'Sin expansión'} · {seed.localId || '—'} · {variantLabel(seed.variant)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="font-display text-sm text-muted uppercase">
            Cerrar
          </button>
        </div>

        <p className="mt-3 text-sm text-muted">
          Referencia Tracker: Intercambio {money(seed.suggested.intercambio)} · Efectivo {money(seed.suggested.efectivo)} ·
          Tienda {money(seed.suggested.tienda)}
        </p>
        <p className="mt-1 font-mono text-[10px] text-muted">
          Cuenta gratuita: hasta {FREE_ACTIVE_LISTING_LIMIT} publicaciones activas.
        </p>

        <Field label="Idioma">
          <div className="flex flex-wrap gap-2">
            {(['ES-LATAM', 'EN'] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={language === item}
                onClick={() => setLanguage(item)}
                className="rounded-lg px-3 py-1.5 font-display text-sm uppercase"
                style={pillStyle(language === item)}
              >
                {item}
              </button>
            ))}
          </div>
        </Field>

        <Field
          label={
            <span className="inline-flex items-center gap-2">
              Condición
              <ConditionGuideButton onClick={() => setGuideOpen(true)} />
            </span>
          }
        >
          <div className="flex flex-wrap gap-2">
            {CONDITIONS.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={condition === item}
                onClick={() => setCondition(item)}
                className="rounded-lg px-3 py-1.5 font-mono text-[12px]"
                style={pillStyle(condition === item)}
              >
                {item}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Variante">
          <input
            value={variant}
            onChange={(event) => setVariant(event.target.value)}
            className="w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
          />
        </Field>

        <Field label="Tipo">
          <div className="flex flex-wrap gap-2">
            {TYPES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={listingType === item.id}
                onClick={() => setListingType(item.id)}
                className="rounded-lg px-3 py-1.5 font-display text-sm uppercase"
                style={pillStyle(listingType === item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Precio MXN">
          <input
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder={listingType === 'trade' ? 'Opcional si es solo cambio' : 'Precio de venta'}
            className="w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
          />
        </Field>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <Field label="Ciudad">
            <input
              value={city}
              onChange={(event) => setCity(event.target.value)}
              maxLength={80}
              className="w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
            />
          </Field>
          <Field label="Estado">
            <input
              value={stateName}
              onChange={(event) => setStateName(event.target.value)}
              maxLength={80}
              className="w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
            />
          </Field>
        </div>

        <Field label="WhatsApp opcional">
          <input
            value={whatsapp}
            onChange={(event) => setWhatsapp(event.target.value)}
            inputMode="tel"
            placeholder="52…"
            className="w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
          />
        </Field>

        <Field label="Notas">
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={400}
            rows={2}
            className="w-full border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
          />
        </Field>

        <Field label="Fotos reales (1 a 4)">
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(event) => {
              const next = [...(event.target.files ?? [])].slice(0, 4)
              setFiles(next)
            }}
            className="block w-full text-sm text-muted"
          />
          {previews.length > 0 ? (
            <div className="mt-2 flex gap-2">
              {previews.map((url) => (
                <img key={url} src={url} alt="" className="h-16 w-12 border border-line object-cover" />
              ))}
            </div>
          ) : null}
        </Field>

        {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 w-full rounded-lg bg-lime! py-2.5 font-display font-bold tracking-wide text-black! uppercase disabled:opacity-60"
        >
          {busy ? 'Comprimiendo y publicando…' : session ? 'Publicar' : 'Iniciar sesión con Google'}
        </button>
      </form>
      <ConditionGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  )
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="text-[11px] tracking-wider text-zinc-400 uppercase">{label}</p>
      <div className="mt-1">{children}</div>
    </div>
  )
}

function pillStyle(active: boolean): { backgroundColor: string; color: string; fontWeight: number } {
  return active
    ? { backgroundColor: '#dff25a', color: '#101410', fontWeight: 700 }
    : { backgroundColor: '#101410', color: '#8b978c', fontWeight: 500 }
}
