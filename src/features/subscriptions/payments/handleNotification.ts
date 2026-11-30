import type { PaymentEvent, PaymentProvider, Settlement } from './types'
import { FakePaymentProvider } from './FakePaymentProvider'

export type NotificationDeps = {
  provider: PaymentProvider | null
  confirm: (event: PaymentEvent) => Promise<Settlement>
  /** Se llama cuando el aviso cambió algo (para refrescar pantallas). */
  onChanged?: () => void
}

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status })

/**
 * Recibe el aviso de un proveedor de pago real. Nada se activa sin que el proveedor verifique primero su firma.
 * - Proveedor desconocido, simulado o no configurado → 404 (como si la ruta no existiera).
 * - Aviso no auténtico o ilegible → 400.
 * - Error nuestro (base caída) → 500, para que el proveedor lo reintente.
 * - Aviso incoherente (monto, referencia, orden desconocida o cerrada) → 422: reintentar no lo arregla; lo revisa una persona.
 * - Procesado o repetido → 200: el proveedor deja de insistir.
 */
export async function handleNotification(name: string, request: { body: string; headers: Headers }, deps: NotificationDeps): Promise<Response> {
  const { provider } = deps
  if (!provider || provider.name !== name || provider instanceof FakePaymentProvider) return json(404, { error: 'No encontrado' })

  let parsed: Awaited<ReturnType<PaymentProvider['parseNotification']>>
  try {
    parsed = await provider.parseNotification(request)
  } catch {
    return json(400, { error: 'Aviso no válido' })
  }
  if ('error' in parsed) return json(400, { error: 'Aviso no válido' })

  let settlement: Settlement
  try {
    settlement = await deps.confirm(parsed.event)
  } catch (error) {
    console.error('[pagos] no se pudo procesar el aviso de pago', error)
    return json(500, { error: 'No se pudo procesar el aviso' })
  }

  if (settlement.result === 'mismatch' || settlement.result === 'needs_review' || settlement.result === 'not_found') {
    return json(422, { ok: false, result: settlement.result })
  }
  if (settlement.result === 'activated' || settlement.result === 'rejected') deps.onChanged?.()
  return json(200, { ok: true, result: settlement.result })
}
