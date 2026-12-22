import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { GRADING_COMPANIES, gradesFor, type GradingCompany } from '../../lib/grading'
import { variantLabel } from '../../services/cardVariants'
import {
  addBinderCard,
  createBinder,
  FREE_BINDER_LIMIT,
  listMyBinders,
  type BinderRow,
} from '../../services/binders'
import type { CardVariantPrice } from '../../services/tcgdex'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

export function AddToBinderDialog({
  open,
  session,
  onSignIn,
  onClose,
  onSaved,
  cardId,
  cardName,
  variants,
  initialLanguage,
  initialCondition,
  initialVariant,
  initialGradingCompany = null,
  initialGrade = null,
}: {
  open: boolean
  session: Session | null
  onSignIn: () => void
  onClose: () => void
  onSaved: (binderName: string) => void
  cardId: string
  cardName: string
  variants: CardVariantPrice[]
  initialLanguage: CardLanguage
  initialCondition: CardCondition
  initialVariant: string
  initialGradingCompany?: GradingCompany | null
  initialGrade?: string | null
}) {
  const [binders, setBinders] = useState<BinderRow[]>([])
  const [binderId, setBinderId] = useState('')
  const [newName, setNewName] = useState('')
  const [language, setLanguage] = useState<CardLanguage>(initialLanguage)
  const [condition, setCondition] = useState<CardCondition>(initialCondition)
  const [variant, setVariant] = useState(initialVariant)
  const [gradingCompany, setGradingCompany] = useState<GradingCompany | null>(initialGradingCompany)
  const [grade, setGrade] = useState(initialGrade ?? '')
  const [certNumber, setCertNumber] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [paid, setPaid] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setLanguage(initialLanguage)
    setCondition(initialCondition)
    setVariant(initialVariant || 'normal')
    setGradingCompany(initialGradingCompany)
    setGrade(initialGrade ?? '')
    setCertNumber('')
    setQuantity('1')
    setPaid('')
    setNewName('')
    setError(null)
  }, [open, cardId, initialLanguage, initialCondition, initialVariant, initialGradingCompany, initialGrade])

  useEffect(() => {
    if (!open || !session) return
    let active = true
    setLoading(true)
    void listMyBinders()
      .then((rows) => {
        if (!active) return
        setBinders(rows)
        setBinderId((current) => current || rows[0]?.id || '')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(reason instanceof Error ? reason.message : 'No pude cargar tus carpetas.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, session])

  if (!open) return null

  async function submit() {
    if (!session) return
    const count = Number(quantity)
    if (!Number.isInteger(count) || count < 1) {
      setError('La cantidad tiene que ser un entero mayor que cero.')
      return
    }
    const pricePaid = parsePaid(paid)
    if (pricePaid === 'invalid') {
      setError('El precio pagado no es válido.')
      return
    }
    if (gradingCompany && !grade.trim()) {
      setError('Elige el grado del slab.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      let targetId = binderId
      let targetName = binders.find((binder) => binder.id === binderId)?.name ?? ''
      const createdName = newName.trim()
      if (createdName || !targetId) {
        if (!createdName) throw new Error('Elige o crea una carpeta.')
        if (binders.length >= FREE_BINDER_LIMIT) {
          throw new Error(`Puedes tener hasta ${FREE_BINDER_LIMIT} carpetas en la cuenta gratuita.`)
        }
        const created = await createBinder(createdName)
        targetId = created.id
        targetName = created.name
        setBinders((current) => [created, ...current])
        setBinderId(created.id)
        setNewName('')
      }
      await addBinderCard({
        binderId: targetId,
        cardId,
        language,
        condition,
        variant: variant || 'normal',
        quantity: count,
        pricePaidMxn: pricePaid,
        gradingCompany,
        grade: gradingCompany ? grade.trim() || null : null,
        certNumber: gradingCompany ? certNumber.trim() || null : null,
      })
      onSaved(targetName)
      onClose()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude guardar la carta.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink/95">
      <div className="mx-auto min-h-full max-w-lg px-4 py-4">
        <div className="flex items-center justify-between gap-3 border-b border-line py-2">
          <p className="truncate font-display text-2xl tracking-wide uppercase">Agregar a carpeta</p>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 border border-line px-2 py-1 font-display text-sm tracking-wide uppercase"
          >
            Cerrar
          </button>
        </div>
        <p className="py-3 text-sm text-muted">{cardName}</p>
        {!session ? (
          <div className="border border-line p-4">
            <p className="text-sm text-paper">Inicia sesión con Google para guardar cartas en tus carpetas.</p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-4 w-full bg-lime py-3 font-display text-lg tracking-wide text-ink uppercase"
            >
              Iniciar sesión con Google
            </button>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="binder-pick">
              Carpeta
            </label>
            {loading ? <p className="py-2 font-mono text-xs text-muted">Cargando carpetas…</p> : null}
            {binders.length > 0 ? (
              <select
                id="binder-pick"
                value={binderId}
                onChange={(event) => setBinderId(event.target.value)}
                className="mt-2 w-full border border-line bg-ink px-3 py-2 text-base text-paper"
              >
                {binders.map((binder) => (
                  <option key={binder.id} value={binder.id}>
                    {binder.name}
                  </option>
                ))}
              </select>
            ) : null}
            {binders.length >= FREE_BINDER_LIMIT ? (
              <p className="mt-3 text-sm text-muted">
                Llegaste al máximo de {FREE_BINDER_LIMIT} carpetas en la cuenta gratuita.
              </p>
            ) : (
              <>
                <label className="mt-3 block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="binder-new">
                  {binders.length > 0 ? 'O crea una carpeta' : 'Nueva carpeta'}
                </label>
                <input
                  id="binder-new"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  maxLength={80}
                  placeholder="Nombre"
                  className="mt-2 w-full border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
                />
              </>
            )}

            <p className="mt-4 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Idioma</p>
            <div className="mt-2 grid grid-cols-2 gap-px bg-line">
              {(initialLanguage === 'JP' ? (['JP'] as const) : (['ES-LATAM', 'EN'] as const)).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={language === item}
                  onClick={() => setLanguage(item)}
                  className={`py-2 font-display tracking-wide uppercase ${language === item ? 'bg-lime text-ink' : 'bg-ink text-muted'}`}
                >
                  {item}
                </button>
              ))}
            </div>

            <p className="mt-4 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Condición</p>
            <div className="mt-2 grid grid-cols-5 gap-px bg-line">
              {CONDITIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={condition === item}
                  onClick={() => setCondition(item)}
                  className={`py-2 font-mono text-[12px] ${condition === item ? 'bg-lime text-ink' : 'bg-ink text-muted'}`}
                >
                  {item}
                </button>
              ))}
            </div>

            <p className="mt-4 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Certificación</p>
            <div className="mt-2 flex flex-wrap gap-1">
              <button
                type="button"
                aria-pressed={gradingCompany == null}
                onClick={() => {
                  setGradingCompany(null)
                  setGrade('')
                }}
                className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
                  gradingCompany == null ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                }`}
              >
                Raw
              </button>
              {GRADING_COMPANIES.map((company) => (
                <button
                  key={company}
                  type="button"
                  aria-pressed={gradingCompany === company}
                  onClick={() => {
                    setGradingCompany(company)
                    setGrade((current) => current || gradesFor(company)[0] || '10')
                  }}
                  className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
                    gradingCompany === company ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                  }`}
                >
                  {company}
                </button>
              ))}
            </div>
            {gradingCompany ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
                  Grado
                  <select
                    aria-label="Grado"
                    value={grade}
                    onChange={(event) => setGrade(event.target.value)}
                    className="mt-2 w-full border border-line bg-ink px-3 py-2 font-sans text-base text-paper"
                  >
                    {gradesFor(gradingCompany).map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
                  Certificado
                  <input
                    value={certNumber}
                    onChange={(event) => setCertNumber(event.target.value)}
                    aria-label="Número de certificado"
                    className="mt-2 w-full border border-line bg-ink px-3 py-2 font-sans text-base text-paper outline-none"
                  />
                </label>
              </div>
            ) : null}

            <p className="mt-4 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Variante</p>
            {variants.length > 1 ? (
              <div className="mt-2 flex flex-wrap gap-px bg-line">
                {variants.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={variant === item.id}
                    onClick={() => setVariant(item.id)}
                    className={`min-w-[5.5rem] flex-1 py-2 font-mono text-[12px] ${variant === item.id ? 'bg-lime text-ink' : 'bg-ink text-muted'}`}
                  >
                    {variantLabel(item.id)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 font-mono text-sm text-paper">{variantLabel(variant || 'normal')}</p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="binder-qty">
                Cantidad
                <input
                  id="binder-qty"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  className="mt-2 w-full border border-line bg-ink px-3 py-2 font-sans text-base text-paper outline-none"
                />
              </label>
              <label className="block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="binder-paid">
                Precio pagado MXN
                <input
                  id="binder-paid"
                  inputMode="decimal"
                  value={paid}
                  onChange={(event) => setPaid(event.target.value)}
                  placeholder="Opcional"
                  className="mt-2 w-full border border-line bg-ink px-3 py-2 font-sans text-base text-paper outline-none"
                />
              </label>
            </div>

            {error ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
            <button
              type="submit"
              disabled={saving}
              className="mt-4 w-full bg-lime py-4 font-display text-lg tracking-wide text-ink uppercase disabled:opacity-60"
            >
              {saving ? 'Guardando…' : '+ Agregar a carpeta'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

function parsePaid(value: string): number | null | 'invalid' {
  const trimmed = value.trim().replace(',', '.')
  if (!trimmed) return null
  const numeric = Number(trimmed)
  if (!Number.isFinite(numeric) || numeric < 0) return 'invalid'
  return numeric
}
