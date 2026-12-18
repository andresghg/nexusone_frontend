import { AlertTriangle, CheckCircle2, Clock, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { OrderStatusView } from '../services/PaymentService'
import { joinNames } from '../utils/subscriptionAlerts'

type Props = { order: Pick<OrderStatusView, 'status' | 'modules'> }

/** Cómo terminó el pago al que se volvió desde el proveedor. El texto lleva el significado; el color solo refuerza. */
export function PaymentResultNotice({ order }: Props) {
  const names = joinNames(order.modules)
  const many = order.modules.length > 1

  const view: { icon: LucideIcon; box: string; role: 'alert' | 'status'; text: string } = (() => {
    switch (order.status) {
      case 'paid':
        return { icon: CheckCircle2, box: 'border-emerald-500/40 bg-emerald-500/10', role: 'status', text: `Pago aprobado. ${names} ${many ? 'ya están activos' : 'ya está activo'} en tu empresa.` }
      case 'failed':
        return { icon: AlertTriangle, box: 'border-destructive/40 bg-destructive/10', role: 'alert', text: 'El pago no se completó. Puedes intentarlo de nuevo cuando quieras.' }
      case 'pending':
        return { icon: Clock, box: 'border-amber-500/40 bg-amber-500/10', role: 'status', text: 'Estamos esperando la confirmación del pago. Si ya pagaste, actualiza la página en unos segundos.' }
      default:
        return { icon: AlertTriangle, box: 'border-border bg-muted/50', role: 'status', text: 'Esa orden de pago ya no está vigente. Si quieres contratar, crea una nueva.' }
    }
  })()
  const Icon = view.icon

  return (
    <div role={view.role} className={cn('flex items-start gap-3 rounded-lg border px-3 py-2 text-sm', view.box)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{view.text}</p>
    </div>
  )
}
