'use client'

import { useDraggable } from '@dnd-kit/core'
import { AlertTriangle, Check, UserX, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { DropdownMenu, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { STATUS_LABELS, type AppointmentStatus, type AppointmentView } from '../types/agenda'
import { ATTENTION, statusLook } from '../utils/agendaColors'
import { canEditAppointment } from '../utils/appointmentActions'
import { blockBox, MIN_BLOCK_PX, minuteToPx, PX_PER_MINUTE, type GridRange, type PlacedAppointment } from '../utils/timeGrid'
import { NO_RESOURCE_BLOCK, RESOURCE_BLOCK } from '../utils/resourceColors'
import { AppointmentMenuContent } from './AppointmentMenuContent'

/** Lo que el arrastre necesita saber de una cita: se lee en onDragEnd. */
export type DragData = { appointment: AppointmentView; startMinute: number }

type Props = {
  placed: PlacedAppointment<AppointmentView>
  range: GridRange
  /** Cómo se reparten las que se cruzan: a partes iguales (día) o escalonadas (semana, columnas angostas). */
  overlap: 'split' | 'cascade'
  conflict: boolean
  canEdit: boolean
  now: Date
  /** Mientras se arrastra: la hora a la que quedaría (reemplaza a la actual en el bloque). */
  preview?: { start: string; end: string } | null
  onEdit: (appointment: AppointmentView) => void
  onStatus: (appointment: AppointmentView, status: AppointmentStatus) => void
  onDelete: (appointment: AppointmentView) => void
}

/** Una cita dibujada en la grilla: su alto es su duración y las que se cruzan se reparten el ancho. */
export function AppointmentBlock({ placed, range, overlap, conflict, canEdit, now, preview, onEdit, onStatus, onDelete }: Props) {
  const { appointment, start, end, column, columns } = placed
  const who = appointment.customerName ?? (appointment.contactName || null)
  const closed = appointment.status !== 'scheduled'
  const look = statusLook(appointment.status)
  const StatusIcon = appointment.status === 'completed' ? Check : appointment.status === 'canceled' ? X : appointment.status === 'no_show' ? UserX : null
  const movable = canEdit && canEditAppointment(appointment) // solo una cita pendiente se mueve (igual que se edita)
  const height = Math.max(MIN_BLOCK_PX, (end - start) * PX_PER_MINUTE - 2)
  const roomy = height >= 56 // título en dos líneas, hora y cliente
  const medium = height >= 38 // título y hora en líneas separadas
  const shownStart = preview?.start ?? appointment.startTime
  const shownEnd = preview?.end ?? appointment.endTime

  const [menuOpen, setMenuOpen] = useState(false)
  const button = useRef<HTMLButtonElement | null>(null)
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({
    id: appointment.id,
    disabled: !movable,
    data: { appointment, startMinute: start } satisfies DragData,
  })

  const content = (
    <span className="flex h-full min-w-0 flex-col gap-0.5 overflow-hidden text-left">
      <span className={cn('flex min-w-0 gap-1', medium ? 'flex-col' : 'items-baseline')}>
        <span className={cn('shrink-0 text-[11px] tabular-nums text-muted-foreground', preview && 'font-semibold text-foreground')}>
          {shownStart}
          {(medium || preview) && `–${shownEnd}`}
        </span>
        <span className={cn('min-w-0 font-medium', roomy ? 'line-clamp-2' : 'truncate', appointment.status === 'canceled' && 'text-muted-foreground line-through')}>{appointment.title}</span>
      </span>
      {roomy && who && <span className="truncate text-[11px] text-muted-foreground">{who}</span>}
      {roomy && closed && <span className={cn('text-[11px] font-medium', look?.text)}>{STATUS_LABELS[appointment.status]}</span>}
      {!roomy && closed && <span className="sr-only">{STATUS_LABELS[appointment.status]}</span>}
    </span>
  )

  const frame = cn(
    'pointer-events-auto absolute overflow-hidden rounded-md border border-l-4 px-1.5 py-0.5 text-xs leading-tight shadow-sm',
    appointment.resourceColor ? RESOURCE_BLOCK[appointment.resourceColor] : NO_RESOURCE_BLOCK,
    look?.block, // el estado manda sobre el fondo del profesional; su borde izquierdo se queda
    appointment.status === 'canceled' && 'opacity-80',
    conflict && ATTENTION.ring,
    isDragging && 'cursor-grabbing opacity-90 shadow-lg ring-2 ring-primary/60',
  )
  const box = blockBox(column, columns, overlap)
  const style = {
    top: minuteToPx(start, range) + 1,
    height,
    left: `calc(${box.left}% + 1px)`,
    width: `calc(${box.width}% - 2px)`,
    zIndex: isDragging ? 40 : 10 + column,
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
  }
  const detail = [`${appointment.startTime}–${appointment.endTime}`, appointment.title, who, appointment.resourceName, closed ? STATUS_LABELS[appointment.status] : null, conflict ? 'Se cruza con otra cita' : null].filter(Boolean).join(' · ')

  const mark = StatusIcon && <StatusIcon aria-hidden className={cn('absolute right-1 top-1 size-3.5', look?.text)} />
  const warning = conflict && (
    <>
      <AlertTriangle aria-hidden className={cn('absolute top-1 size-3.5', ATTENTION.text, StatusIcon ? 'right-5' : 'right-1')} />
      <span className="sr-only">Se cruza con otra cita</span>
    </>
  )

  if (!canEdit) {
    return (
      <li className={frame} style={style} title={detail} aria-label={`${appointment.startTime}, ${appointment.title}`}>
        {content}
        {mark}
        {warning}
      </li>
    )
  }

  // El menú se abre al HACER CLIC en el botón, no al pulsar (Radix lo abriría en pointerdown y chocaría con el arrastre).
  // El "disparador" de Radix es una capa invisible que solo sirve de ancla para colocar el menú.
  return (
    <li ref={setNodeRef} className={frame} style={style} title={detail}>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <span aria-hidden tabIndex={-1} className="pointer-events-none absolute inset-0" />
        </DropdownMenuTrigger>
        <button
          ref={(node) => {
            button.current = node
            setActivatorNodeRef(node)
          }}
          type="button"
          aria-label={`Acciones de la cita ${appointment.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          {...(movable ? attributes : {})}
          {...(movable ? listeners : {})}
          onClick={() => setMenuOpen((open) => !open)}
          className={cn('absolute inset-0 rounded-md px-1.5 py-0.5 hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-ring', movable && 'cursor-grab')}
        >
          {content}
        </button>
        <AppointmentMenuContent
          appointment={appointment}
          canEdit={canEdit}
          now={now}
          onEdit={onEdit}
          onStatus={onStatus}
          onDelete={onDelete}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            button.current?.focus()
          }}
        />
      </DropdownMenu>
      {mark}
      {warning}
    </li>
  )
}
