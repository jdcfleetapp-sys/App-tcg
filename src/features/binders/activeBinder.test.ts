import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BinderCardRow, BinderRow } from '../../services/binders'

const api = vi.hoisted(() => ({
  listMyBinders: vi.fn(),
  listBinderCards: vi.fn(),
  createBinder: vi.fn(),
  addBinderCard: vi.fn(),
  removeBinderCard: vi.fn(),
  patchBinderCard: vi.fn(),
}))

vi.mock('../../services/binders', () => api)
vi.mock('./binderEdits', () => ({ patchBinderCard: api.patchBinderCard }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'persona' } } } }),
      onAuthStateChange: () => undefined,
    },
  },
}))

const binder = (id: string, name = id): BinderRow => ({ id, name, share_slug: id, is_public: false, created_at: '2026-01-01' })
const card = (id: string, binderId: string, quantity = 1): BinderCardRow => ({
  id,
  binder_id: binderId,
  card_id: `carta-${id}`,
  language: 'EN',
  condition: 'NM',
  variant: 'normal',
  quantity,
  price_paid_mxn: null,
  grading_company: null,
  grade: null,
  cert_number: null,
  graded_value_mxn: null,
})
const copy = { cardId: 'nueva', language: 'EN' as const, condition: 'NM' as const, variant: 'normal' }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

/** Cada prueba usa un almacén nuevo: el módulo guarda el estado en memoria. */
async function open() {
  vi.resetModules()
  const store = await import('../../context/activeBinder')
  store.subscribe(() => undefined)
  await vi.waitFor(() => expect(store.getSnapshot().bindersReady && store.getSnapshot().cardsReady).toBe(true))
  return store
}

const quantities = (cards: BinderCardRow[]) => cards.map((row) => `${row.id}:${row.quantity}`)

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset()
  api.listMyBinders.mockResolvedValue([binder('a'), binder('b'), binder('c')])
  api.listBinderCards.mockImplementation(async (id: string) => [card(`${id}1`, id), card(`${id}2`, id)])
  api.patchBinderCard.mockResolvedValue(undefined)
  api.removeBinderCard.mockResolvedValue(undefined)
})

describe('elegir carpeta', () => {
  it('muestra la última elegida aunque la anterior conteste después', async () => {
    const store = await open()
    const slow = deferred<BinderCardRow[]>()
    api.listBinderCards.mockImplementation((id: string) => (id === 'b' ? slow.promise : Promise.resolve([card('c1', 'c')])))
    const first = store.selectActiveBinder('b')
    await store.selectActiveBinder('c')
    slow.resolve([card('b1', 'b')])
    await first
    expect(store.getSnapshot().activeId).toBe('c')
    expect(quantities(store.getSnapshot().cards)).toEqual(['c1:1'])
  })
})

describe('guardar una carta que falla', () => {
  it('solo esa fila vuelve atrás; las demás ediciones se quedan', async () => {
    const store = await open()
    const failing = deferred<void>()
    api.patchBinderCard.mockImplementation((id: string) => (id === 'a1' ? failing.promise : Promise.resolve()))
    const first = store.changeCardQuantity('a1', 9)
    await store.changeCardQuantity('a2', 5)
    failing.reject(new Error('sin red'))
    await expect(first).rejects.toThrow('sin red')
    expect(quantities(store.getSnapshot().cards)).toEqual(['a1:1', 'a2:5'])
  })

  it('una fila que no se pudo borrar vuelve a su lugar', async () => {
    const store = await open()
    api.removeBinderCard.mockRejectedValue(new Error('sin red'))
    await expect(store.changeCardQuantity('a1', 0)).rejects.toThrow()
    expect(quantities(store.getSnapshot().cards)).toEqual(['a1:1', 'a2:1'])
  })

  it('con dos fallos seguidos vuelve al valor guardado, no al intermedio', async () => {
    const store = await open()
    const one = deferred<void>()
    const two = deferred<void>()
    api.patchBinderCard.mockReturnValueOnce(one.promise).mockReturnValueOnce(two.promise)
    const edits = [store.changeCardQuantity('a1', 2), store.changeCardQuantity('a1', 3)]
    one.reject(new Error('1'))
    two.reject(new Error('2'))
    await Promise.allSettled(edits)
    expect(quantities(store.getSnapshot().cards)).toEqual(['a1:1', 'a2:1'])
  })

  it('no mezcla la fila con otra carpeta abierta mientras tanto', async () => {
    const store = await open()
    const failing = deferred<void>()
    api.removeBinderCard.mockReturnValue(failing.promise)
    const removal = store.changeCardQuantity('a1', 0)
    await store.selectActiveBinder('b')
    failing.reject(new Error('sin red'))
    await expect(removal).rejects.toThrow()
    expect(quantities(store.getSnapshot().cards)).toEqual(['b1:1', 'b2:1'])
  })
})

it('whenSaved espera a que se guarden las ediciones, aunque alguna falle', async () => {
  const store = await open()
  const saving = deferred<void>()
  api.patchBinderCard.mockReturnValue(saving.promise)
  const edit = store.changeCardQuantity('a1', 9).catch(() => undefined)
  let saved = false
  const wait = store.whenSaved().then(() => (saved = true))
  await new Promise((done) => setTimeout(done, 5))
  expect(saved).toBe(false)
  saving.reject(new Error('sin red'))
  await Promise.all([edit, wait])
  expect(saved).toBe(true)
})

describe('al cerrar un cambio', () => {
  it('trae las cantidades nuevas sin vaciar la pantalla y avisa para rehacer los resúmenes', async () => {
    const store = await open()
    const before = store.getSnapshot().binders
    const fresh = deferred<BinderCardRow[]>()
    api.listMyBinders.mockResolvedValue([binder('a')])
    api.listBinderCards.mockReturnValue(fresh.promise)
    const reload = store.reloadActiveBinder()
    expect(store.getSnapshot().cardsReady).toBe(true)
    fresh.resolve([card('a1', 'a', 4)])
    await reload
    expect(quantities(store.getSnapshot().cards)).toEqual(['a1:4'])
    expect(store.getSnapshot().binders).not.toBe(before)
  })
})

describe('carpeta Principal', () => {
  it('no se crea si las carpetas no se pudieron leer', async () => {
    api.listMyBinders.mockRejectedValue(new Error('sin red'))
    const store = await open()
    expect(store.getSnapshot().bindersFailed).toBe(true)
    await expect(store.addToActiveBinder(copy)).rejects.toThrow('sin red')
    expect(api.createBinder).not.toHaveBeenCalled()

    api.listMyBinders.mockResolvedValue([binder('a', 'Principal')])
    api.addBinderCard.mockResolvedValue(card('x', 'a'))
    expect((await store.addToActiveBinder(copy)).id).toBe('a')
    expect(api.createBinder).not.toHaveBeenCalled()
  })

  it('se crea una sola vez aunque se agreguen dos cartas a la vez', async () => {
    api.listMyBinders.mockResolvedValue([])
    api.createBinder.mockImplementation(async (name: string) => binder('p', name))
    api.addBinderCard.mockImplementation(async (input: { cardId: string }) => card(input.cardId, 'p'))
    const store = await open()
    await Promise.all([store.addToActiveBinder(copy), store.addToActiveBinder({ ...copy, cardId: 'otra' })])
    expect(api.createBinder).toHaveBeenCalledTimes(1)
  })
})

describe('costo pagado al agregar', () => {
  it('sumar a una copia que ya está promedia el costo en lugar de perderlo', async () => {
    api.listMyBinders.mockResolvedValue([binder('a')])
    api.listBinderCards.mockResolvedValue([{ ...card('1', 'a', 3), price_paid_mxn: 100 }])
    api.patchBinderCard.mockResolvedValue(undefined)
    const store = await open()
    await store.addToActiveBinder({ ...copy, cardId: 'carta-1', pricePaidMxn: 200 })
    expect(api.patchBinderCard).toHaveBeenCalledWith('1', { quantity: 4, price_paid_mxn: 125 })
    expect(store.getSnapshot().cards[0]).toMatchObject({ quantity: 4, price_paid_mxn: 125 })
  })

  it('una carta nueva ofrece anotar el costo y lo guarda en esa fila', async () => {
    api.listMyBinders.mockResolvedValue([binder('a')])
    api.listBinderCards.mockResolvedValue([])
    api.addBinderCard.mockResolvedValue({ ...card('9', 'a') })
    api.patchBinderCard.mockResolvedValue(undefined)
    const store = await open()
    await store.addDefaultCopy('nueva', 'EN', 'normal', 'Pikachu')
    expect(store.getSnapshot().justAdded).toEqual({ rowId: '9', name: 'Pikachu' })
    await store.saveCardPaid('9', 250)
    expect(api.patchBinderCard).toHaveBeenCalledWith('9', { price_paid_mxn: 250 })
    expect(store.getSnapshot().cards[0]!.price_paid_mxn).toBe(250)
  })
})
