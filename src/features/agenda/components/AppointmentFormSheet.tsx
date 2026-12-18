'use client'

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/shared/components/ui/sheet'
import { Spinner } from '@/shared/components/ui/spinner'
import { Textarea } from '@/shared/components/ui/textarea'
import { CustomerPicker } from '@/features/billing/components/CustomerPicker'
import type { CustomerOption } from '@/features/customers/types/customers'
import { createAppointmentAction, updateAppointmentAction } from '../action/agenda-action'
import { MAX_NOTES, MAX_TITLE } from '../constants'
import type { AppointmentView, ConflictView, Resource } from '../types/agenda'
import { durationOptions, type AppointmentFormValues } from '../utils/appointmentForm'
import { formatDuration } from '../utils/agendaFormat'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  organizationId: string
  /** Si hay una cita, se edita; si no, se crea con los valores iniciales. */
  appointment: AppointmentView | null
  initialValues: AppointmentFormValues
  resources: Resource[]
  /** Solo quien puede ver Clientes los puede buscar; los demás escriben el nombre. */
  canPickCustomers: boolean
  timezone: string
  onSaved: () => void
}

const fieldClass = 'h-9 w-full rounded-md border bg-background px-2 text-sm'

/**
 * El panel solo monta su contenido mientras está abierto: cada vez que se abre, el formulario nace de cero con los valores
 * de ESA cita (o los de una nueva), sin efectos de reinicio y sin arrastrar lo escrito antes.
 */
export function AppointmentFormSheet({ open, onOpenChange, appointment, timezone, ...rest }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{appointment ? 'Editar cita' : 'Nueva cita'}</SheetTitle>
          <SheetDescription>Las horas son de la zona horaria de tu empresa ({timezone}).</SheetDescription>
        </SheetHeader>
        <AppointmentForm appointment={appointment} onOpenChange={onOpenChange} {...rest} />
      </SheetContent>
    </Sheet>
  )
}

type FormProps = Omit<Props, 'open' | 'timezone'>

function AppointmentForm({ onOpenChange, organizationId, appointment, initialValues, resources, canPickCustomers, onSaved }: FormProps) {
  const [values, setValues] = useState(initialValues)
  const [customer, setCustomer] = useState<CustomerOption | null>(() =>
    appointment?.customerId && appointment.customerName ? { id: appointment.customerId, name: appointment.customerName, taxId: null, email: null, address: null } : null,
  )
  const [error, setError] = useState('')
  const [conflicts, setConflicts] = useState<ConflictView[]>([])
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof AppointmentFormValues>(key: K, value: AppointmentFormValues[K]) => setValues((current) => ({ ...current, [key]: value }))

  const save = async (allowOverlap: boolean) => {
    if (!values.title.trim()) return setError('Escribe un título')
    setSaving(true)
    setError('')
    const payload = {
      organizationId,
      title: values.title,
      date: values.date,
      time: values.time,
      durationMinutes: values.durationMinutes,
      customerId: customer?.id ?? null,
      contactName: customer ? '' : values.contactName,
      contactPhone: customer ? '' : values.contactPhone,
      resourceId: values.resourceId,
      notes: values.notes,
      allowOverlap,
    }
    const result = appointment ? await updateAppointmentAction({ ...payload, appointmentId: appointment.id }) : await createAppointmentAction(payload)
    setSaving(false)

    if (result.error) return setError(result.error)
    if (result.conflicts.length > 0) return setConflicts(result.conflicts)
    toast.success(result.success)
    onSaved()
    onOpenChange(false)
  }

  const durations = durationOptions(values.durationMinutes)
  const selectableResources = resources.filter((r) => r.active || r.id === values.resourceId)

  return (
    <form
      noValidate
      className="flex flex-1 flex-col overflow-y-auto"
      onSubmit={(event) => {
        event.preventDefault()
        void save(false)
      }}
    >
      <div className="space-y-4 px-4 pb-4">
        <div className="space-y-1.5">
          <Label htmlFor="appt-title">Título</Label>
          <Input id="appt-title" value={values.title} maxLength={MAX_TITLE} onChange={(e) => set('title', e.target.value)} placeholder="Ej.: Control, corte, revisión" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="appt-date">Fecha</Label>
            <input id="appt-date" type="date" required value={values.date} onChange={(e) => set('date', e.target.value)} className={fieldClass} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="appt-time">Hora</Label>
            <input id="appt-time" type="time" required value={values.time} onChange={(e) => set('time', e.target.value)} className={fieldClass} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="appt-duration">Duración</Label>
          <select id="appt-duration" value={values.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value))} className={fieldClass}>
            {durations.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatDuration(minutes)}
              </option>
            ))}
          </select>
        </div>

        {resources.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="appt-resource">Profesional</Label>
            <select id="appt-resource" value={values.resourceId ?? ''} onChange={(e) => set('resourceId', e.target.value || null)} className={fieldClass}>
              <option value="">Sin profesional</option>
              {selectableResources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                  {resource.active ? '' : ' (archivado)'}
                </option>
              ))}
            </select>
          </div>
        )}

        {canPickCustomers && (
          <div className="space-y-1.5">
            <Label>Cliente</Label>
            <CustomerPicker organizationId={organizationId} value={customer} onChange={setCustomer} />
          </div>
        )}

        {!customer && (
          <div className="space-y-1.5">
            <Label htmlFor="appt-contact">{canPickCustomers ? 'O escribe el nombre' : 'Nombre de quien viene'}</Label>
            <Input id="appt-contact" value={values.contactName} maxLength={120} onChange={(e) => set('contactName', e.target.value)} />
          </div>
        )}

        {!customer && (
          <div className="space-y-1.5">
            <Label htmlFor="appt-phone">Teléfono de contacto (opcional)</Label>
            <Input id="appt-phone" type="tel" inputMode="tel" autoComplete="off" placeholder="+56 9 1234 5678" value={values.contactPhone} maxLength={30} onChange={(e) => set('contactPhone', e.target.value)} />
            <p className="text-xs text-muted-foreground">Sirve para recordarle la cita por WhatsApp.</p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="appt-notes">Notas</Label>
          <Textarea id="appt-notes" rows={3} value={values.notes} maxLength={MAX_NOTES} onChange={(e) => set('notes', e.target.value)} />
        </div>

        {conflicts.length > 0 && (
          <div role="alert" className="space-y-2 rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="size-4" aria-hidden /> Este horario se cruza con otra cita
            </p>
            <ul className="space-y-1 text-muted-foreground">
              {conflicts.map((conflict) => (
                <li key={conflict.id}>
                  {conflict.startTime}–{conflict.endTime} · {conflict.title}
                  {conflict.resourceName ? ` (${conflict.resourceName})` : ''}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void save(true)}>
                Guardar igual
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConflicts([])}>
                Cambiar horario
              </Button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <SheetFooter className="mt-auto flex-row justify-end gap-2 border-t">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {appointment ? 'Guardar cambios' : 'Agendar'}
        </Button>
      </SheetFooter>
    </form>
  )
}
