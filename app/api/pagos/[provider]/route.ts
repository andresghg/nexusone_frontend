import { revalidateShell } from '@/lib/revalidate-shell'
import { handleNotification } from '@/features/subscriptions/payments/handleNotification'
import { resolvePaymentProvider } from '@/features/subscriptions/payments/providers'
import { paymentService } from '@/features/subscriptions/services/PaymentService'

// Aviso (webhook) de un proveedor de pago real. La autenticidad la verifica el adaptador del proveedor, no esta ruta.
export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: name } = await params
  return handleNotification(
    name,
    { body: await request.text(), headers: request.headers },
    { provider: resolvePaymentProvider(process.env), confirm: (event) => paymentService.confirm(event), onChanged: revalidateShell },
  )
}
