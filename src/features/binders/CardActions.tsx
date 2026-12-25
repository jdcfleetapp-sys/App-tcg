import { useState } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { CONTROL } from '../../lib/formStyles'
import type { PricedBinderLine } from './binderPricing'

export type FolderOption = { id: string; name: string }

const ITEM = 'min-h-9 rounded-lg px-3 text-left text-sm hover:bg-subtle'

/** Menú «⋮» de una carta, igual en cuadrícula y en lista. Solo aparecen las acciones que se pueden hacer. */
export function CardMenu({
  className,
  sent,
  onEdit,
  onTrade,
  onPublish,
  onMove,
  onRemove,
}: {
  className: string
  sent: boolean
  onEdit?: () => void
  onTrade: () => void
  onPublish?: () => void
  onMove?: () => void
  onRemove?: () => void
}) {
  return (
    <div className={`absolute z-10 grid min-w-36 gap-1 rounded-xl border border-line bg-surface p-1 shadow-sm ${className}`}>
      {onEdit ? (
        <button type="button" onClick={onEdit} className={ITEM}>
          Editar
        </button>
      ) : null}
      <button type="button" onClick={onTrade} className={ITEM}>
        {sent ? 'Agregada' : 'A intercambio'}
      </button>
      {onPublish ? (
        <button type="button" onClick={onPublish} className={ITEM}>
          Publicar
        </button>
      ) : null}
      {onMove ? (
        <button type="button" onClick={onMove} className={ITEM}>
          Mover
        </button>
      ) : null}
      {onRemove ? (
        <button type="button" onClick={onRemove} className={`${ITEM} text-alert`}>
          Quitar
        </button>
      ) : null}
    </div>
  )
}

export function MoveCardDialog({
  line,
  folders,
  onMove,
  onClose,
}: {
  line: PricedBinderLine
  /** Las demás carpetas de la persona. */
  folders: FolderOption[]
  onMove: (binderId: string) => Promise<void>
  onClose: () => void
}) {
  const [target, setTarget] = useState(folders[0]?.id ?? '')
  return (
    <ConfirmDialog
      title={`Mover ${line.name}`}
      confirmLabel="Mover"
      disabled={!target}
      onClose={onClose}
      onConfirm={async () => {
        await onMove(target)
        onClose()
      }}
    >
      {folders.length === 0 ? (
        <p>No tienes otra carpeta. Crea una para poder mover esta carta.</p>
      ) : (
        <>
          <label className="block text-xs text-muted">
            Carpeta de destino
            <select value={target} onChange={(event) => setTarget(event.target.value)} className={`${CONTROL} h-10`}>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-xs">
            {line.quantity > 1 ? `Se mueven las ${line.quantity} copias` : 'Se mueve'} con su certificación, costo y notas.
          </p>
        </>
      )}
    </ConfirmDialog>
  )
}

export function RemoveCardDialog({ line, onRemove, onClose }: { line: PricedBinderLine; onRemove: () => Promise<void>; onClose: () => void }) {
  return (
    <ConfirmDialog
      title={`¿Quitar ${line.name}?`}
      confirmLabel="Quitar"
      danger
      onClose={onClose}
      onConfirm={async () => {
        await onRemove()
        onClose()
      }}
    >
      {line.quantity > 1 ? `Se quitan las ${line.quantity} copias` : 'Se quita'} de esta carpeta. No se puede deshacer.
    </ConfirmDialog>
  )
}
