import { useEffect, useState } from 'react'
import { storePhotoUrls, type SellerApplicationInput } from '../../services/profile'
import { sellerTypeLabel } from './sellerForm'

/** Datos de una solicitud, iguales para quien la envió y para quien la revisa. */
export function SellerDetails({ data }: { data: SellerApplicationInput }) {
  const links = [
    ['Facebook', data.facebookUrl],
    ['Instagram', data.instagramUrl],
    ['Página web', data.websiteUrl],
  ].filter(([, url]) => /^https?:\/\//i.test(url ?? '')) as [string, string][]
  const delivery = [data.ships ? 'Hace envíos' : 'No hace envíos', data.meetsInPerson ? 'entrega en persona' : null]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="space-y-3 text-sm">
      <p className="text-paper">
        <span className="font-semibold">{data.storeName || sellerTypeLabel(data.sellerType)}</span>
        {data.storeName ? <span className="text-muted"> · {sellerTypeLabel(data.sellerType)}</span> : null}
      </p>
      <p className="break-words whitespace-pre-line text-paper">{data.about}</p>
      <dl className="grid gap-2 sm:grid-cols-2">
        <Row label="Ubicación" value={`${data.city}, ${data.state}`} />
        <Row label="Entregas" value={delivery} />
        {data.address ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted">Dirección</dt>
            <dd className="break-words text-paper">
              {data.address}{' '}
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${data.address}, ${data.city}, ${data.state}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent-text hover:underline"
              >
                Ver en mapa ↗
              </a>
            </dd>
          </div>
        ) : null}
      </dl>
      <p className="flex flex-wrap gap-2">
        <LinkPill
          href={`https://wa.me/${data.whatsapp.length === 10 ? `52${data.whatsapp}` : data.whatsapp}`}
          label={`WhatsApp ${data.whatsapp}`}
        />
        {links.map(([label, url]) => (
          <LinkPill key={label} href={url} label={label} />
        ))}
      </p>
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
      className="inline-flex min-h-9 items-center rounded-full border border-line px-3 text-xs text-accent-text hover:bg-subtle"
    >
      {label} ↗
    </a>
  )
}

function StorePhotos({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<Map<string, string> | null>(null)
  const key = paths.join('|')

  useEffect(() => {
    let live = true
    void storePhotoUrls(key ? key.split('|') : []).then((next) => {
      if (live) setUrls(next)
    })
    return () => {
      live = false
    }
  }, [key])

  if (paths.length === 0) return <p className="text-xs text-muted">No envió fotos.</p>
  return (
    <ul className="grid grid-cols-4 gap-2">
      {paths.map((path, index) => {
        const url = urls?.get(path)
        return (
          <li key={path}>
            {url ? (
              <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir foto ${index + 1}`}>
                <img src={url} alt={`Foto ${index + 1} de la tienda`} className="aspect-square w-full rounded-lg border border-line object-cover" />
              </a>
            ) : (
              <span className="grid aspect-square w-full place-items-center rounded-lg border border-line bg-subtle text-center text-[10px] text-muted">
                {urls ? 'No disponible' : '…'}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
