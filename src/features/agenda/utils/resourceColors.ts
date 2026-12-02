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
