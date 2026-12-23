import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuthDialog } from '../../context/authDialog'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import {
  COMMENT_MAX,
  deleteReview,
  getMyReview,
  getSellerReputation,
  listSellerReviews,
  saveReview,
  type SellerReputation,
  type SellerReview,
} from '../../services/reviews'
import { useMarketIntent } from './marketIntent'

const MORE_REVIEWS = 50

export type ReputationState = SellerReputation | 'loading' | 'error'

/** Reseñas de una tienda y formulario para calificarla. Avisa del promedio para mostrarlo en otro lugar. */
export function StoreReviews({
  sellerId,
  first = 3,
  onReputation,
  onLeave,
}: {
  sellerId: string
  /** Cuántas se ven antes de `Ver más reseñas`. */
  first?: number
  onReputation: (state: ReputationState) => void
  /** Cierra lo que esté encima antes de abrir el inicio de sesión. */
  onLeave?: () => void
}) {
  const { userId } = useMarketIntent()
  const { openAuth } = useAuthDialog()
  const [total, setTotal] = useState<number | null>(null)
  const [reviews, setReviews] = useState<SellerReview[]>([])
  const [mine, setMine] = useState<SellerReview | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState(false)
  const [turn, setTurn] = useState(0)

  useEffect(() => {
    let live = true
    void Promise.all([
      getSellerReputation(sellerId),
      listSellerReviews(sellerId, expanded ? MORE_REVIEWS : first),
      userId && userId !== sellerId ? getMyReview(sellerId, userId) : null,
    ])
      .then(([reputation, nextReviews, nextMine]) => {
        if (!live) return
        setTotal(reputation.total)
        setReviews(nextReviews)
        setMine(nextMine)
        onReputation(reputation)
      })
      .catch(() => {
        if (live) onReputation('error')
      })
    return () => {
      live = false
    }
  }, [sellerId, userId, expanded, first, turn, onReputation])

  const done = useCallback(() => {
    setEditing(false)
    setTurn((current) => current + 1)
  }, [])

  return (
    <>
      {reviews.length > 0 ? (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {reviews.map((review) => (
            <li key={review.id} className="py-2.5">
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span role="img" aria-label={`${review.rating} de 5 estrellas`} className="text-accent-text">
                  {'★'.repeat(review.rating)}
                  <span className="text-line">{'★'.repeat(5 - review.rating)}</span>
                </span>
                {review.reviewerId === userId ? 'Tú' : review.username ? `@${review.username}` : 'Coleccionista'}
                <span>· {formatDate(review.createdAt)}</span>
              </p>
              {review.comment ? <p className="mt-1 text-sm break-words whitespace-pre-line text-paper">{review.comment}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-x-4">
        {!expanded && total != null && total > first ? (
          <button type="button" onClick={() => setExpanded(true)} className="min-h-9 text-xs text-accent-text hover:underline">
            Ver más reseñas
          </button>
        ) : null}
        {userId === sellerId || editing || total == null ? null : (
          <button
            type="button"
            onClick={() => {
              if (userId) setEditing(true)
              else {
                onLeave?.()
                openAuth()
              }
            }}
            className="min-h-9 text-xs text-accent-text hover:underline"
          >
            {!userId ? 'Inicia sesión para calificar' : mine ? 'Editar mi calificación' : 'Calificar tienda'}
          </button>
        )}
      </div>

      {editing && userId ? (
        <ReviewForm sellerId={sellerId} userId={userId} mine={mine} onCancel={() => setEditing(false)} onDone={done} />
      ) : null}
    </>
  )
}

/** `★ 4.8 (12 reseñas)` o el motivo por el que no hay promedio. */
export function RatingSummary({ state }: { state: ReputationState }) {
  if (state === 'loading') return <span className="text-xs text-muted">Cargando…</span>
  if (state === 'error') return <span className="text-xs text-muted">No pude cargar las calificaciones.</span>
  if (state.average == null) return <span className="text-xs text-muted">Sin calificaciones aún</span>
  return (
    <span className="text-sm text-paper tabular-nums">
      <span aria-hidden="true" className="text-accent-text">
        ★
      </span>{' '}
      <span className="font-semibold">{state.average.toFixed(1)}</span>{' '}
      <span className="text-xs text-muted">
        ({state.total} {state.total === 1 ? 'reseña' : 'reseñas'})
      </span>
    </span>
  )
}

function ReviewForm({
  sellerId,
  userId,
  mine,
  onCancel,
  onDone,
}: {
  sellerId: string
  userId: string
  mine: SellerReview | null
  onCancel: () => void
  onDone: () => void
}) {
  const [rating, setRating] = useState(mine?.rating ?? 0)
  const [comment, setComment] = useState(mine?.comment ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
      onDone()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude guardar tu calificación.')
      setBusy(false)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (rating < 1) {
      setError('Elige de 1 a 5 estrellas.')
      return
    }
    void run(() => saveReview(sellerId, userId, mine, { rating, comment }))
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-2 rounded-xl border border-line p-3">
      <fieldset>
        <legend className="text-xs text-muted">Tu calificación</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((value) => (
            <label
              key={value}
              className={`grid h-10 w-10 cursor-pointer place-items-center rounded-full text-2xl leading-none has-focus-visible:outline-2 has-focus-visible:outline-lime ${
                value <= rating ? 'text-accent-text' : 'text-muted/40 hover:text-muted'
              }`}
            >
              <input
                type="radio"
                name="review-rating"
                aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
                checked={rating === value}
                onChange={() => setRating(value)}
                className="sr-only"
              />
              <span aria-hidden="true">★</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-2 block text-xs text-muted">
        Comentario (opcional)
        <textarea
          rows={2}
          value={comment}
          maxLength={COMMENT_MAX}
          onChange={(event) => setComment(event.target.value)}
          placeholder="Cómo fue la atención y la entrega."
          className={`${CONTROL} py-2`}
        />
      </label>
      <p className="mt-1 text-xs text-muted">Se publica con tu nombre de usuario.</p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BUTTON}>
          Cancelar
        </button>
        {mine ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => deleteReview(mine.id))}
            className="min-h-10 px-2 text-xs text-muted hover:text-alert"
          >
            Eliminar reseña
          </button>
        ) : null}
      </div>
    </form>
  )
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}
