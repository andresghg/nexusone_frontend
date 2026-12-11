'use client'

import { Check, Copy, MessageCircle, Pencil, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { listRemindersAction, markReminderSentAction, saveReminderTemplateAction, unmarkReminderSentAction } from '../action/agenda-action'
import type { ReminderItem, ReminderList } from '../types/agenda'
import { ATTENTION } from '../utils/agendaColors'
import { formatSentAt } from '../utils/agendaFormat'
import { formatReminderDate, MAX_TEMPLATE_LENGTH, REMINDER_VARIABLES, renderTemplate, SAMPLE_VALUES, validateTemplate } from '../utils/reminderTemplate'
import { DEFAULT_REMINDER_RANGE, REMINDER_RANGE_LABELS, REMINDER_RANGES, type ReminderRange } from '../utils/reminderWindow'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  organizationId: string
  timezone: string
  locale: string
}

const PHONE_NOTE: Record<'missing' | 'invalid', string> = {
  missing: 'Sin teléfono. Agrégalo en la cita (o en la ficha del cliente) para enviar el recordatorio por WhatsApp.',
  invalid: 'El teléfono no sirve para WhatsApp (revisa que sea un celular con su número completo).',
}

/** Una cita por recordar: abre WhatsApp con el mensaje escrito, deja constancia de que se avisó y permite copiar el texto. */
function ReminderRow({ item, organizationId, timezone, locale, onChanged }: { item: ReminderItem; organizationId: string; timezone: string; locale: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)

  const run = async (action: typeof markReminderSentAction) => {
    setBusy(true)
    const result = await action({ organizationId, appointmentId: item.appointmentId })
    setBusy(false)
    if (result.error) toast.error(result.error)
    else onChanged()
  }

  const sent = item.sentAt !== null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(item.message)
      toast.success('Mensaje copiado')
    } catch {
      toast.error('No se pudo copiar el mensaje')
    }
  }

  return (
    <li className={cn('space-y-2 rounded-lg border border-l-4 p-3', sent ? 'border-l-green-600' : ATTENTION.stripe)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
          <span>
            <span className="tabular-nums">{item.startTime}</span> · {item.who ?? item.title}
          </span>
          {!sent && (
            <Badge variant="outline" className={ATTENTION.badge}>
              {item.rescheduled ? 'Por avisar de nuevo' : 'Por avisar'}
            </Badge>
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {item.who ? `${item.title}` : ''}
          {item.resourceName ? `${item.who ? ' · ' : ''}${item.resourceName}` : ''}
        </p>
      </div>

      <p className="whitespace-pre-line rounded-md bg-muted/60 p-2 text-sm">{item.message}</p>

      {item.phoneStatus !== 'ok' && <p className={cn('text-sm', ATTENTION.text)}>{PHONE_NOTE[item.phoneStatus]}</p>}
      {item.rescheduled && <p className={cn('text-sm', ATTENTION.text)}>La cita cambió de hora después de avisar: hay que avisar de nuevo.</p>}
      {sent && (
        <p className="flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400">
          <Check aria-hidden className="size-4" />
          Avisada el {formatSentAt(item.sentAt!, timezone, locale)}
          {item.sentByName ? ` por ${item.sentByName}` : ''}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {item.link && (
          <Button asChild variant={sent ? 'outline' : 'default'} size="sm">
            <a href={item.link} target="_blank" rel="noopener noreferrer" onClick={() => void run(markReminderSentAction)}>
              <MessageCircle aria-hidden /> {sent ? 'Volver a enviar' : 'Enviar por WhatsApp'}
            </a>
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
          <Copy aria-hidden /> Copiar mensaje
        </Button>
        {sent && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void run(unmarkReminderSentAction)}>
            <Undo2 aria-hidden /> Quitar la marca
          </Button>
        )}
      </div>
    </li>
  )
}

/** Escribe y prueba el mensaje: variables a un clic, vista previa con datos de ejemplo y el aviso de lo que esté mal. */
function TemplateEditor({ organizationId, template, usesDefault, onSaved }: { organizationId: string; template: string; usesDefault: boolean; onSaved: () => void }) {
  const [text, setText] = useState(template)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = useRef<HTMLTextAreaElement | null>(null)
  const check = validateTemplate(text)

  const insert = (key: string) => {
    const element = field.current
    const token = `{${key}}`
    const start = element?.selectionStart ?? text.length
    const end = element?.selectionEnd ?? text.length
    setText(text.slice(0, start) + token + text.slice(end))
    setError('')
    requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const save = async (next: string | null) => {
    setBusy(true)
    setError('')
    const result = await saveReminderTemplateAction({ organizationId, template: next })
    setBusy(false)
    if (result.error) return setError(result.error)
    toast.success(result.success)
    if (result.template !== null) setText(result.template)
    onSaved()
  }

  return (
    <section aria-label="Editor del mensaje" className="space-y-3 rounded-lg border p-3">
      <div className="space-y-1.5">
        <Label htmlFor="reminder-template">Mensaje del recordatorio</Label>
        <Textarea
          id="reminder-template"
          ref={field}
          value={text}
          rows={5}
          maxLength={MAX_TEMPLATE_LENGTH}
          onChange={(event) => {
            setText(event.target.value)
            setError('')
          }}
        />
        <p className="text-xs text-muted-foreground">
          {usesDefault ? 'Estás usando el mensaje original.' : 'Estás usando un mensaje propio.'} {text.length}/{MAX_TEMPLATE_LENGTH}
        </p>
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">Agregar al mensaje</p>
        <div className="flex flex-wrap gap-1.5">
          {REMINDER_VARIABLES.map((variable) => (
            <Button key={variable.key} type="button" variant="outline" size="sm" title={variable.label} aria-label={`Insertar ${variable.label}`} onClick={() => insert(variable.key)}>
              {`{${variable.key}}`}
            </Button>
          ))}
        </div>
      </div>

      {!check.ok && (
        <p role="alert" className="text-sm text-destructive">
          {check.error}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {check.ok && (
        <div className="space-y-1">
          <p className="text-sm font-medium">Así se verá (con datos de ejemplo)</p>
          <p data-testid="template-preview" className="whitespace-pre-line rounded-md bg-muted/60 p-2 text-sm">
            {renderTemplate(text, SAMPLE_VALUES)}
          </p>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {!usesDefault && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void save(null)}>
            Restablecer el mensaje original
          </Button>
        )}
        <Button type="button" disabled={busy || !check.ok || text.trim() === template} onClick={() => void save(text)}>
          Guardar mensaje
        </Button>
      </div>
    </section>
  )
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Se monta al abrir el diálogo, así cada vez parte de cero (rango "Mañana", datos frescos). */
function RemindersBody({ organizationId, timezone, locale }: Omit<Props, 'open' | 'onOpenChange'>) {
  const [range, setRange] = useState<ReminderRange>(DEFAULT_REMINDER_RANGE)
  const [list, setList] = useState<ReminderList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    let current = true // si llega la respuesta de un rango que ya se cambió, se descarta
    void (async () => {
      const result = await listRemindersAction({ organizationId, range })
      if (!current) return
      setLoading(false)
      if (result.error || !result.reminders) return setError(result.error || 'No se pudieron cargar los recordatorios')
      setError('')
      setList(result.reminders)
    })()
    return () => {
      current = false
    }
  }, [organizationId, range, reload])

  const chooseRange = (next: ReminderRange) => {
    if (next === range) return
    setLoading(true)
    setList(null)
    setRange(next)
  }

  const days = new Map<string, ReminderItem[]>()
  for (const item of list?.items ?? []) days.set(item.date, [...(days.get(item.date) ?? []), item])
  const pending = (list?.items ?? []).filter((item) => item.sentAt === null).length

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Qué días recordar" className="flex flex-wrap gap-2">
        {REMINDER_RANGES.map((option) => (
          <Button key={option} type="button" size="sm" variant={range === option ? 'default' : 'outline'} aria-pressed={range === option} onClick={() => chooseRange(option)}>
            {REMINDER_RANGE_LABELS[option]}
          </Button>
        ))}
      </div>

      {loading && <p className="text-sm text-muted-foreground">Cargando recordatorios…</p>}

      {error && (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => { setError(''); setLoading(true); setReload((n) => n + 1) }}>
            Reintentar
          </Button>
        </div>
      )}

      {!loading && !error && list && list.items.length === 0 && (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No hay citas pendientes para recordar en estos días.</p>
      )}

      {!loading && !error && list && list.items.length > 0 && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {list.items.length} {list.items.length === 1 ? 'cita' : 'citas'} · {pending === 0 ? 'todas avisadas' : `${pending} por avisar`}
        </p>
      )}

      {[...days.entries()].map(([date, items]) => (
        <section key={date} aria-label={capitalize(formatReminderDate(date, locale))} className="space-y-2">
          <h3 className="text-sm font-semibold">{capitalize(formatReminderDate(date, locale))}</h3>
          <ul className="space-y-2">
            {items.map((item) => (
              <ReminderRow key={item.appointmentId} item={item} organizationId={organizationId} timezone={timezone} locale={locale} onChanged={() => setReload((n) => n + 1)} />
            ))}
          </ul>
        </section>
      ))}

      <div className={cn('border-t pt-3', editing && 'space-y-3')}>
        {editing && list ? (
          <TemplateEditor organizationId={organizationId} template={list.template} usesDefault={list.usesDefaultTemplate} onSaved={() => setReload((n) => n + 1)} />
        ) : (
          <Button type="button" variant="outline" size="sm" disabled={!list} onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Editar el mensaje
          </Button>
        )}
      </div>
    </div>
  )
}

export function RemindersDialog({ open, onOpenChange, organizationId, timezone, locale }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Recordatorios</DialogTitle>
          <DialogDescription>
            Avisa a tus clientes de su cita por WhatsApp. Cada botón abre WhatsApp con el mensaje ya escrito; tú solo lo envías. “Hoy” muestra las citas que aún no empiezan.
          </DialogDescription>
        </DialogHeader>
        <RemindersBody organizationId={organizationId} timezone={timezone} locale={locale} />
      </DialogContent>
    </Dialog>
  )
}
