'use client'

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { AppLink } from '@/lib/router-adapter'
import { cn } from '@/lib/utils'
import type { AppointmentView } from '../types/agenda'
import { formatDateHeading, formatWeekdayShort } from '../utils/agendaFormat'
import { ATTENTION, statusLook, TODAY } from '../utils/agendaColors'
import { RESOURCE_DOT } from '../utils/resourceColors'
import type { CardHandlers } from './DayAgenda'
import { DayList } from './DayList'

/** Cuántas citas se escriben dentro de cada día de la grilla; el resto se resume en "+N más". */
export const MAX_CHIPS_PER_DAY = 3

type Props = CardHandlers & {
  /** Las fechas de la grilla (de lunes a domingo, en semanas completas), con días de los meses vecinos. */
  dates: string[]
  /** Cualquier fecha del mes que se muestra: define cuáles días son "de otro mes". */
  monthDate: string
  /** Fecha que se abre seleccionada en el calendario compacto (móvil). */
  initialSelected: string
  appointments: AppointmentView[]
  today: string
  locale: string
  /** Dirección de la vista del día para una fecha. */
  dayHref: (date: string) => string
  /** Agendar en una fecha (la del día seleccionado en el móvil). */
  onCreate: (date: string) => void
}

const dayNumber = (date: string) => String(Number(date.slice(8, 10)))
const byStart = (a: AppointmentView, b: AppointmentView) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id)

/** Las citas de cada fecha de la grilla, en orden de hora. Una que cruza la medianoche se ubica en el día en que empieza. */
function groupByDate(dates: string[], appointments: AppointmentView[]) {
  const map = new Map<string, AppointmentView[]>(dates.map((date) => [date, []]))
  for (const appointment of appointments) map.get(appointment.date)?.push(appointment)
  for (const items of map.values()) items.sort(byStart)
  return map
}

/** "3 citas", "1 cita", "sin citas"; las canceladas no cuentan como citas pero se avisan. */
export function countLabel(items: AppointmentView[], conflictIds?: ReadonlySet<string>): string {
  const canceled = items.filter((item) => item.status === 'canceled').length
  const active = items.length - canceled
  const base = active === 0 ? 'sin citas' : active === 1 ? '1 cita' : `${active} citas`
  const parts = [base]
  if (canceled > 0) parts.push(canceled === 1 ? '1 cancelada' : `${canceled} canceladas`)
  if (conflictIds && items.some((item) => conflictIds.has(item.id))) parts.push('hay citas que se cruzan')
  return parts.join(', ')
}

/**
 * La vista del mes. Son dos presentaciones del mismo dato porque una grilla de siete columnas no sirve en un teléfono:
 * - Pantalla ancha: la grilla, con las primeras citas escritas en cada día; todo el día es un enlace a su vista.
 * - Pantalla angosta: un calendario compacto (número y cuántas citas hay) y, debajo, la lista del día seleccionado.
 */
export function MonthAgenda({ dates, monthDate, initialSelected, appointments, today, locale, dayHref, onCreate, ...handlers }: Props) {
  const byDate = groupByDate(dates, appointments)
  const { conflictIds } = handlers
  const month = monthDate.slice(0, 7)
  const [picked, setPicked] = useState<string | null>(null)
  // Si la fecha elegida ya no está en la grilla (se cambió de mes), vuelve a la que corresponde
  const selected = picked && dates.includes(picked) ? picked : initialSelected

  return (
    <div className="space-y-4">
      <WideGrid dates={dates} month={month} byDate={byDate} today={today} locale={locale} conflictIds={conflictIds} dayHref={dayHref} />

      <div className="md:hidden">
        <CompactCalendar dates={dates} month={month} byDate={byDate} today={today} locale={locale} conflictIds={conflictIds} selected={selected} onSelect={setPicked} />
        <section aria-label={`Citas del ${formatDateHeading(selected, locale)}`} className="mt-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-medium first-letter:uppercase">{formatDateHeading(selected, locale)}</h3>
            <AppLink href={dayHref(selected)} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">
              Abrir el día
            </AppLink>
          </div>
          <DayList appointments={byDate.get(selected) ?? []} onCreate={() => onCreate(selected)} {...handlers} />
        </section>
      </div>
    </div>
  )
}

type GridProps = { dates: string[]; month: string; byDate: Map<string, AppointmentView[]>; today: string; locale: string; conflictIds: ReadonlySet<string> }

function WideGrid({ dates, month, byDate, today, locale, conflictIds, dayHref }: GridProps & { dayHref: (date: string) => string }) {
  return (
    <div className="hidden md:block">
      <div aria-hidden className="grid grid-cols-7 gap-px px-px pb-1 text-center text-xs font-medium text-muted-foreground">
        {dates.slice(0, 7).map((date) => (
          <span key={date}>{formatWeekdayShort(date, locale)}</span>
        ))}
      </div>
      <ol aria-label="Calendario del mes" className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
        {dates.map((date) => {
          const items = byDate.get(date) ?? []
          const isToday = date === today
          const outside = date.slice(0, 7) !== month
          const shown = items.slice(0, MAX_CHIPS_PER_DAY)
          const hidden = items.length - shown.length
          return (
            <li key={date} data-outside-month={outside || undefined} className="relative flex min-h-28 min-w-0 flex-col gap-1 bg-background p-1.5 transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset hover:bg-muted/50">
              {/* El enlace cubre todo el día (after:inset-0): un solo destino por celda, sin enlaces anidados */}
              <AppLink
                href={dayHref(date)}
                aria-label={`${formatDateHeading(date, locale)}, ${countLabel(items, conflictIds)}${isToday ? ', hoy' : ''}`}
                aria-current={isToday ? 'date' : undefined}
                className="flex items-center justify-between outline-none after:absolute after:inset-0"
              >
                <span className={cn('inline-flex size-7 items-center justify-center rounded-full text-sm tabular-nums', isToday ? cn(TODAY.pill, 'font-semibold') : outside ? 'text-muted-foreground' : 'font-medium')}>{dayNumber(date)}</span>
              </AppLink>
              {items.length > 0 && (
                <ul aria-hidden className="space-y-0.5">
                  {shown.map((item) => (
                    <li key={item.id} className={cn('flex min-w-0 items-center gap-1 text-xs', outside ? 'text-muted-foreground' : statusLook(item.status)?.text, item.status === 'canceled' && 'line-through')}>
                      <span className={cn('size-2 shrink-0 rounded-full', item.resourceColor ? RESOURCE_DOT[item.resourceColor] : 'border border-muted-foreground')} />
                      <span className="shrink-0 tabular-nums">{item.startTime}</span>
                      <span className="truncate">{item.title}</span>
                      {conflictIds.has(item.id) && <AlertTriangle className={cn('size-3 shrink-0', ATTENTION.text)} />}
                    </li>
                  ))}
                  {hidden > 0 && <li className="text-xs font-medium text-muted-foreground">+{hidden} más</li>}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function CompactCalendar({ dates, month, byDate, today, locale, conflictIds, selected, onSelect }: GridProps & { selected: string; onSelect: (date: string) => void }) {
  return (
    <div>
      <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted-foreground">
        {dates.slice(0, 7).map((date) => (
          <span key={date}>{formatWeekdayShort(date, locale).slice(0, 3)}</span>
        ))}
      </div>
      <ol aria-label="Calendario del mes, elige un día" className="grid grid-cols-7 gap-1">
        {dates.map((date) => {
          const items = byDate.get(date) ?? []
          const active = items.filter((item) => item.status !== 'canceled').length
          const isToday = date === today
          const isSelected = date === selected
          const outside = date.slice(0, 7) !== month
          return (
            <li key={date}>
              <button
                type="button"
                onClick={() => onSelect(date)}
                aria-pressed={isSelected}
                aria-label={`${formatDateHeading(date, locale)}, ${countLabel(items, conflictIds)}${isToday ? ', hoy' : ''}`}
                className={cn('flex h-12 w-full flex-col items-center justify-center rounded-md border text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isSelected ? 'border-foreground bg-muted' : 'border-transparent hover:bg-muted/60', outside && 'text-muted-foreground')}
              >
                <span className={cn('inline-flex size-6 items-center justify-center rounded-full', isToday && cn(TODAY.pill, 'font-semibold'))}>{dayNumber(date)}</span>
                <span aria-hidden className="flex h-4 items-center gap-0.5 text-xs leading-4 text-muted-foreground">
                  {active > 0 ? active : ''}
                  {items.some((item) => conflictIds.has(item.id)) && <AlertTriangle className={cn('size-3', ATTENTION.text)} />}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
