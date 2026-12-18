import { AlertTriangle, Clock, Info, type LucideIcon } from 'lucide-react'
import { AppLink } from '@/lib/router-adapter'
import { cn } from '@/lib/utils'
import type { AlertSeverity, SubscriptionAlert } from '../types/subscription'

// Cada gravedad tiene su ícono y su estilo; el texto lleva el significado, el color solo refuerza
const STYLES: Record<AlertSeverity, { icon: LucideIcon; box: string }> = {
  critical: { icon: AlertTriangle, box: 'border-destructive/40 bg-destructive/10 text-foreground' },
  warning: { icon: Clock, box: 'border-amber-500/40 bg-amber-500/10 text-foreground' },
  info: { icon: Info, box: 'border-border bg-muted/50 text-foreground' },
}

export function SubscriptionBanner({ alerts }: { alerts: SubscriptionAlert[] }) {
  if (alerts.length === 0) return null

  return (
    <div className="space-y-2" data-testid="subscription-banner">
      {alerts.map((alert) => {
        const { icon: Icon, box } = STYLES[alert.severity]
        return (
          <div
            key={alert.id}
            role={alert.severity === 'critical' ? 'alert' : 'status'}
            className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm', box)}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1">{alert.message}</p>
            {alert.href && alert.linkLabel && (
              <AppLink href={alert.href} className="shrink-0 font-medium underline underline-offset-4">
                {alert.linkLabel}
              </AppLink>
            )}
          </div>
        )
      })}
    </div>
  )
}
