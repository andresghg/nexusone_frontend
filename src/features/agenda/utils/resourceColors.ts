import type { ResourceColor } from '../constants'

/** Clases de Tailwind por color de profesional (estáticas: Tailwind solo genera las que ve escritas completas). */
export const RESOURCE_DOT: Record<ResourceColor, string> = {
  slate: 'bg-slate-500',
  red: 'bg-red-500',
  orange: 'bg-orange-500',
  amber: 'bg-amber-500',
  green: 'bg-green-600',
  teal: 'bg-teal-600',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  pink: 'bg-pink-500',
}

export const RESOURCE_COLOR_LABEL: Record<ResourceColor, string> = {
  slate: 'Gris',
  red: 'Rojo',
  orange: 'Naranja',
  amber: 'Ámbar',
  green: 'Verde',
  teal: 'Turquesa',
  blue: 'Azul',
  violet: 'Violeta',
  pink: 'Rosado',
}

/** Fondo y borde izquierdo de una cita en la grilla, según el color del profesional (clases completas, como arriba). */
export const RESOURCE_BLOCK: Record<ResourceColor, string> = {
  slate: 'border-l-slate-500 bg-slate-100 dark:bg-slate-900/60',
  red: 'border-l-red-500 bg-red-50 dark:bg-red-950/50',
  orange: 'border-l-orange-500 bg-orange-50 dark:bg-orange-950/50',
  amber: 'border-l-amber-500 bg-amber-50 dark:bg-amber-950/50',
  green: 'border-l-green-600 bg-green-50 dark:bg-green-950/50',
  teal: 'border-l-teal-600 bg-teal-50 dark:bg-teal-950/50',
  blue: 'border-l-blue-500 bg-blue-50 dark:bg-blue-950/50',
  violet: 'border-l-violet-500 bg-violet-50 dark:bg-violet-950/50',
  pink: 'border-l-pink-500 bg-pink-50 dark:bg-pink-950/50',
}
/** Cita sin profesional. */
export const NO_RESOURCE_BLOCK = 'border-l-muted-foreground bg-muted'
