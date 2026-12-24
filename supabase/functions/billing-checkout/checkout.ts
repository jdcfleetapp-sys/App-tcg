import { paidInStore, STORE_PRO_MESSAGE, type ProAccess } from '../_shared/proAccess.ts'

type Result = { status: number; body: { url: string } | { error: string } }

/** Comprueba que nadie pague en Stripe lo que ya paga en su tienda móvil, y solo entonces abre el pago. */
export async function openCheckout(access: () => Promise<ProAccess>, start: () => Promise<string>): Promise<Result> {
  if (paidInStore(await access())) return { status: 409, body: { error: STORE_PRO_MESSAGE } }
  return { status: 200, body: { url: await start() } }
}
