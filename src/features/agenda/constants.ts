export const MAX_TITLE = 120
export const MAX_NOTES = 2000
export const MAX_RESOURCE_NAME = 60
export const MIN_DURATION_MINUTES = 5
export const MAX_DURATION_MINUTES = 720 // 12 horas (la base admite hasta 24)
export const MAX_RANGE_DAYS = 42 // lo más que se lista de una vez (6 semanas: un mes completo en vista de calendario)

/** Colores de los profesionales: claves semánticas; la pantalla decide cómo pintarlas (también en modo oscuro). */
export const RESOURCE_COLORS = ['slate', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'] as const
export type ResourceColor = (typeof RESOURCE_COLORS)[number]
