'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BellRing, CalendarPlus, ChevronLeft, ChevronRight, Clock, Users } from 'lucide-react'
import toast from 'react-hot-toast'
import { AppLink } from '@/lib/router-adapter'
import { cn } from '@/lib/utils'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog'
import { Button } from '@/shared/components/ui/button'
import { removeAppointmentAction, setAppointmentStatusAction, updateAppointmentAction } from '../action/agenda-action'
import type { AgendaDayHours, AppointmentStatus, AppointmentView, ConflictView, Resource } from '../types/agenda'
import { formatDateHeading, formatMonthHeading, formatWeekRange } from '../utils/agendaFormat'
import { agendaHref, rangeFor, shiftDate, type AgendaParams } from '../utils/agendaParams'
import { monthGridDates, weekDates } from '../utils/agendaRange'
import { newAppointmentValues, valuesFromAppointment, type AppointmentFormValues } from '../utils/appointmentForm'
import { minutesToTime, timeToMinutes } from '../utils/workingHours'
import { AppointmentFormSheet } from './AppointmentFormSheet'
import { DayAgenda } from './DayAgenda'
import { MonthAgenda } from './MonthAgenda'
import { HoursDialog } from './HoursDialog'
import { ColorLegend } from './ColorLegend'
import { RemindersDialog } from './RemindersDialog'
import { ResourcesDialog } from './ResourcesDialog'
import { WeekAgenda } from './WeekAgenda'

type Props = {
  organizationId: string
  basePath: string // /dashboard/<slug>/gestion/agenda
  params: AgendaParams
  today: string // YYYY-MM-DD, en la zona de la empresa
  nowTime: string // HH:MM, en la zona de la empresa
  nowIso: string // el instante actual: define qué citas ya empezaron
  timezone: string
  locale: string
  appointments: AppointmentView[]
  conflictIds: string[]
  resources: Resource[]
  /** Horario de atención por día de la semana (siempre los 7 días). */
  hours: AgendaDayHours[]
  canEdit: boolean
  canPickCustomers: boolean
  /** Si no se pudo cargar la agenda, el motivo (y no se muestran citas). */
  loadError?: string
}

const UNIT_LABEL = { dia: 'Día', semana: 'Semana', mes: 'Mes' } as const

/** La cita tal como se vería en su lugar nuevo (misma duración; el instante exacto lo recalcula el servidor al guardar). */
function withMove(appointment: AppointmentView, move: { date: string; time: string }): AppointmentView {
  const start = timeToMinutes(move.time) ?? 0
  return { ...appointment, date: move.date, startTime: move.time, endTime: minutesToTime(Math.min(1440, start + appointment.durationMinutes)) }
}

const tabClass = (active: boolean) =>
  cn('inline-flex h-9 items-center rounded-md px-3 text-sm font-medium transition-colors', active ? 'bg-foreground text-background' : 'hover:bg-muted')

export function AgendaView({ organizationId, basePath, params, today, nowTime, nowIso, timezone, locale, appointments, conflictIds, resources, hours, canEdit, canPickCustomers, loadError }: Props) {
  const router = useRouter()
  const now = useMemo(() => new Date(nowIso), [nowIso])
  const conflicts = useMemo(() => new Set(conflictIds), [conflictIds])
  const href = (next: Partial<AgendaParams>) => agendaHref(basePath, { ...params, ...next }, today)
  const refresh = () => router.refresh()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AppointmentView | null>(null)
  const [initialValues, setInitialValues] = useState<AppointmentFormValues>(() => newAppointmentValues(params.date, today, nowTime, null))
  const [resourcesOpen, setResourcesOpen] = useState(false)
  const [hoursOpen, setHoursOpen] = useState(false)
  const [remindersOpen, setRemindersOpen] = useState(false)
  const [toDelete, setToDelete] = useState<AppointmentView | null>(null)

  // Una cita arrastrada se ve ya en su lugar nuevo mientras el servidor responde. Lo provisional vale solo para la lista
  // recibida: cuando la página trae una nueva (tras guardar), deja de aplicarse y manda lo que dice el servidor.
  const [moves, setMoves] = useState<{ base: AppointmentView[]; byId: Record<string, { date: string; time: string }> }>({ base: appointments, byId: {} })
  const [pendingMove, setPendingMove] = useState<{ appointment: AppointmentView; date: string; time: string; conflicts: ConflictView[] } | null>(null)
  const activeMoves = moves.base === appointments ? moves.byId : {}
  const shown = Object.keys(activeMoves).length === 0 ? appointments : appointments.map((a) => (activeMoves[a.id] ? withMove(a, activeMoves[a.id]) : a))
  const setProvisional = (id: string, move: { date: string; time: string } | null) =>
    setMoves((previous) => {
      const byId = { ...(previous.base === appointments ? previous.byId : {}) }
      if (move) byId[id] = move
      else delete byId[id]
      return { base: appointments, byId }
    })

  const openCreate = (date: string = params.date, time?: string) => {
    setEditing(null)
    const values = newAppointmentValues(date, today, nowTime, params.resource && params.resource !== 'none' ? params.resource : null)
    setInitialValues(time ? { ...values, time } : values) // con hora (clic en un hueco de la grilla): esa, no la sugerida
    setFormOpen(true)
  }
  const openEdit = (appointment: AppointmentView) => {
    setEditing(appointment)
    setInitialValues(valuesFromAppointment(appointment))
    setFormOpen(true)
  }

  const changeStatus = async (appointment: AppointmentView, status: AppointmentStatus) => {
    const result = await setAppointmentStatusAction({ organizationId, appointmentId: appointment.id, status })
    if (result.error) return toast.error(result.error)
    toast.success(result.success)
    refresh()
  }

  /** Mueve una cita a otro día u hora (misma duración). Un cruce no se guarda solo: se avisa y se pide confirmar. */
  const moveAppointment = async (appointment: AppointmentView, date: string, time: string, allowOverlap = false) => {
    setProvisional(appointment.id, { date, time })
    try {
      const result = await updateAppointmentAction({ organizationId, appointmentId: appointment.id, ...valuesFromAppointment(appointment), date, time, allowOverlap })
      if (result.error) {
        setProvisional(appointment.id, null)
        return toast.error(result.error)
      }
      if (result.conflicts.length > 0) {
        setProvisional(appointment.id, null)
        return setPendingMove({ appointment, date, time, conflicts: result.conflicts })
      }
      toast.success('Cita movida')
      refresh()
    } catch {
      setProvisional(appointment.id, null)
      toast.error('No se pudo mover la cita. Inténtalo de nuevo')
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    const result = await removeAppointmentAction({ organizationId, appointmentId: toDelete.id })
    setToDelete(null)
    if (result.error) return toast.error(result.error)
    toast.success(result.success)
    refresh()
  }

  const range = rangeFor(params.mode, params.date)
  const heading =
    params.mode === 'dia' ? formatDateHeading(params.date, locale) : params.mode === 'mes' ? formatMonthHeading(params.date, locale) : formatWeekRange(range.from, range.to, locale)
  const filterValue = params.resource === 'none' ? 'sin' : (params.resource ?? '')
  const filterOptions = resources.filter((r) => r.active || r.id === params.resource)
  const handlers = { conflictIds: conflicts, canEdit, now, onEdit: openEdit, onStatus: changeStatus, onDelete: setToDelete }

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Agenda</h1>
        <p aria-live="polite" className="text-lg text-muted-foreground first-letter:uppercase">
          {heading}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon" aria-label={`${UNIT_LABEL[params.mode]} anterior`}>
            <AppLink href={href({ date: shiftDate(params.date, params.mode, -1) })}>
              <ChevronLeft aria-hidden />
            </AppLink>
          </Button>
          <Button asChild variant="outline">
            <AppLink href={href({ date: today })}>Hoy</AppLink>
          </Button>
          <Button asChild variant="outline" size="icon" aria-label={`${UNIT_LABEL[params.mode]} siguiente`}>
            <AppLink href={href({ date: shiftDate(params.date, params.mode, 1) })}>
              <ChevronRight aria-hidden />
            </AppLink>
          </Button>
        </div>

        <nav aria-label="Vista" className="flex rounded-md border p-0.5">
          <AppLink href={href({ mode: 'dia' })} className={tabClass(params.mode === 'dia')} aria-current={params.mode === 'dia' ? 'page' : undefined}>
            Día
          </AppLink>
          <AppLink href={href({ mode: 'semana' })} className={tabClass(params.mode === 'semana')} aria-current={params.mode === 'semana' ? 'page' : undefined}>
            Semana
          </AppLink>
          <AppLink href={href({ mode: 'mes' })} className={tabClass(params.mode === 'mes')} aria-current={params.mode === 'mes' ? 'page' : undefined}>
            Mes
          </AppLink>
        </nav>

        {resources.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="agenda-resource" className="text-sm text-muted-foreground">
              Profesional
            </label>
            <select
              id="agenda-resource"
              value={filterValue}
              onChange={(event) => {
                const value = event.target.value
                router.push(href({ resource: value === '' ? undefined : value === 'sin' ? 'none' : value }))
              }}
              className="h-9 rounded-md border bg-background px-2 text-sm"
            >
              <option value="">Todos</option>
              <option value="sin">Sin profesional</option>
              {filterOptions.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {canEdit && (
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" onClick={() => setRemindersOpen(true)}>
              <BellRing aria-hidden /> Recordatorios
            </Button>
            <Button variant="outline" onClick={() => setHoursOpen(true)}>
              <Clock aria-hidden /> Horario
            </Button>
            <Button variant="outline" onClick={() => setResourcesOpen(true)}>
              <Users aria-hidden /> Profesionales
            </Button>
            <Button onClick={() => openCreate()}>
              <CalendarPlus aria-hidden /> Nueva cita
            </Button>
          </div>
        )}
      </div>

      {!loadError && <ColorLegend />}

      {loadError ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {loadError}
        </p>
      ) : params.mode === 'dia' ? (
        <DayAgenda date={params.date} appointments={shown} hours={hours} today={today} nowTime={nowTime} locale={locale} onCreate={() => openCreate()} onCreateAt={openCreate} onMove={moveAppointment} {...handlers} />
      ) : params.mode === 'mes' ? (
        <MonthAgenda
          dates={monthGridDates(params.date)}
          monthDate={params.date}
          initialSelected={params.date}
          appointments={appointments}
          today={today}
          locale={locale}
          dayHref={(date) => href({ mode: 'dia', date })}
          onCreate={openCreate}
          {...handlers}
        />
      ) : (
        <WeekAgenda dates={weekDates(params.date)} appointments={shown} hours={hours} today={today} nowTime={nowTime} locale={locale} onCreateAt={openCreate} onMove={moveAppointment} dayHref={(date) => href({ mode: 'dia', date })} {...handlers} />
      )}

      {canEdit && (
        <>
          <AppointmentFormSheet
            open={formOpen}
            onOpenChange={setFormOpen}
            organizationId={organizationId}
            appointment={editing}
            initialValues={initialValues}
            resources={resources}
            canPickCustomers={canPickCustomers}
            timezone={timezone}
            onSaved={refresh}
          />
          <RemindersDialog open={remindersOpen} onOpenChange={setRemindersOpen} organizationId={organizationId} timezone={timezone} locale={locale} />
          <HoursDialog open={hoursOpen} onOpenChange={setHoursOpen} organizationId={organizationId} hours={hours} onChanged={refresh} />
          <ResourcesDialog open={resourcesOpen} onOpenChange={setResourcesOpen} organizationId={organizationId} resources={resources} onChanged={refresh} />
          <AlertDialog open={pendingMove !== null} onOpenChange={(open) => !open && setPendingMove(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Esa hora se cruza con otra cita</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2">
                    <p>
                      Mover “{pendingMove?.appointment.title}” al {pendingMove && formatDateHeading(pendingMove.date, locale)} a las {pendingMove?.time} la deja a la misma hora que:
                    </p>
                    <ul className="list-disc space-y-1 pl-5">
                      {pendingMove?.conflicts.map((conflict) => (
                        <li key={conflict.id}>
                          {conflict.startTime}–{conflict.endTime} · {conflict.title}
                          {conflict.resourceName ? ` (${conflict.resourceName})` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Dejarla donde estaba</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    const move = pendingMove
                    setPendingMove(null)
                    if (move) void moveAppointment(move.appointment, move.date, move.time, true)
                  }}
                >
                  Moverla igualmente
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar esta cita?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se borra “{toDelete?.title}” de la agenda. Si solo no se va a realizar, es mejor cancelarla: así queda el registro.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Conservar</AlertDialogCancel>
                <AlertDialogAction onClick={() => void confirmDelete()}>Eliminar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  )
}
