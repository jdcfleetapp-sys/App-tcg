import { ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { CONTROL } from '../../lib/formStyles'
import type { BinderRow } from '../../services/binders'
import { BinderVisibility } from './BinderVisibility'

const ICON_BUTTON =
  'grid h-10 w-10 shrink-0 touch-manipulation place-items-center rounded-full border border-line bg-raised text-paper transition-colors hover:border-accent-text hover:text-accent-text'

/** Encabezado de una carpeta abierta: una fila en escritorio; en móvil la visibilidad baja a la segunda. */
export function BinderHeader({
  binder,
  onBack,
  onShare,
  onRename,
  onDelete,
}: {
  binder: BinderRow
  onBack: () => void
  onShare: () => void
  onRename: (name: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const nameId = useId()
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')
  const close = () => setDialog(null)

  return (
    <header className="flex flex-wrap items-center gap-2 py-3 md:flex-nowrap">
      <button type="button" onClick={onBack} aria-label="Volver a Carpetas" title="Volver a Carpetas" className={ICON_BUTTON}>
        <ArrowLeft size={18} aria-hidden="true" />
      </button>
      <h1
        title={binder.name}
        className="min-w-0 flex-1 truncate px-1 font-display text-2xl leading-tight font-bold tracking-tight text-paper md:flex-initial"
      >
        {binder.name}
      </h1>
      <BinderVisibility binder={binder} onShare={onShare} />
      <button
        type="button"
        aria-label="Editar nombre"
        title="Editar nombre"
        onClick={() => {
          setName(binder.name)
          setDialog('rename')
        }}
        className={ICON_BUTTON}
      >
        <Pencil size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Eliminar carpeta"
        title="Eliminar carpeta"
        onClick={() => setDialog('delete')}
        className={`${ICON_BUTTON} hover:border-alert! hover:text-alert!`}
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>

      {dialog === 'rename' ? (
        <ConfirmDialog
          title="Editar carpeta"
          confirmLabel="Guardar"
          disabled={!name.trim() || name.trim() === binder.name}
          onConfirm={async () => {
            await onRename(name)
            close()
          }}
          onClose={close}
        >
          <label htmlFor={nameId}>Nombre</label>
          <input id={nameId} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className={`h-11 ${CONTROL}`} />
        </ConfirmDialog>
      ) : null}
      {dialog === 'delete' ? (
        <ConfirmDialog title={`¿Eliminar «${binder.name}»?`} confirmLabel="Eliminar carpeta" danger onConfirm={onDelete} onClose={close}>
          Se borra la carpeta con todas sus cartas. No se puede deshacer.
        </ConfirmDialog>
      ) : null}
    </header>
  )
}
