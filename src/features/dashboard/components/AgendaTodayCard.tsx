import { ArrowRight } from 'lucide-react'
import type { AgendaToday } from '@/features/agenda/types/agenda'
import { plural } from '@/features/reports/utils/dashboardText'
import { AppLink } from '@/lib/router-adapter'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'

type Props = {
  agenda: AgendaToday
  /** Enlace a la agenda. */
  href: string
}

/** Cómo va el día en la agenda: cuántas citas, cómo van y cuál sigue. */
export function AgendaTodayCard({ agenda, href }: Props) {
  const active = agenda.total - agenda.canceled // las canceladas ya no se atienden
  const parts = [
    agenda.completed > 0 && `${plural(agenda.completed, 'atendida', 'atendidas')}`,
    agenda.scheduled > 0 && `${plural(agenda.scheduled, 'pendiente', 'pendientes')}`,
    agenda.noShow > 0 && `${agenda.noShow} no asistió`,
    agenda.canceled > 0 && `${plural(agenda.canceled, 'cancelada', 'canceladas')}`,
  ].filter(Boolean)

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Agenda de hoy</CardTitle>
        <AppLink href={href} className="inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline">
          Ver agenda
          <ArrowRight className="size-3.5" aria-hidden />
        </AppLink>
      </CardHeader>
      <CardContent className="space-y-3">
        {agenda.total === 0 ? (
          <p className="text-sm text-muted-foreground">Sin citas hoy.</p>
        ) : (
          <>
            <div>
              <p className="text-2xl font-semibold tracking-tight tabular-nums">{plural(active, 'cita', 'citas')}</p>
              {parts.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{parts.join(' · ')}</p>}
            </div>

            {agenda.next ? (
              <div className="rounded-lg border p-3">
                <p className="text-xs font-medium text-muted-foreground">{agenda.next.inProgress ? 'En curso' : 'Próxima'}</p>
                <p className="text-sm font-medium">
                  {agenda.next.startTime} – {agenda.next.endTime} · {agenda.next.title}
                </p>
                {(agenda.next.who || agenda.next.resourceName) && (
                  <p className="text-xs text-muted-foreground">{[agenda.next.who, agenda.next.resourceName].filter(Boolean).join(' · ')}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Ya no quedan citas pendientes hoy.</p>
            )}

            {agenda.pastOpen > 0 && (
              <p role="note" className="text-xs font-medium text-destructive">
                {plural(agenda.pastOpen, 'cita ya terminó', 'citas ya terminaron')} sin marcar como atendida, cancelada o «no asistió».
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
