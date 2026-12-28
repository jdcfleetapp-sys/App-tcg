import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useState, type ChangeEvent } from 'react'
import { SECONDARY_BUTTON } from '../../lib/formStyles'
import { removeStoreImage, uploadStoreImage, type StoreImageKind } from '../../services/storeBranding'

const LABEL: Record<StoreImageKind, string> = { logo: 'logo', banner: 'banner' }

/** Logo y banner de la tienda, aparte de la foto personal. */
export function StoreBranding({
  userId,
  logoUrl,
  bannerUrl,
  onChanged,
}: {
  userId: string
  logoUrl: string | null
  bannerUrl: string | null
  /** Vuelve a leer el perfil. */
  onChanged: () => void
}) {
  const [busy, setBusy] = useState<StoreImageKind | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  async function run(kind: StoreImageKind, job: () => Promise<void>, done: string) {
    setBusy(kind)
    setNotice(null)
    try {
      await job()
      setNotice({ ok: true, text: done })
      onChanged()
    } catch (reason: unknown) {
      setNotice({ ok: false, text: friendlyError(reason, 'No pude guardar la imagen.') })
    } finally {
      setBusy(null)
    }
  }

  function onFile(kind: StoreImageKind, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void run(kind, () => uploadStoreImage(userId, kind, file), kind === 'logo' ? 'Logo guardado.' : 'Banner guardado.')
  }

  const row = (kind: StoreImageKind, title: string, hint: string, url: string | null) => (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="text-sm text-paper">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {url ? (
          <button
            type="button"
            disabled={busy !== null}
            aria-label={`Quitar ${LABEL[kind]}`}
            onClick={() =>
              void run(kind, () => removeStoreImage(userId, kind), kind === 'logo' ? 'Logo eliminado.' : 'Banner eliminado.')
            }
            className="min-h-10 px-2 text-sm text-muted hover:text-paper disabled:opacity-50"
          >
            Quitar
          </button>
        ) : null}
        <label
          className={`inline-flex items-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-text ${SECONDARY_BUTTON} ${busy ? 'opacity-50' : 'cursor-pointer'}`}
        >
          {busy === kind ? 'Guardando…' : url ? 'Reemplazar' : 'Subir'}
          <input
            type="file"
            accept="image/*"
            aria-label={`${url ? 'Reemplazar' : 'Subir'} ${LABEL[kind]}`}
            disabled={busy !== null}
            onChange={(event) => onFile(kind, event)}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  )

  return (
    <section aria-labelledby="store-branding-title" className="rounded-2xl border border-line bg-surface p-4">
      <h2 id="store-branding-title" className="text-sm font-semibold text-paper">
        Imagen de tu tienda
      </h2>
      <p className="mt-0.5 text-xs text-muted">Solo se ve en tu tienda y tus publicaciones. Tu foto personal no cambia.</p>
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-center">
        <div className="relative pb-6">
          {bannerUrl ? (
            <img src={bannerUrl} alt="Banner actual" className="aspect-[3/1] w-full rounded-xl border border-line bg-subtle object-cover" />
          ) : (
            <span className="grid aspect-[3/1] w-full place-items-center rounded-xl border border-dashed border-line bg-subtle text-xs text-muted">
              Sin banner
            </span>
          )}
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Logo actual"
              className="absolute bottom-0 left-4 h-16 w-16 rounded-full border-2 border-surface bg-subtle object-cover"
            />
          ) : (
            <span className="absolute bottom-0 left-4 grid h-16 w-16 place-items-center rounded-full border border-dashed border-line bg-surface text-[11px] text-muted">
              Sin logo
            </span>
          )}
        </div>
        <div className="space-y-3">
          {row('logo', 'Logo', 'Cuadrado, 400 × 400. Sin logo se usa tu foto de perfil.', logoUrl)}
          {row('banner', 'Banner', 'Panorámica 3:1, 1200 × 400. Se recorta al centro.', bannerUrl)}
          {notice ? (
            <p role={notice.ok ? 'status' : 'alert'} className={`text-sm ${notice.ok ? 'text-up' : 'text-alert'}`}>
              {notice.text}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
