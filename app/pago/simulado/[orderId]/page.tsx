import { notFound, redirect } from 'next/navigation'
import { simulatePaymentAction } from '@/features/subscriptions/action/payment-action'
import { CATALOG_CURRENCY_DECIMALS } from '@/features/subscriptions/catalog'
import { paymentService } from '@/features/subscriptions/services/PaymentService'
import { formatMoney } from '@/features/billing/utils/formatMoney'
import { getAuthUserId } from '@/lib/supabase/get-user-id'
import { Button } from '@/shared/components/ui/button'

// Página del proveedor de pago SIMULADO: solo existe en desarrollo (en producción el proveedor es otro o está apagado).
export default async function Page({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ error?: string }> }) {
  const { orderId } = await params
  const { error } = await searchParams

  const userId = await getAuthUserId()
  if (!userId) redirect('/auth/login')

  const order = await paymentService.simulatedOrder(userId, orderId)
  if (!order) notFound()

  const total = formatMoney(order.totalAmount, { currency: order.currency, locale: 'es-CL', decimals: CATALOG_CURRENCY_DECIMALS })

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
        Pago <strong>simulado</strong>: es solo para desarrollo, no se cobra nada.
      </p>

      <h1 className="text-xl font-semibold">Pagar suscripción</h1>
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Módulos</dt>
          <dd>{order.modules.join(', ')}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Período</dt>
          <dd>{order.months === 1 ? '1 mes' : `${order.months} meses`}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t pt-2 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{total}</dd>
        </div>
      </dl>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {order.status === 'pending' ? (
        <form action={simulatePaymentAction} className="flex gap-2">
          <input type="hidden" name="orderId" value={order.id} />
          <Button type="submit" name="outcome" value="approved">
            Aprobar pago
          </Button>
          <Button type="submit" name="outcome" value="rejected" variant="outline">
            Rechazar pago
          </Button>
        </form>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Esta orden ya fue procesada.
        </p>
      )}
    </main>
  )
}
