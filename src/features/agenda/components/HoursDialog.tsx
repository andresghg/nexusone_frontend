'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Switch } from '@/shared/components/ui/switch'
import { saveAgendaHoursAction } from '../action/agenda-action'
import { HOURS_STEP_MINUTES, minutesToTime, timeToMinutes, WEEKDAY_NAMES } from '../utils/workingHours'
import type { AgendaDayHours } from '../types/agenda'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  organizationId: string
  hours: AgendaDayHours[]
  onChanged: () => void
}

/** Horas posibles de cada lista: de 15 en 15 minutos, en 24 h. Se abre desde las 00:00 y se cierra hasta las 24:00. */
const timeOptions = (from: number, to: number) => {
  const options: string[] = []
  for (let minutes = from; minutes <= to; minutes += HOURS_STEP_MINUTES) options.push(minutesToTime(minutes))
  return options
}
const OPEN_OPTIONS = timeOptions(0, 24 * 60 - HOURS_STEP_MINUTES)
const CLOSE_OPTIONS = timeOptions(HOURS_STEP_MINUTES, 24 * 60)

/** Lista de horas en 24 h y de 15 en 15 minutos: así no se puede escribir una hora que el servidor rechazaría. */
function TimeSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  // Un valor guardado fuera de la lista (no debería pasar) se conserva en vez de cambiarse sin avisar
  const all = options.includes(value) || timeToMinutes(value) === null ? options : [...options, value].sort()
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className="h-9 w-24 rounded-md border bg-background px-2 text-sm">
      {all.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const nameOf = (weekday: number) => WEEKDAY_NAMES[weekday - 1]

/** El formulario vive dentro del diálogo: al cerrarse se desmonta y, al abrirlo de nuevo, parte siempre del horario guardado. */
function HoursForm({ organizationId, hours, onSaved, onCancel }: { organizationId: string; hours: AgendaDayHours[]; onSaved: () => void; onCancel: () => void }) {
  const [days, setDays] = useState<AgendaDayHours[]>(() => hours.map((day) => ({ ...day })))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const change = (weekday: number, patch: Partial<AgendaDayHours>) => {
    setError('')
    setDays((current) => current.map((day) => (day.weekday === weekday ? { ...day, ...patch } : day)))
  }

  const copyMonday = () => {
    setError('')
    setDays((current) => {
      const monday = current.find((day) => day.weekday === 1)
      return monday ? current.map((day) => (day.weekday >= 2 && day.weekday <= 5 ? { ...day, closed: monday.closed, open: monday.open, close: monday.close } : day)) : current
    })
  }

  const save = async () => {
    setBusy(true)
    setError('')
    const result = await saveAgendaHoursAction({ organizationId, days })
    setBusy(false)
    if (result.error) return setError(result.error)
    toast.success(result.success)
    onSaved()
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <ul aria-label="Horario por día" className="space-y-2">
        {days.map((day) => {
          const name = nameOf(day.weekday)
          return (
            <li key={day.weekday} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 rounded-lg border p-3 sm:grid-cols-[7rem_auto_1fr]">
              <span className="font-medium">{capitalize(name)}</span>
              <div className="flex items-center gap-2 justify-self-end sm:justify-self-start">
                <Switch checked={!day.closed} onCheckedChange={(open) => change(day.weekday, { closed: !open })} aria-label={`${capitalize(name)} abierto`} />
                <span className="w-14 text-sm text-muted-foreground" aria-hidden>
                  {day.closed ? 'Cerrado' : 'Abierto'}
                </span>
              </div>
              {!day.closed && (
                <div className="col-span-2 flex items-center gap-2 sm:col-span-1 sm:justify-self-end">
                  <TimeSelect label={`Apertura del ${name}`} value={day.open} options={OPEN_OPTIONS} onChange={(open) => change(day.weekday, { open })} />
                  <span aria-hidden className="text-muted-foreground">
                    a
                  </span>
                  <TimeSelect label={`Cierre del ${name}`} value={day.close} options={CLOSE_OPTIONS} onChange={(close) => change(day.weekday, { close })} />
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <Button type="button" variant="ghost" size="sm" onClick={copyMonday}>
        Copiar el horario del lunes a martes–viernes
      </Button>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          Guardar horario
        </Button>
      </DialogFooter>
    </form>
  )
}

export function HoursDialog({ open, onOpenChange, organizationId, hours, onChanged }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Horario de atención</DialogTitle>
          <DialogDescription>
            Define cuándo atiendes cada día. La agenda muestra solo esas horas. Esto no impide agendar fuera de horario, y una cita fuera de él igual se ve.
          </DialogDescription>
        </DialogHeader>
        <HoursForm
          organizationId={organizationId}
          hours={hours}
          onSaved={() => {
            onChanged()
            onOpenChange(false)
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
