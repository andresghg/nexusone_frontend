'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarPlus, ChevronLeft, ChevronRight, Users } from 'lucide-react'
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
import { removeAppointmentAction, setAppointmentStatusAction } from '../action/agenda-action'
import type { AppointmentStatus, AppointmentView, Resource } from '../types/agenda'
import { formatDateHeading, formatWeekRange } from '../utils/agendaFormat'
import { agendaHref, rangeFor, shiftDate, type AgendaParams } from '../utils/agendaParams'
import { weekDates } from '../utils/agendaRange'
import { newAppointmentValues, valuesFromAppointment, type AppointmentFormValues } from '../utils/appointmentForm'
import { AppointmentFormSheet } from './AppointmentFormSheet'
import { DayAgenda } from './DayAgenda'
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
  canEdit: boolean
  canPickCustomers: boolean
  /** Si no se pudo cargar la agenda, el motivo (y no se muestran citas). */
  loadError?: string
}

const tabClass = (active: boolean) =>
  cn('inline-flex h-9 items-center rounded-md px-3 text-sm font-medium transition-colors', active ? 'bg-foreground text-background' : 'hover:bg-muted')

export function AgendaView({ organizationId, basePath, params, today, nowTime, nowIso, timezone, locale, appointments, conflictIds, resources, canEdit, canPickCustomers, loadError }: Props) {
  const router = useRouter()
  const now = useMemo(() => new Date(nowIso), [nowIso])
  const conflicts = useMemo(() => new Set(conflictIds), [conflictIds])
  const href = (next: Partial<AgendaParams>) => agendaHref(basePath, { ...params, ...next }, today)
  const refresh = () => router.refresh()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AppointmentView | null>(null)
  const [initialValues, setInitialValues] = useState<AppointmentFormValues>(() => newAppointmentValues(params.date, today, nowTime, null))
  const [resourcesOpen, setResourcesOpen] = useState(false)
  const [toDelete, setToDelete] = useState<AppointmentView | null>(null)

  const openCreate = () => {
    setEditing(null)
    setInitialValues(newAppointmentValues(params.date, today, nowTime, params.resource && params.resource !== 'none' ? params.resource : null))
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

  const confirmDelete = async () => {
    if (!toDelete) return
    const result = await removeAppointmentAction({ organizationId, appointmentId: toDelete.id })
    setToDelete(null)
    if (result.error) return toast.error(result.error)
    toast.success(result.success)
    refresh()
  }

  const range = rangeFor(params.mode, params.date)
  const heading = params.mode === 'dia' ? formatDateHeading(params.date, locale) : formatWeekRange(range.from, range.to, locale)
  const unit = params.mode === 'dia' ? 'día' : 'semana'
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
          <Button asChild variant="outline" size="icon" aria-label={`${unit === 'día' ? 'Día' : 'Semana'} anterior`}>
            <AppLink href={href({ date: shiftDate(params.date, params.mode, -1) })}>
              <ChevronLeft aria-hidden />
            </AppLink>
          </Button>
          <Button asChild variant="outline">
            <AppLink href={href({ date: today })}>Hoy</AppLink>
          </Button>
          <Button asChild variant="outline" size="icon" aria-label={`${unit === 'día' ? 'Día' : 'Semana'} siguiente`}>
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
            <Button variant="outline" onClick={() => setResourcesOpen(true)}>
              <Users aria-hidden /> Profesionales
            </Button>
            <Button onClick={openCreate}>
              <CalendarPlus aria-hidden /> Nueva cita
            </Button>
          </div>
        )}
      </div>

      {loadError ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {loadError}
        </p>
      ) : params.mode === 'dia' ? (
        <DayAgenda appointments={appointments} onCreate={openCreate} {...handlers} />
      ) : (
        <WeekAgenda dates={weekDates(params.date)} appointments={appointments} today={today} locale={locale} dayHref={(date) => href({ mode: 'dia', date })} {...handlers} />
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
          <ResourcesDialog open={resourcesOpen} onOpenChange={setResourcesOpen} organizationId={organizationId} resources={resources} onChanged={refresh} />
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
