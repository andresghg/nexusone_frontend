import * as z from 'zod'
import { MAX_MONTHS } from '../constants'

export const StartCheckoutSchema = z.object({
  organizationId: z.uuid({ error: 'Empresa inválida' }),
  // Solo "qué módulos y cuántos meses": el precio jamás viaja desde el navegador
  modules: z.array(z.string().max(30, { error: 'Módulo inválido' })).min(1, { error: 'Elige al menos un módulo' }).max(10, { error: 'Demasiados módulos' }),
  months: z.number({ error: 'Período inválido' }).int({ error: 'Período inválido' }).min(1, { error: 'Período inválido' }).max(MAX_MONTHS, { error: 'Período inválido' }),
})
export type StartCheckoutInput = z.infer<typeof StartCheckoutSchema>

export const SimulatePaymentSchema = z.object({
  orderId: z.uuid({ error: 'Orden inválida' }),
  outcome: z.enum(['approved', 'rejected'], { error: 'Resultado inválido' }),
})
