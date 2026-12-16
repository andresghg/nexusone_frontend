import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { AgendaReport } from '../types/report'
import { durationText } from '../utils/agendaMath'
import { bucketLabel, bucketTick, hourLabel, weekdayName } from '../utils/reportFormat'
import { EmptyReport } from './EmptyReport'
import { KpiCard } from './KpiCard'

const percent = (value: number) => `${String(value).replace('.', ',')} %`
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

// Cada estado lleva su nombre escrito junto al color: el color solo refuerza, nunca es lo único.
const STATUS_BARS = [
  { key: 'completed', label: 'Atendidas', className: 'bg-emerald-500' },
  { key: 'noShow', label: 'No asistió', className: 'bg-amber-500' },
  { key: 'canceled', label: 'Canceladas', className: 'bg-muted-foreground/40' },
  { key: 'scheduled', label: 'Pendientes', className: 'bg-primary/60' },
] as const

export function AgendaTab({ report }: { report: AgendaReport }) {
  const { totals, display, granularity } = report

  if (totals.total === 0) {
    return (
      <EmptyReport title="Sin citas en este período">
        No hay citas que empiecen en estas fechas. Prueba con otro período.
      </EmptyReport>
    )
  }

  const maxPoint = Math.max(...report.points.map((point) => point.total))
  const maxWeekday = Math.max(...report.weekdays.map((day) => day.appointments))
  const maxHour = Math.max(...report.hours.map((hour) => hour.appointments), 0)
  const unit = granularity === 'day' ? 'día' : 'mes'

  return (
    <div className="space-y-6">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Citas"
          value={String(totals.total)}
          featured
          detail={`${totals.completed} atendidas · ${totals.noShow} no asistió · ${totals.canceled} canceladas`}
        />
        <KpiCard
          label="Asistencia"
          value={totals.attendanceRate === null ? '—' : percent(totals.attendanceRate)}
          detail={totals.attendanceRate === null ? 'Aún no hay citas cerradas' : 'Atendidas sobre las citas ya cerradas'}
        />
        <KpiCard
          label="Cancelación"
          value={percent(totals.cancellationRate)}
          detail={`${plural(totals.canceled, 'cita cancelada', 'citas canceladas')} de ${totals.total}`}
        />
        <KpiCard
          label="Tiempo agendado"
          value={durationText(totals.bookedMinutes)}
          detail={`Atendido: ${durationText(totals.completedMinutes)} · sin contar canceladas`}
        />
      </dl>

      {totals.scheduled > 0 && (
        <p role="note" className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          Hay <strong>{plural(totals.scheduled, 'cita', 'citas')}</strong> de este período sin cerrar. Márcalas como atendidas, canceladas o «no asistió» en
          la agenda para que la asistencia sea exacta.
        </p>
      )}

      <Section title="Estado de las citas" hint="Cómo terminaron las citas del período.">
        <div role="img" aria-label={`Estado de las ${totals.total} citas`} className="flex h-3 overflow-hidden rounded-full bg-muted">
          {STATUS_BARS.map(({ key, className }) => (
            <div key={key} className={className} style={{ width: `${(totals[key] / totals.total) * 100}%` }} />
          ))}
        </div>
        <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {STATUS_BARS.map(({ key, label, className }) => (
            <li key={key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <span aria-hidden className={cn('size-2.5 rounded-full', className)} />
                {label}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {totals[key]} · {percent(Math.round((totals[key] / totals.total) * 1000) / 10)}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Citas por ${unit}`} hint="Cuenta cada cita en el día en que empieza.">
        <ol aria-label={`Citas por ${unit}`} className="flex h-32 items-end gap-0.5 overflow-x-auto pb-1">
          {report.points.map((point) => (
            <li
              key={point.bucket}
              title={`${bucketLabel(point.bucket, granularity, display.locale)}: ${plural(point.total, 'cita', 'citas')}`}
              className="flex h-full min-w-2 flex-1 flex-col justify-end"
            >
              <span className="sr-only">
                {bucketLabel(point.bucket, granularity, display.locale)}: {plural(point.total, 'cita', 'citas')}
              </span>
              <div
                aria-hidden
                className={cn('w-full rounded-t-sm', point.total > 0 ? 'bg-primary' : 'bg-muted')}
                style={{ height: point.total > 0 ? `${Math.max(4, Math.round((point.total / maxPoint) * 100))}%` : '2px' }}
              />
            </li>
          ))}
        </ol>
        <p aria-hidden className="flex justify-between text-xs text-muted-foreground">
          <span>{bucketTick(report.points[0].bucket, granularity, display.locale)}</span>
          <span>{bucketTick(report.points[report.points.length - 1].bucket, granularity, display.locale)}</span>
        </p>
      </Section>

      <Section title="Por profesional" hint="Las citas sin profesional asignado van juntas.">
        <ul aria-label="Citas por profesional" className="divide-y rounded-lg border">
          {report.resources.map((row) => (
            <li key={row.resourceId ?? 'sin-profesional'} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="font-medium">{row.name}</p>
                <p className="text-xs text-muted-foreground">
                  {row.completed} atendidas · {row.noShow} no asistió · {row.canceled} canceladas · {row.scheduled} pendientes
                </p>
              </div>
              <div className="shrink-0 text-right text-sm">
                <p className="font-medium tabular-nums">{plural(row.total, 'cita', 'citas')}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {row.attendanceRate === null ? 'Sin citas cerradas' : `${percent(row.attendanceRate)} de asistencia`} · {durationText(row.bookedMinutes)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Días de la semana" hint="Sin contar las canceladas.">
          <ul aria-label="Citas por día de la semana" className="space-y-2">
            {report.weekdays.map((day) => (
              <BarRow
                key={day.weekday}
                label={weekdayName(day.weekday, display.locale)}
                value={day.appointments}
                max={maxWeekday}
              />
            ))}
          </ul>
        </Section>

        <Section title="Horas de más movimiento" hint="Según la hora de inicio, sin contar las canceladas.">
          <ul aria-label="Citas por hora de inicio" className="space-y-2">
            {report.hours.map((hour) => (
              <BarRow key={hour.hour} label={hourLabel(hour.hour)} value={hour.appointments} max={maxHour} />
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </section>
  )
}

/** Una barra con su nombre y su número escrito: la barra es solo ayuda visual. */
function BarRow({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <li className="space-y-1">
      <div className="flex justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">{plural(value, 'cita', 'citas')}</span>
      </div>
      <div aria-hidden className="h-1.5 rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${max > 0 && value > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0}%` }}
        />
      </div>
    </li>
  )
}
