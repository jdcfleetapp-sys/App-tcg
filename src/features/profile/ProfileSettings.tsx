import { useEffect, useState, type FormEvent } from 'react'
import { usePreferences } from '../../context/PreferencesContext'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { COUNTRY_OPTIONS } from '../../lib/geo'
import { cleanDisplayName, DISPLAY_NAME_MAX, isDisplayName } from '../../lib/displayName'
import { saveDisplayName } from '../../services/profile'
import { DeleteAccount } from './DeleteAccount'

const CARD = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'

export function ProfileSettings({
  userId,
  displayName,
  fallbackName,
  email,
  onSaved,
  onSignOut,
}: {
  userId: string
  displayName: string | null
  /** Nombre de la cuenta de Google: el que se muestra mientras no haya uno guardado. */
  fallbackName: string
  email: string
  onSaved: () => void
  onSignOut: () => void
}) {
  const { country, setCountry } = usePreferences()
  const [draft, setDraft] = useState(displayName ?? '')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => setDraft(displayName ?? ''), [displayName])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const next = cleanDisplayName(draft)
    // Vacío quita el nombre guardado y vuelve el de Google.
    if (next && !isDisplayName(next)) {
      setNotice({ ok: false, text: `Usa de 2 a ${DISPLAY_NAME_MAX} caracteres: letras, números, espacios, puntos o guiones.` })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      await saveDisplayName(userId, next || null)
      setNotice({ ok: true, text: 'Guardado.' })
      onSaved()
    } catch (reason: unknown) {
      setNotice({ ok: false, text: reason instanceof Error ? reason.message : 'No pude guardarlo.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
      <div className="space-y-4 lg:space-y-6">
        <form onSubmit={onSubmit} className={CARD}>
          <label htmlFor="visible-name" className="block text-sm font-semibold text-paper">
            Nombre visible
          </label>
          <div className="mt-1 flex items-end gap-2">
            <input
              id="visible-name"
              value={draft}
              maxLength={DISPLAY_NAME_MAX}
              placeholder={fallbackName}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="visible-name-help"
              onChange={(event) => setDraft(event.target.value)}
              className={`h-11 min-w-0 flex-1 ${CONTROL}`}
            />
            <button type="submit" disabled={busy || cleanDisplayName(draft) === (displayName ?? '')} className={`min-h-11 ${PRIMARY_BUTTON}`}>
              Guardar
            </button>
          </div>
          <p id="visible-name-help" className="mt-2 text-xs text-muted">
            Así apareces en tu perfil y en tus carpetas compartidas. El nombre de tu tienda se edita en Mi tienda.
          </p>
          {notice ? (
            <p role={notice.ok ? 'status' : 'alert'} className={`mt-1 text-sm ${notice.ok ? 'text-up' : 'text-alert'}`}>
              {notice.text}
            </p>
          ) : null}
        </form>

        <div className={CARD}>
          <label htmlFor="profile-country" className="block text-sm font-semibold text-paper">
            País
          </label>
          <select
            id="profile-country"
            value={COUNTRY_OPTIONS.some((item) => item.code === country) ? country : 'MX'}
            onChange={(event) => setCountry(event.target.value)}
            className={`h-11 ${CONTROL}`}
          >
            {COUNTRY_OPTIONS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-muted">Mercado está disponible solo en México por ahora.</p>
        </div>
      </div>

      <div className="space-y-4 lg:space-y-6">
        <section aria-labelledby="session-title" className={CARD}>
          <h2 id="session-title" className="font-display text-lg font-semibold tracking-tight text-paper">
            Sesión
          </h2>
          <p className="mt-1 text-sm break-words text-muted">Entraste como {email}.</p>
          <button type="button" onClick={onSignOut} className={`mt-3 ${SECONDARY_BUTTON}`}>
            Cerrar sesión
          </button>
        </section>
        <DeleteAccount />
      </div>
    </div>
  )
}
