'use client'

import { DndContext, MouseSensor, pointerWithin, TouchSensor, useDroppable, useSensor, useSensors, type DragEndEvent, type DragMoveEvent, type Modifier } from '@dnd-kit/core'
import { useId, useState, type MouseEvent } from 'react'
import { AppLink } from '@/lib/router-adapter'
import { cn } from '@/lib/utils'
import type { AgendaDayHours, AppointmentView } from '../types/agenda'
import { formatDateHeading, formatDayShort } from '../utils/agendaFormat'
import { TODAY } from '../utils/agendaColors'
import { closedBands, dropTarget, gridRange, layoutColumn, minuteToPx, movedStartMinute, offsetToTime, PX_PER_MINUTE, snapDeltaY, type GridRange } from '../utils/timeGrid'
import { hoursForDate, minutesToTime, timeToMinutes } from '../utils/workingHours'
import { AppointmentBlock, type DragData } from './AppointmentBlock'
import type { CardHandlers } from './DayAgenda'

type Props = CardHandlers & {
  dates: string[] // una columna por fecha
  hours: AgendaDayHours[]
  appointments: AppointmentView[]
  today: string
  nowTime: string // HH:MM, en la zona de la empresa
  locale: string
  /** Con enlace, el encabezado de cada día lleva a su vista del día. Sin él no hay encabezado (la vista del día ya dice la fecha). */
  dayHref?: (date: string) => string
  /** Clic en un hueco libre: el día y la hora (al cuarto de hora) donde se quiere agendar. */
  onCreateAt: (date: string, time: string) => void
  /** Una cita se soltó en otro día u hora (siempre con la duración que tenía). */
  onMove: (appointment: AppointmentView, date: string, time: string) => void
}

const GUTTER = '3.5rem'

const INSTRUCTIONS = 'Para mover la cita, arrástrala con el mouse o mantenla pulsada con el dedo y suéltala en otra hora o día. Con el teclado, abre el menú de la cita y elige Editar.'

type Preview = { id: string; start: string; end: string }

/** Una columna de día: es el destino donde se sueltan las citas, y el hueco donde se hace clic para agendar. */
function DayColumn({ date, isToday, height, label, listLabel, canEdit, range, bands, hourMarks, showNow, nowMinute, onCreate, children }: {
  date: string
  isToday: boolean
  height: number
  label: string
  listLabel: string
  canEdit: boolean
  range: GridRange
  bands: { start: number; end: number }[]
  hourMarks: number[]
  showNow: boolean
  nowMinute: number | null
  onCreate: (event: MouseEvent<HTMLDivElement>) => void
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: date })
  return (
    <section aria-label={label} className="relative min-w-0 border-l" style={{ height }}>
      {/* Capa de fondo: las horas, lo que queda fuera del horario, el destino del arrastre y el clic para agendar en un hueco */}
      <div ref={setNodeRef} data-slot="day-column" data-date={date} onClick={onCreate} className={cn('absolute inset-0', isToday && TODAY.column, canEdit && 'cursor-pointer', isOver && 'bg-primary/5')}>
        {hourMarks.map((minute, index) => index > 0 && <div key={minute} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{ top: minuteToPx(minute, range) }} />)}
        {bands.map((band) => (
          <div key={band.start} aria-hidden data-slot="closed-band" className="pointer-events-none absolute inset-x-0 bg-muted/60" style={{ top: minuteToPx(band.start, range), height: (band.end - band.start) * PX_PER_MINUTE }} />
        ))}
      </div>
      <ul aria-label={listLabel} className="pointer-events-none absolute inset-0">
        {children}
      </ul>
      {showNow && nowMinute !== null && (
        <div aria-hidden data-slot="now-line" className={cn('pointer-events-none absolute inset-x-0 z-20 border-t-2', TODAY.line)} style={{ top: minuteToPx(nowMinute, range) }}>
          <span className={cn('absolute -left-1 -top-[5px] size-2 rounded-full', TODAY.dot)} />
        </div>
      )}
    </section>
  )
}

/**
 * Las horas del día en vertical y una columna por día. Muestra el horario de atención (lo de fuera va sombreado) y se
 * extiende cuando una cita cae fuera de él, así que nunca oculta ninguna. Una cita que cruza la medianoche se ubica en
 * el día en que empieza. Las citas pendientes se mueven arrastrándolas a otra hora (al cuarto de hora) o a otro día.
 */
export function TimeGrid({ dates, hours, appointments, today, nowTime, locale, dayHref, onCreateAt, onMove, ...handlers }: Props) {
  // Solo cuentan las citas de los días que se ven: una de otra fecha no debe alargar la grilla
  const byDate = new Map<string, AppointmentView[]>(dates.map((date) => [date, []]))
  for (const appointment of appointments) byDate.get(appointment.date)?.push(appointment)
  const range = gridRange(hours, dates, [...byDate.values()].flat())

  const height = (range.end - range.start) * PX_PER_MINUTE
  const hourMarks: number[] = []
  for (let minute = range.start; minute < range.end; minute += 60) hourMarks.push(minute)
  const nowMinute = timeToMinutes(nowTime)
  const columns = `${GUTTER} repeat(${dates.length}, minmax(0, 1fr))`
  const single = dates.length === 1

  const createFrom = (date: string) => (event: MouseEvent<HTMLDivElement>) => {
    if (!handlers.canEdit) return // las citas y esta capa son hermanas: un clic sobre una cita nunca llega aquí
    onCreateAt(date, offsetToTime(event.clientY - event.currentTarget.getBoundingClientRect().top, range))
  }

  // Ratón: se arrastra tras moverlo unos píxeles (un clic sigue siendo un clic). Dedo: tras mantener pulsado un instante,
  // para no pelear con el desplazamiento de la pantalla.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }))
  const [preview, setPreview] = useState<Preview | null>(null)
  // dnd-kit numera sus ids con un contador global: en el servidor sigue subiendo entre peticiones y en el navegador empieza
  // de cero, y el HTML ya no coincide al hidratar. Un id estable (el mismo en servidor y navegador) lo evita.
  const dndId = useId()

  const dataOf = (event: { active: { data: { current?: unknown } } }) => event.active.data.current as DragData | undefined
  const minutesOf = (data: DragData) => data.appointment.durationMinutes

  // Mientras se arrastra, la cita salta de cuarto en cuarto de hora, no se desliza libremente
  const snap: Modifier = ({ transform, active }) => {
    const data = active?.data.current as DragData | undefined
    return data ? { ...transform, y: snapDeltaY(data.startMinute, transform.y, minutesOf(data), range) } : transform
  }

  const onDragMove = (event: DragMoveEvent) => {
    const data = dataOf(event)
    if (!data) return
    const start = movedStartMinute(data.startMinute, event.delta.y, minutesOf(data), range)
    setPreview({ id: data.appointment.id, start: minutesToTime(start), end: minutesToTime(start + minutesOf(data)) })
  }

  const onDragEnd = (event: DragEndEvent) => {
    setPreview(null)
    const data = dataOf(event)
    if (!data) return
    const target = dropTarget({
      fromDate: data.appointment.date,
      startMinute: data.startMinute,
      durationMinutes: minutesOf(data),
      deltaY: event.delta.y,
      overDate: event.over ? String(event.over.id) : null,
      range,
    })
    if (target) onMove(data.appointment, target.date, target.time)
  }

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={pointerWithin}
      modifiers={[snap]}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => setPreview(null)}
      accessibility={{
        screenReaderInstructions: { draggable: INSTRUCTIONS },
        announcements: {
          onDragStart: ({ active }) => `Moviendo la cita ${(active.data.current as DragData | undefined)?.appointment.title ?? ''}`,
          onDragOver: () => undefined,
          onDragEnd: () => 'Cita soltada',
          onDragCancel: () => 'Movimiento cancelado',
        },
      }}
    >
      <div className="overflow-x-auto rounded-lg border">
        <div style={{ minWidth: single ? undefined : `calc(${GUTTER} + ${dates.length} * 6.5rem)` }}>
          {dayHref && (
            <div className="grid border-b bg-background" style={{ gridTemplateColumns: columns }}>
              <div />
              {dates.map((date) => {
                const isToday = date === today
                return (
                  <h3 key={date} className="min-w-0 border-l p-1 text-center text-sm font-medium">
                    <AppLink href={dayHref(date)} aria-current={isToday ? 'date' : undefined} className={cn('block truncate rounded-md px-1 py-0.5', isToday ? TODAY.pill : 'hover:bg-muted')}>
                      {formatDayShort(date, locale)}
                      {isToday && <span className="sr-only"> (hoy)</span>}
                    </AppLink>
                  </h3>
                )
              })}
            </div>
          )}

          <div className="grid" style={{ gridTemplateColumns: columns }}>
            <div aria-hidden className="relative" style={{ height }}>
              {hourMarks.map((minute, index) => (
                <span key={minute} className={cn('absolute right-2 text-[11px] tabular-nums text-muted-foreground', index > 0 && '-translate-y-1/2')} style={{ top: minuteToPx(minute, range) }}>
                  {minutesToTime(minute)}
                </span>
              ))}
            </div>

            {dates.map((date) => (
              <DayColumn
                key={date}
                date={date}
                isToday={date === today}
                height={height}
                label={formatDateHeading(date, locale)}
                listLabel={single ? 'Citas del día' : `Citas del ${formatDateHeading(date, locale)}`}
                canEdit={handlers.canEdit}
                range={range}
                bands={closedBands(hoursForDate(hours, date), range)}
                hourMarks={hourMarks}
                showNow={date === today && nowMinute !== null && nowMinute >= range.start && nowMinute < range.end}
                nowMinute={nowMinute}
                onCreate={createFrom(date)}
              >
                {layoutColumn(byDate.get(date) ?? []).map((item) => (
                  <AppointmentBlock
                    key={item.appointment.id}
                    placed={item}
                    range={range}
                    overlap={single ? 'split' : 'cascade'}
                    conflict={handlers.conflictIds.has(item.appointment.id)}
                    canEdit={handlers.canEdit}
                    now={handlers.now}
                    preview={preview?.id === item.appointment.id ? preview : null}
                    onEdit={handlers.onEdit}
                    onStatus={handlers.onStatus}
                    onDelete={handlers.onDelete}
                  />
                ))}
              </DayColumn>
            ))}
          </div>
        </div>
      </div>
    </DndContext>
  )
}
