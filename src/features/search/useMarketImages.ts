import { useCallback, useEffect, useRef, useState } from 'react'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { cardImageFromTcgcsv, loadSetCardImages, setIdFromCard } from '../../services/sets'

type ImageCard = {
  id: string
  name: string
  nameEn?: string
  localId?: string
  numberLabel: string
  setId?: string
  setName: string
  setNameEn?: string | null
}

/**
 * Foto de TCGplayer de cada carta en pantalla, para las que TCGdex no fotografió. La comparten la cuadrícula y las
 * sugerencias de búsqueda. `settled` son las cartas ya consultadas, con o sin foto.
 */
export function useMarketImages(cards: ImageCard[]) {
  const [images, setImages] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set())
  const cardsRef = useRef(cards)
  cardsRef.current = cards
  const key = cards.map((card) => card.id).join(',')

  useEffect(() => {
    const pending = cardsRef.current.filter((card) => !settled.has(card.id))
    if (pending.length === 0) return
    let active = true
    const bySet = new Map<string, ImageCard[]>()
    for (const card of pending) {
      const setId = card.setId || (card.id.includes('-') ? setIdFromCard(card.id) : '')
      if (!setId) continue
      const group = `${isJapaneseCardId(card.id) ? 'jp' : 'western'}:${setId}`
      bySet.set(group, [...(bySet.get(group) ?? []), card])
    }
    const failed = new Set<string>()
    void Promise.all(
      [...bySet.entries()].map(async ([group, setCards]) => {
        const setId = group.slice(group.indexOf(':') + 1)
        const maps = await loadSetCardImages(
          setId,
          setCards[0]?.setNameEn || setCards[0]?.setName || '',
          group.startsWith('jp:') ? 'jp' : 'western',
        ).catch(() => null)
        if (!maps) for (const card of setCards) failed.add(card.id)
        const found: [string, string][] = []
        for (const card of maps ? setCards : []) {
          const url = cardImageFromTcgcsv(
            {
              localId: card.localId || card.numberLabel.split('/')[0] || card.id,
              name: card.name,
              nameEn: card.nameEn || card.name,
              numberLabel: card.numberLabel,
            },
            maps!,
          )
          if (url) found.push([card.id, url])
        }
        return found
      }),
    ).then((groups) => {
      if (!active) return
      setImages((current) => new Map([...current, ...groups.flat()]))
      // Sin red no se sabe si hay foto: esas cartas no cuentan como consultadas.
      const done = pending.filter((card) => !failed.has(card.id))
      if (done.length > 0) setSettled((current) => new Set([...current, ...done.map((card) => card.id)]))
    })
    return () => {
      active = false
    }
  }, [key, settled])

  /** Vuelve a consultar, p. ej. al cambiar de lista. */
  const reset = useCallback(() => setSettled(new Set()), [])
  return { images, settled, reset }
}
