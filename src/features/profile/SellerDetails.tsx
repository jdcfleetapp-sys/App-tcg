import { useEffect, useState, type ReactNode } from 'react'
import { PhotoLightbox } from '../../components/PhotoLightbox'
import { PRIMARY_BUTTON } from '../../lib/formStyles'
import { whatsappHref } from '../../lib/whatsapp'
import { storePhotoUrls, type SellerApplicationInput } from '../../services/profile'
import { sellerTypeLabel } from './sellerForm'

/** Datos de una solicitud: a la izquierda quién es y cómo contactarlo, a la derecha sus fotos. */
export function SellerDetails({ data, children }: { data: SellerApplicationInput; children?: ReactNode }) {
  const links = [
    ['Facebook', data.facebookUrl],
    ['Instagram', data.instagramUrl],
    ['Página web', data.websiteUrl],
  ].filter(([, url]) => /^https?:\/\//i.test(url ?? '')) as [string, string][]
  const delivery = [data.ships ? 'Hace envíos' : 'No hace envíos', data.meetsInPerson ? 'entrega en persona' : null]
    .filter(Boolean)
    .join(' · ')
  const chat = whatsappHref(data.whatsapp)
  const place = [data.address, data.city, data.state].filter(Boolean).join(', ')

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4 text-sm">
        <div>
          <p className="font-display text-lg font-semibold tracking-tight text-paper">
            {data.storeName || sellerTypeLabel(data.sellerType)}
          </p>
          {data.storeName ? <p className="text-xs text-muted">{sellerTypeLabel(data.sellerType)}</p> : null}
        </div>
        <p className="break-words whitespace-pre-line text-paper">{data.about}</p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Row label="Ubicación" value={`${data.city}, ${data.state}`} />
          <Row label="Entregas" value={delivery} />
          {data.address ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Dirección</dt>
              <dd className="break-words text-paper">
                {data.address}{' '}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent-text hover:underline"
                >
                  Ver en mapa ↗
                </a>
              </dd>
            </div>
          ) : null}
          <Row label="WhatsApp" value={data.whatsapp} />
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          {chat ? (
            <a href={chat} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center ${PRIMARY_BUTTON}`}>
              Abrir chat ↗
            </a>
          ) : null}
          {links.map(([label, url]) => (
            <LinkPill key={label} href={url} label={label} />
          ))}
        </div>
        {children}
      </div>
      <StorePhotos paths={data.photoPaths} />
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="break-words text-paper">{value}</dd>
    </div>
  )
}

function LinkPill({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      title={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm text-paper transition-colors hover:border-accent-text hover:text-accent-text"
    >
      {label} ↗
    </a>
  )
}

function StorePhotos({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<Map<string, string> | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const key = paths.join('|')

  useEffect(() => {
    let live = true
    setUrls(null)
    void storePhotoUrls(key ? key.split('|') : []).then((next) => {
      if (live) setUrls(next)
    })
    return () => {
      live = false
    }
  }, [key])

  if (paths.length === 0) {
    return (
      <p className="grid min-h-32 place-items-center rounded-xl border border-dashed border-line text-sm text-muted">No envió fotos.</p>
    )
  }
  const ready = paths.map((path) => urls?.get(path)).filter((url): url is string => Boolean(url))
  const tile = 'aspect-[4/3] w-full rounded-xl border border-line'
  return (
    <>
      <ul className="grid grid-cols-2 content-start gap-3">
        {paths.map((path, index) => {
          const url = urls?.get(path)
          return (
            <li key={path}>
              {url ? (
                <button
                  type="button"
                  aria-label={`Ampliar foto ${index + 1}`}
                  onClick={() => setOpen(ready.indexOf(url))}
                  className="block w-full cursor-zoom-in"
                >
                  <img src={url} alt={`Foto ${index + 1} de la tienda`} className={`${tile} object-cover transition-colors hover:border-accent-text`} />
                </button>
              ) : (
                <span className={`grid place-items-center bg-subtle text-xs text-muted ${tile}`}>{urls ? 'No disponible' : 'Cargando…'}</span>
              )}
            </li>
          )
        })}
      </ul>
      {open != null ? <PhotoLightbox urls={ready} index={open} onIndex={setOpen} onClose={() => setOpen(null)} /> : null}
    </>
  )
}
