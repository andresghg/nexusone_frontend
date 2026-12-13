'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getAuthUserId, getVerifiedUserId } from '@/lib/supabase/get-user-id'
import { revalidateShell } from '@/lib/revalidate-shell'
import { SimulatePaymentSchema, StartCheckoutSchema, type StartCheckoutInput } from '../schemas/paymentSchema'
import { paymentService } from '../services/PaymentService'

const SUBSCRIPTION_PATH = '/dashboard/[slug]/configuracion/suscripcion'

/** Crea la orden y devuelve adónde enviar a la persona a pagar. Solo el propietario de la empresa. */
export async function startCheckoutAction(input: StartCheckoutInput): Promise<{ error: string; checkoutUrl: string }> {
  const data = StartCheckoutSchema.safeParse(input)
  if (!data.success) return { error: 'Datos inválidos', checkoutUrl: '' }

  const userId = await getVerifiedUserId()
  if (!userId) return { error: 'Sesión no válida', checkoutUrl: '' }

  try {
    const { organizationId, ...order } = data.data
    const result = await paymentService.startCheckout(userId, organizationId, order)
    return 'error' in result ? { error: result.error, checkoutUrl: '' } : { error: '', checkoutUrl: result.checkoutUrl }
  } catch (error) {
    console.error('[pagos] error inesperado al iniciar el pago', error)
    return { error: 'No se pudo iniciar el pago. Inténtalo de nuevo', checkoutUrl: '' }
  }
}

/**
 * Página de pago SIMULADO (solo desarrollo): aprueba o rechaza una orden y vuelve a la suscripción.
 * Con un proveedor real esta acción no existe: el resultado llega por el aviso firmado del proveedor.
 */
export async function simulatePaymentAction(formData: FormData): Promise<void> {
  const data = SimulatePaymentSchema.safeParse({ orderId: formData.get('orderId'), outcome: formData.get('outcome') })
  if (!data.success) redirect('/')

  const userId = await getAuthUserId()
  if (!userId) redirect('/auth/login')

  const orderPage = `/pago/simulado/${data.data.orderId}`
  let target = orderPage
  try {
    const result = await paymentService.simulate(userId, data.data.orderId, data.data.outcome)
    if ('error' in result) {
      target = `${orderPage}?error=${encodeURIComponent(result.error)}`
    } else {
      revalidatePath(SUBSCRIPTION_PATH, 'page')
      revalidateShell() // los módulos recién activados cambian permisos, menú y avisos
      target = result.returnPath
    }
  } catch (error) {
    console.error('[pagos] error inesperado al simular el pago', error)
    target = `${orderPage}?error=${encodeURIComponent('No se pudo procesar el pago simulado')}`
  }
  redirect(target) // fuera del try: redirect funciona lanzando una excepción
}
