import type { AppointmentStatus } from '../types/agenda'

/**
 * Los colores con significado de la agenda, en un solo lugar. Reglas:
 * - Verde = atendida, naranja = no asistió, rojo = cancelada, ámbar = pide atención (cruce de horario, por avisar),
 *   celeste = hoy / ahora.
 * - Una cita pendiente no cambia nada: conserva el color de su profesional, que sigue siendo lo que la identifica.
 * - El color nunca va solo: cada uno viene con texto, icono o etiqueta (la leyenda y los textos para el lector de pantalla).
 * Las clases van completas (Tailwind no ve las que se arman con texto).
 */
export type StatusLook = {
  /** Fondo del bloque en la grilla (el borde izquierdo sigue siendo el del profesional). */
  block: string
  /** Borde y fondo de la tarjeta de la lista. */
  card: string
  /** Etiqueta de estado. */
  badge: string
  /** Texto pequeño o icono: hora, título en el mes, marca en el bloque. */
  text: string
  /** Muestra de color de la leyenda. */
  swatch: string
}

const LOOKS: Partial<Record<AppointmentStatus, StatusLook>> = {
  completed: {
    block: 'bg-green-100 dark:bg-green-950/60',
    card: 'border-green-300/70 bg-green-50/70 dark:border-green-800/60 dark:bg-green-950/30',
    badge: 'border-green-600/30 bg-green-100 text-green-800 dark:border-green-500/40 dark:bg-green-950/60 dark:text-green-300',
    text: 'text-green-700 dark:text-green-400',
    swatch: 'bg-green-600',
  },
  no_show: {
    block: 'bg-orange-100 dark:bg-orange-950/60',
    card: 'border-orange-300/70 bg-orange-50/70 dark:border-orange-800/60 dark:bg-orange-950/30',
    badge: 'border-orange-600/30 bg-orange-100 text-orange-800 dark:border-orange-500/40 dark:bg-orange-950/60 dark:text-orange-300',
    text: 'text-orange-700 dark:text-orange-400',
    swatch: 'bg-orange-600',
  },
  canceled: {
    block: 'bg-red-100 dark:bg-red-950/60',
    card: 'border-red-300/70 bg-red-50/70 dark:border-red-800/60 dark:bg-red-950/30',
    badge: 'border-red-600/30 bg-red-100 text-red-800 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-300',
    text: 'text-red-700 dark:text-red-400',
    swatch: 'bg-red-600',
  },
}

/** El aspecto de un estado, o null si no cambia nada (una cita pendiente conserva el color de su profesional). */
export const statusLook = (status: AppointmentStatus): StatusLook | null => LOOKS[status] ?? null

/** Lo que pide atención: un cruce de horario o un recordatorio por enviar. */
export const ATTENTION = {
  text: 'text-amber-700 dark:text-amber-400',
  ring: 'ring-2 ring-amber-500/70',
  /** Franja del borde izquierdo de una tarjeta que está por avisar. */
  stripe: 'border-l-amber-500',
  badge: 'border-amber-600/30 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200',
  swatch: 'bg-amber-500',
} as const

/** Hoy y ahora: el único acento de la agenda. */
export const TODAY = {
  /** Número o encabezado del día de hoy. */
  pill: 'bg-sky-700 text-white dark:bg-sky-500 dark:text-sky-950',
  /** Línea y punto de la hora actual en la grilla. */
  line: 'border-sky-600 dark:border-sky-400',
  dot: 'bg-sky-600 dark:bg-sky-400',
  /** Fondo suave de la columna de hoy. */
  column: 'bg-sky-500/5',
  swatch: 'bg-sky-600',
} as const

/** Lo que explica la leyenda, en este orden. */
export const COLOR_LEGEND = [
  { label: 'Hoy', swatch: TODAY.swatch },
  { label: 'Atendida', swatch: LOOKS.completed!.swatch },
  { label: 'No asistió', swatch: LOOKS.no_show!.swatch },
  { label: 'Cancelada', swatch: LOOKS.canceled!.swatch },
  { label: 'Cruce de horario', swatch: ATTENTION.swatch },
] as const
