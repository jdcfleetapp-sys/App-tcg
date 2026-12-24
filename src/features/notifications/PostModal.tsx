import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { PRIMARY_BUTTON } from '../../lib/formStyles'
import type { FeedItem } from './feed'
import { itemLabel, postDate } from './labels'
import { PostBody } from './PostBody'

/** Lectura completa de un aviso. `<dialog>` se encarga del foco, de Escape y de quedar sobre toda la app. */
export function PostModal({
  item,
  onClose,
  onOpenPath,
}: {
  item: FeedItem
  onClose: () => void
  onOpenPath: (path: string, kind: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { actionUrl } = item

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby="post-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-2xl border border-line bg-surface p-0 text-paper backdrop:bg-black/60 sm:m-auto sm:max-w-xl sm:rounded-2xl"
    >
      <article className="flex max-h-[calc(92dvh-2px)] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-2 pr-2 pl-4">
          <p className="flex items-center gap-2 text-xs text-muted">
            <span className="rounded-full border border-line bg-subtle px-2 py-0.5 font-semibold text-accent-text">{itemLabel(item)}</span>
            <time dateTime={item.createdAt}>{postDate(item.createdAt)}</time>
          </p>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => ref.current?.close()}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg text-muted hover:bg-subtle hover:text-paper"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {item.imageUrl ? <img src={item.imageUrl} alt="" className="aspect-[1200/630] w-full bg-subtle object-cover" /> : null}
          <div className="px-4 py-5 sm:px-6">
            <h2 id="post-title" className="font-display text-2xl leading-tight font-bold tracking-tight break-words">
              {item.title}
            </h2>
            <div className="mt-4">
              <PostBody body={item.body} />
            </div>
          </div>
        </div>
        {actionUrl ? (
          <div
            className="shrink-0 border-t border-line px-4 pt-3 sm:px-6"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <button
              type="button"
              onClick={() => {
                ref.current?.close()
                onOpenPath(actionUrl, item.kind)
              }}
              className={`w-full sm:w-auto ${PRIMARY_BUTTON}`}
            >
              {item.ctaLabel ?? 'Ver ahora →'}
            </button>
          </div>
        ) : null}
      </article>
    </dialog>,
    document.body,
  )
}
